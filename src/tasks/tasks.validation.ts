import { isUuid } from '../common/is-uuid';
import {
  FieldErrors,
  ValidationException,
} from '../common/validation.exception';
import { Priority } from './tasks.schema';

export type Status = 'all' | 'active' | 'completed';
export type Sort = 'due' | 'priority' | 'newest';

export interface TaskFields {
  title: string;
  notes: string;
  dueDate: string | null;
  priority: Priority;
}

export type CreateTask = Pick<TaskFields, 'title'> & Partial<TaskFields>;
export type UpdateTask = Partial<TaskFields> & { completed?: boolean };

/** The sort keys and ID of the last task on a page. */
export interface Cursor {
  keys: string[];
  id: string;
}

export interface ListQuery {
  status: Status;
  priority?: Priority;
  q: string;
  sort: Sort;
  limit: number;
  cursor?: Cursor;
}

const PRIORITIES: readonly string[] = ['low', 'medium', 'high'];
const STATUSES: readonly string[] = ['all', 'active', 'completed'];
const SORTS: readonly string[] = ['due', 'priority', 'newest'];

/** How many keys each sort uses before the ID, counting "completed" first. */
export const SORT_KEY_COUNT: Record<Sort, number> = {
  due: 3,
  priority: 4,
  newest: 2,
};

// Counts characters the way PostgreSQL does, so an emoji is one, not two.
const lengthOf = (text: string) => [...text].length;

// PostgreSQL text cannot hold a NUL character.
const isText = (value: unknown): value is string =>
  typeof value === 'string' && !value.includes('\0');

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !value.startsWith('0000') &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value)
  );
}

function parseFields(body: unknown, errors: FieldErrors): UpdateTask {
  const input = (body ?? {}) as Record<string, unknown>;
  const task: UpdateTask = {};

  if (input.title !== undefined) {
    const title = isText(input.title) ? input.title.trim() : undefined;
    if (title === undefined) {
      errors.title = 'Enter the title as text';
    } else if (!title) {
      errors.title = 'Enter a title';
    } else if (lengthOf(title) > 120) {
      errors.title = 'Use 120 characters or fewer';
    } else {
      task.title = title;
    }
  }
  if (input.notes !== undefined) {
    if (!isText(input.notes)) {
      errors.notes = 'Enter the notes as text';
    } else if (lengthOf(input.notes) > 1000) {
      errors.notes = 'Use 1,000 characters or fewer';
    } else {
      task.notes = input.notes;
    }
  }
  if (input.dueDate !== undefined) {
    if (input.dueDate === null || isCalendarDate(input.dueDate)) {
      task.dueDate = input.dueDate as string | null;
    } else {
      errors.dueDate = 'Enter a real date as YYYY-MM-DD';
    }
  }
  if (input.priority !== undefined) {
    if (PRIORITIES.includes(input.priority as string)) {
      task.priority = input.priority as Priority;
    } else {
      errors.priority = 'Choose low, medium or high';
    }
  }
  return task;
}

function throwIfAny(errors: FieldErrors) {
  if (Object.keys(errors).length > 0) {
    throw new ValidationException(errors);
  }
}

export function parseCreate(body: unknown): CreateTask {
  const errors: FieldErrors = {};
  const task = parseFields(body, errors);
  if (task.title === undefined && !errors.title) {
    errors.title = 'Enter a title';
  }
  throwIfAny(errors);
  return task as CreateTask;
}

export function parseUpdate(body: unknown): UpdateTask {
  const errors: FieldErrors = {};
  const task = parseFields(body, errors);
  const completed = (body as Record<string, unknown> | null)?.completed;
  if (typeof completed === 'boolean') {
    task.completed = completed;
  } else if (completed !== undefined) {
    errors.completed = 'Use true or false';
  }
  throwIfAny(errors);
  return task;
}

export function parseListQuery(query: Record<string, unknown>): ListQuery {
  const errors: FieldErrors = {};
  const { status = 'all', priority, q = '', sort = 'due', cursor } = query;
  const limit = query.limit ?? '50';

  if (!STATUSES.includes(status as string)) {
    errors.status = 'Choose all, active or completed';
  }
  if (priority !== undefined && !PRIORITIES.includes(priority as string)) {
    errors.priority = 'Choose low, medium or high';
  }
  if (!isText(q) || lengthOf(q) > 200) {
    errors.q = 'Use 200 characters or fewer';
  }
  if (!SORTS.includes(sort as string)) {
    errors.sort = 'Choose due, priority or newest';
  }
  if (
    typeof limit !== 'string' ||
    !/^\d{1,3}$/.test(limit) ||
    +limit < 1 ||
    +limit > 100
  ) {
    errors.limit = 'Use a number from 1 to 100';
  }
  const decoded =
    cursor === undefined || errors.sort
      ? undefined
      : decodeCursor(cursor, sort as Sort);
  if (decoded === null) {
    errors.cursor = 'Use the cursor from the previous page';
  }
  throwIfAny(errors);

  return {
    status: status as Status,
    priority: priority as Priority | undefined,
    q: (q as string).trim(),
    sort: sort as Sort,
    limit: Number(limit),
    cursor: decoded ?? undefined,
  };
}

export function encodeCursor(sort: Sort, { keys, id }: Cursor): string {
  return Buffer.from(JSON.stringify([sort, id, ...keys])).toString('base64url');
}

function decodeCursor(value: unknown, sort: Sort): Cursor | null {
  try {
    const parts = JSON.parse(
      Buffer.from(value as string, 'base64url').toString(),
    );
    const [cursorSort, id, ...keys] = parts;
    const valid =
      cursorSort === sort &&
      isUuid(id) &&
      keys.length === SORT_KEY_COUNT[sort] &&
      keys.every((key) => typeof key === 'string' && /^-?\d{1,18}$/.test(key));
    return valid ? { keys, id } : null;
  } catch {
    return null;
  }
}
