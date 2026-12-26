import type { Filters } from './filters';

export type Priority = 'low' | 'medium' | 'high';

export interface TaskFields {
  title: string;
  notes: string;
  dueDate: string | null;
  priority: Priority;
}

export interface Task extends TaskFields {
  id: string;
  completed: boolean;
}

export interface Counts {
  all: number;
  active: number;
  completed: number;
}

export interface TaskPageData {
  items: Task[];
  counts: Counts;
  nextCursor: string | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(`Request failed with status ${status}`);
  }
}

async function send<T>(method: string, path: string, body?: object) {
  const response = await fetch(`/api/tasks${path}`, {
    method,
    headers: {
      // The API requires this header on changes that use the sign-in cookie.
      'X-Requested-With': 'fetch',
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    throw new ApiError(response.status, details?.error?.fields);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export function listTasks(
  filters: Filters,
  limit: number,
  cursor?: string | null,
) {
  const query = new URLSearchParams({
    status: filters.status,
    sort: filters.sort,
    limit: String(limit),
  });
  if (filters.priority) query.set('priority', filters.priority);
  if (filters.q) query.set('q', filters.q);
  if (cursor) query.set('cursor', cursor);
  return send<TaskPageData>('GET', `?${query}`);
}

export const createTask = (fields: TaskFields) =>
  send<Task>('POST', '', fields);

export const updateTask = (
  id: string,
  changes: Partial<TaskFields & { completed: boolean }>,
) => send<Task>('PATCH', `/${id}`, changes);

export const deleteTask = (id: string) => send<void>('DELETE', `/${id}`);

export const restoreTask = (id: string) => send<Task>('POST', `/${id}/restore`);
