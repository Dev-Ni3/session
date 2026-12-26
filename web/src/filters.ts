import type { Priority } from './api';

export type Status = 'all' | 'active' | 'completed';
export type Sort = 'due' | 'priority' | 'newest';

export interface Filters {
  status: Status;
  priority: Priority | '';
  q: string;
  sort: Sort;
}

export const MAX_SEARCH_LENGTH = 200;

function oneOf<T extends string>(
  value: string | null,
  allowed: T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Unknown values in the URL fall back to the defaults. */
export function readFilters(): Filters {
  const query = new URLSearchParams(window.location.search);
  return {
    status: oneOf(query.get('status'), ['all', 'active', 'completed'], 'all'),
    priority: oneOf(query.get('priority'), ['', 'low', 'medium', 'high'], ''),
    q: (query.get('q') ?? '').slice(0, MAX_SEARCH_LENGTH),
    sort: oneOf(query.get('sort'), ['due', 'priority', 'newest'], 'due'),
  };
}

export function writeFilters(filters: Filters) {
  const query = new URLSearchParams();
  if (filters.status !== 'all') query.set('status', filters.status);
  if (filters.priority) query.set('priority', filters.priority);
  if (filters.q) query.set('q', filters.q);
  if (filters.sort !== 'due') query.set('sort', filters.sort);
  const search = query.size > 0 ? `?${query}` : '';
  window.history.replaceState(null, '', window.location.pathname + search);
}
