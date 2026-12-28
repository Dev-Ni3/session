import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Users live in the sign-in service, so there is no foreign key here.
    userId: uuid('user_id').notNull(),
    title: varchar('title', { length: 120 }).notNull(),
    notes: varchar('notes', { length: 1000 }).notNull().default(''),
    priority: varchar('priority', {
      length: 6,
      enum: ['low', 'medium', 'high'],
    })
      .notNull()
      .default('medium'),
    dueDate: date('due_date', { mode: 'string' }),
    completedAt: timestamptz('completed_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
    deletedAt: timestamptz('deleted_at'),
  },
  (table) => [
    check('tasks_title_check', sql`length(trim(${table.title})) > 0`),
    check(
      'tasks_priority_check',
      sql`${table.priority} IN ('low', 'medium', 'high')`,
    ),
    index('tasks_user_due_idx')
      .on(table.userId, table.dueDate)
      .where(sql`${table.deletedAt} IS NULL`),
  ],
);

export type TaskRow = typeof tasks.$inferSelect;
export type Priority = TaskRow['priority'];
