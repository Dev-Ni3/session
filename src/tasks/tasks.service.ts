import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { and, eq, ilike, isNull, or, SQL, sql } from 'drizzle-orm';
import { Database, DATABASE } from '../database/database.module';
import { TaskRow, tasks } from './tasks.schema';
import {
  CreateTask,
  encodeCursor,
  ListQuery,
  Sort,
  UpdateTask,
} from './tasks.validation';

const isCompleted = sql`(${tasks.completedAt} IS NOT NULL)::int::bigint`;
// Undated tasks sort last.
const dueDay = sql`coalesce(${tasks.dueDate} - DATE '1970-01-01', 2147483647)::bigint`;
const newestFirst = sql`-(extract(epoch FROM ${tasks.createdAt}) * 1000000)::bigint`;
const highestFirst = sql`(CASE ${tasks.priority} WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END)::bigint`;

// Every key is a whole number sorted ascending, so a page can start straight
// after the previous one with a single row comparison.
const SORT_KEYS: Record<Sort, SQL[]> = {
  due: [isCompleted, dueDay, newestFirst],
  priority: [isCompleted, highestFirst, dueDay, newestFirst],
  newest: [isCompleted, newestFirst],
};

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(userId: string, query: ListQuery) {
    const mine = and(eq(tasks.userId, userId), isNull(tasks.deletedAt));
    const keys = SORT_KEYS[query.sort];
    const filters = [mine];

    if (query.status !== 'all') {
      filters.push(
        sql`(${tasks.completedAt} IS NOT NULL) = ${
          query.status === 'completed'
        }`,
      );
    }
    if (query.priority) {
      filters.push(eq(tasks.priority, query.priority));
    }
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      filters.push(
        or(ilike(tasks.title, pattern), ilike(tasks.notes, pattern)),
      );
    }
    if (query.cursor) {
      const after = [
        ...query.cursor.keys.map((key) => sql`${key}::bigint`),
        sql`${query.cursor.id}::uuid`,
      ];
      filters.push(
        sql`(${sql.join([...keys, tasks.id], sql`, `)}) > (${sql.join(
          after,
          sql`, `,
        )})`,
      );
    }

    const [rows, [counts]] = await Promise.all([
      this.db
        .select({
          task: tasks,
          keys: sql<string[]>`ARRAY[${sql.join(keys, sql`, `)}]::text[]`,
        })
        .from(tasks)
        .where(and(...filters))
        .orderBy(...keys, tasks.id)
        // One extra row shows whether there is another page.
        .limit(query.limit + 1),
      this.db
        .select({
          all: sql<number>`count(*)::int`,
          active: sql<number>`(count(*) FILTER (WHERE ${tasks.completedAt} IS NULL))::int`,
          completed: sql<number>`count(${tasks.completedAt})::int`,
        })
        .from(tasks)
        .where(mine),
    ]);

    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map((row) => toResponse(row.task)),
      counts,
      nextCursor:
        rows.length > query.limit
          ? encodeCursor(query.sort, { keys: last.keys, id: last.task.id })
          : null,
    };
  }

  async create(userId: string, task: CreateTask) {
    const { title, notes, dueDate, priority } = task;
    const [row] = await this.db
      .insert(tasks)
      .values({ userId, title, notes, dueDate, priority })
      .returning();
    return toResponse(row);
  }

  async get(userId: string, id: string) {
    const [row] = await this.db.select().from(tasks).where(ownTask(userId, id));
    return toResponse(found(row));
  }

  async update(userId: string, id: string, changes: UpdateTask) {
    const { completed, ...fields } = changes;
    const current = await this.get(userId, id);
    const changesCompletion =
      completed !== undefined && completed !== current.completed;
    if (Object.keys(fields).length === 0 && !changesCompletion) {
      return current;
    }

    const [row] = await this.db
      .update(tasks)
      .set({
        ...fields,
        updatedAt: sql`now()`,
        ...(completed === true && {
          completedAt: sql`coalesce(${tasks.completedAt}, now())`,
        }),
        ...(completed === false && { completedAt: null }),
      })
      .where(ownTask(userId, id))
      .returning();
    return toResponse(found(row));
  }

  async remove(userId: string, id: string) {
    const [row] = await this.db
      .update(tasks)
      .set({ deletedAt: sql`now()` })
      .where(ownTask(userId, id))
      .returning({ id: tasks.id });
    found(row);
  }

  /** Restoring a task that is not deleted returns it, so a retry is safe. */
  async restore(userId: string, id: string) {
    const [row] = await this.db
      .update(tasks)
      .set({ deletedAt: null })
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
      .returning();
    return toResponse(found(row));
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeDeleted() {
    try {
      const result = await this.db
        .delete(tasks)
        .where(sql`${tasks.deletedAt} < now() - interval '30 days'`);
      this.logger.log(`Permanently removed ${result.rowCount} deleted tasks`);
    } catch (error) {
      this.logger.error('Could not remove old deleted tasks', error.stack);
    }
  }
}

function ownTask(userId: string, id: string) {
  return and(
    eq(tasks.id, id),
    eq(tasks.userId, userId),
    isNull(tasks.deletedAt),
  );
}

function found<T>(row: T | undefined): T {
  if (!row) {
    throw new NotFoundException('Task not found');
  }
  return row;
}

function toResponse(row: TaskRow) {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    dueDate: row.dueDate,
    priority: row.priority,
    completed: row.completedAt !== null,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
