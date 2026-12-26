import {
  type FormEvent,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { ApiError, type Priority, type Task, type TaskFields } from './api';

export interface TaskFormHandle {
  /** Asks about unsaved changes. False means the form must stay open. */
  canClose: () => boolean;
}

interface Props {
  task: Task | null;
  modal: boolean;
  handle: RefObject<TaskFormHandle | null>;
  onSave: (fields: TaskFields) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

type Errors = Partial<Record<string, string>>;

const PRIORITIES: Priority[] = ['low', 'medium', 'high'];

export function TaskForm(props: Props) {
  const { task, modal, handle, onSave, onDelete, onClose } = props;
  const [initial] = useState({
    title: task?.title ?? '',
    notes: task?.notes ?? '',
    dueDate: task?.dueDate ?? '',
    priority: task?.priority ?? ('medium' as Priority),
  });
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<'save' | 'delete' | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);

  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some(
    (name) => values[name] !== initial[name],
  );

  useImperativeHandle(handle, () => ({
    canClose: () =>
      !busy && (!dirty || window.confirm('Discard your unsaved changes?')),
  }));

  useEffect(() => titleInput.current?.focus(), []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Move to the first problem, or back to the button when the save failed.
  useEffect(() => {
    const invalid = form.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    if (invalid) invalid.focus();
    else if (failure === 'save') saveButton.current?.focus();
  }, [errors, failure]);

  function change(changes: Partial<typeof initial>) {
    setValues((current) => ({ ...current, ...changes }));
  }

  function validate(): Errors {
    const found: Errors = {};
    const title = values.title.trim();
    if (!title) found.title = 'Enter a title';
    else if ([...title].length > 120) {
      found.title = 'Use 120 characters or fewer';
    }
    if ([...values.notes].length > 1000) {
      found.notes = 'Use 1,000 characters or fewer';
    }
    const dueDate = form.current?.elements.namedItem('dueDate');
    if ((dueDate as HTMLInputElement | null)?.validity.badInput) {
      found.dueDate = 'Enter the full date, or clear it';
    }
    return found;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = validate();
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;

    setBusy('save');
    try {
      await onSave({
        ...values,
        title: values.title.trim(),
        dueDate: values.dueDate || null,
      });
    } catch (error) {
      const fields = error instanceof ApiError ? error.fields : {};
      setBusy(null);
      if (Object.keys(fields).length > 0) setErrors(fields);
      else setFailure('save');
    }
  }

  async function remove() {
    if (busy) return;
    setFailure(null);
    setBusy('delete');
    try {
      await onDelete();
    } catch {
      setBusy(null);
      setFailure('delete');
    }
  }

  const describe = (name: string) => ({
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });
  const errorFor = (name: string) =>
    errors[name] && (
      <p id={`${name}-error`} className="field-error" role="alert">
        {errors[name]}
      </p>
    );

  let saveLabel = task ? 'Save changes' : 'Add task';
  if (failure === 'save') saveLabel = 'Try again';
  if (busy === 'save') saveLabel = 'Saving…';

  return (
    <div
      className="form-panel"
      role="dialog"
      aria-modal={modal}
      aria-labelledby="form-heading"
    >
      <form ref={form} onSubmit={save} noValidate>
        <div className="form-header">
          <h2 id="form-heading">{task ? 'Edit task' : 'New task'}</h2>
          <button
            type="button"
            className="close"
            aria-label="Close"
            onClick={onClose}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M2 2l12 12M14 2L2 14"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
          </button>
        </div>

        {failure && (
          <p className="banner" role="alert">
            {failure === 'save'
              ? 'Couldn’t save this task. Your text is still here, so you can try again.'
              : 'Couldn’t delete this task. Try again.'}
          </p>
        )}

        <div className="field">
          <label htmlFor="title">Title</label>
          <input
            ref={titleInput}
            id="title"
            autoComplete="off"
            value={values.title}
            onChange={(event) => change({ title: event.target.value })}
            aria-required="true"
            {...describe('title')}
          />
          {errorFor('title')}
        </div>

        <div className="field">
          <label htmlFor="notes">Notes</label>
          <textarea
            id="notes"
            rows={3}
            value={values.notes}
            onChange={(event) => change({ notes: event.target.value })}
            {...describe('notes')}
          />
          {errorFor('notes')}
        </div>

        <div className="field">
          <label htmlFor="dueDate">Due date</label>
          <input
            id="dueDate"
            name="dueDate"
            type="date"
            value={values.dueDate}
            onChange={(event) => change({ dueDate: event.target.value })}
            {...describe('dueDate')}
          />
          {errorFor('dueDate')}
        </div>

        <fieldset className="field">
          <legend>Priority</legend>
          <div className="priorities">
            {PRIORITIES.map((priority) => (
              <label key={priority}>
                <input
                  type="radio"
                  name="priority"
                  value={priority}
                  checked={values.priority === priority}
                  onChange={() => change({ priority })}
                />
                {priority}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="form-actions">
          <button
            ref={saveButton}
            type="submit"
            className="button primary"
            disabled={busy !== null}
          >
            {saveLabel}
          </button>
          {task && (
            <button
              type="button"
              className="button danger"
              disabled={busy !== null}
              onClick={remove}
            >
              Delete
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
