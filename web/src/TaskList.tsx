import type { Task } from './api';
import { TaskItem } from './TaskItem';

interface Props {
  tasks: Task[];
  today: string;
  selectedId?: string;
  hasMore: boolean;
  loadingMore: boolean;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
  onLoadMore: () => void;
}

export function TaskList(props: Props) {
  const { tasks, today, selectedId, onOpen, onToggle } = props;
  const groups = [
    ['Active', tasks.filter((task) => !task.completed)],
    ['Completed', tasks.filter((task) => task.completed)],
  ] as const;

  return (
    <>
      {groups.map(
        ([name, group]) =>
          group.length > 0 && (
            <section key={name} aria-label={`${name} tasks`}>
              <h2 className="group-name">{name}</h2>
              <ul className="card task-group">
                {group.map((task) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    today={today}
                    selected={task.id === selectedId}
                    onOpen={onOpen}
                    onToggle={onToggle}
                  />
                ))}
              </ul>
            </section>
          ),
      )}
      {props.hasMore && (
        <button
          type="button"
          className="button secondary show-more"
          aria-disabled={props.loadingMore}
          onClick={props.onLoadMore}
        >
          {props.loadingMore ? 'Loading…' : 'Show more'}
        </button>
      )}
    </>
  );
}
