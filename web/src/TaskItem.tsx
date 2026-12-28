import type { Priority, Task } from './api';
import { describeDue } from './dates';

const LEVELS: Priority[] = ['low', 'medium', 'high'];

export const checkboxId = (taskId: string) => `task-check-${taskId}`;
export const titleId = (taskId: string) => `task-title-${taskId}`;

interface Props {
  task: Task;
  today: string;
  selected: boolean;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
}

export function TaskItem({ task, today, selected, onOpen, onToggle }: Props) {
  const due = describeDue(task.dueDate, task.completed, today);
  const level = LEVELS.indexOf(task.priority);
  return (
    <li
      className="task"
      data-completed={task.completed}
      data-selected={selected}
    >
      <label className="check">
        <input
          id={checkboxId(task.id)}
          type="checkbox"
          checked={task.completed}
          aria-label={`Completed: ${task.title}`}
          onChange={() => onToggle(task)}
        />
      </label>
      <div className="task-text">
        <button
          id={titleId(task.id)}
          type="button"
          className="task-title"
          onClick={() => onOpen(task)}
        >
          {task.title}
        </button>
        {task.notes && <p className="task-notes">{task.notes}</p>}
      </div>
      <div className="task-details">
        <span className="due" data-tone={due.tone}>
          {due.text}
        </span>
        <span className="priority">
          <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">
            {LEVELS.map((name, i) => (
              <rect
                key={name}
                x={i * 6}
                y={9 - i * 4.5}
                width="4"
                height={5 + i * 4.5}
                rx="1"
                className={i <= level ? 'bar-on' : 'bar-off'}
              />
            ))}
          </svg>
          <span className="priority-name">{task.priority}</span>
        </span>
      </div>
    </li>
  );
}
