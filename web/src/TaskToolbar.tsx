import type { Counts, Priority } from './api';
import { type Filters, MAX_SEARCH_LENGTH, type Sort } from './filters';

const TABS = [
  ['all', 'All'],
  ['active', 'Active'],
  ['completed', 'Completed'],
] as const;

interface Props {
  filters: Filters;
  search: string;
  counts?: Counts;
  onSearch: (text: string) => void;
  onChange: (changes: Partial<Filters>) => void;
}

export function TaskToolbar(props: Props) {
  const { filters, search, counts, onSearch, onChange } = props;
  return (
    <div className="toolbar">
      <div className="tabs" role="group" aria-label="Filter by status">
        {TABS.map(([status, label]) => (
          <button
            key={status}
            type="button"
            aria-pressed={filters.status === status}
            onClick={() => onChange({ status })}
          >
            {label} {counts && <span>{counts[status]}</span>}
          </button>
        ))}
      </div>
      <input
        type="search"
        className="search"
        aria-label="Search titles and notes"
        placeholder="Search titles and notes"
        maxLength={MAX_SEARCH_LENGTH}
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
      <select
        aria-label="Filter by priority"
        value={filters.priority}
        onChange={(event) =>
          onChange({ priority: event.target.value as Priority | '' })
        }
      >
        <option value="">Any priority</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
      <select
        aria-label="Sort tasks"
        value={filters.sort}
        onChange={(event) => onChange({ sort: event.target.value as Sort })}
      >
        <option value="due">Sort by due date</option>
        <option value="priority">Sort by priority</option>
        <option value="newest">Sort by newest</option>
      </select>
    </div>
  );
}
