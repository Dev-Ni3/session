import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  ApiError,
  createTask,
  deleteTask,
  listTasks,
  restoreTask,
  type Task,
  type TaskFields,
  type TaskPageData,
  updateTask,
} from './api';
import { formatHeading, localToday } from './dates';
import { type Filters, readFilters, writeFilters } from './filters';
import { TaskForm, type TaskFormHandle } from './TaskForm';
import { checkboxId, titleId } from './TaskItem';
import { TaskList } from './TaskList';
import { TaskToolbar } from './TaskToolbar';
import { UndoToast } from './UndoToast';

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 300;
const PHONE = '(max-width: 767.98px)';

interface Toast {
  key: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function TaskPage() {
  const [filters, setFilters] = useState(readFilters);
  const [search, setSearch] = useState(filters.q);
  const [data, setData] = useState<TaskPageData | null>(null);
  const [loadError, setLoadError] = useState<'failed' | 'signed-out' | null>(
    null,
  );
  const [loadingMore, setLoadingMore] = useState(false);
  // Ticks shown before the server confirms them, by task ID.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<{ key: number; task: Task | null } | null>(
    null,
  );
  const [toast, setToast] = useState<Toast | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const today = useToday();
  const isPhone = useIsPhone();

  const nextKey = useRef(0);
  const latestLoad = useRef(0);
  const latestTick = useRef<Record<string, number>>({});
  const tickQueue = useRef(Promise.resolve());
  const formHandle = useRef<TaskFormHandle>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const refocusCheckbox = useRef<string | null>(null);
  const focusRestored = useRef<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const listRegion = useRef<HTMLDivElement>(null);

  /** Loads at least `count` tasks. Replies to older loads are ignored. */
  const load = useCallback(
    async (count = PAGE_SIZE) => {
      const id = ++latestLoad.current;
      setLoadingMore(false);
      try {
        let page = null as TaskPageData | null;
        do {
          const missing = count - (page?.items.length ?? 0);
          const next: TaskPageData = await listTasks(
            filters,
            Math.min(100, Math.max(PAGE_SIZE, missing)),
            page?.nextCursor,
          );
          page = { ...next, items: [...(page?.items ?? []), ...next.items] };
        } while (page.nextCursor && page.items.length < count);
        if (id !== latestLoad.current) return;
        setData(page);
        setLoadError(null);
      } catch (error) {
        if (id !== latestLoad.current) return;
        const signedOut = error instanceof ApiError && error.status === 401;
        setLoadError(signedOut ? 'signed-out' : 'failed');
      }
    },
    [filters],
  );

  // Changes finish after filters may have moved on, so always reload with the
  // current filters.
  const reload = useRef(() => load());
  reload.current = () => load(data?.items.length);

  useEffect(() => {
    writeFilters(filters);
    void load();
  }, [filters, load]);

  useEffect(() => {
    const q = search.trim();
    if (q === filters.q) return;
    const timer = setTimeout(
      () => setFilters((current) => ({ ...current, q })),
      SEARCH_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [search, filters.q]);

  // A ticked task moves to the other group, which would drop keyboard focus.
  useLayoutEffect(() => {
    if (!refocusCheckbox.current) return;
    const checkbox = document.getElementById(
      checkboxId(refocusCheckbox.current),
    );
    refocusCheckbox.current = null;
    (checkbox ?? listRegion.current)?.focus();
  }, [ticks]);

  // Undo disappears once used, so focus moves to the task it brought back.
  useLayoutEffect(() => {
    if (!focusRestored.current) return;
    const title = document.getElementById(titleId(focusRestored.current));
    focusRestored.current = null;
    (title ?? addButton.current)?.focus();
  }, [data]);

  useEffect(() => {
    if (!form) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && formHandle.current?.canClose()) closeForm();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [form]);

  // Runs after the closed form is gone and the page is usable again.
  useEffect(() => {
    if (form || !returnFocusTo.current) return;
    const target = returnFocusTo.current;
    returnFocusTo.current = null;
    (target.isConnected ? target : addButton.current)?.focus();
  }, [form]);

  function changeFilters(changes: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...changes }));
  }

  function clearFilters() {
    setSearch('');
    changeFilters({ status: 'all', priority: '', q: '' });
    listRegion.current?.focus();
  }

  function openForm(task: Task | null) {
    if (form && !formHandle.current?.canClose()) return;
    returnFocusTo.current = document.activeElement as HTMLElement;
    setForm({ key: ++nextKey.current, task });
  }

  function closeForm() {
    setForm(null);
  }

  function showToast(content: Omit<Toast, 'key'>) {
    setToast({ key: ++nextKey.current, ...content });
  }

  async function save(fields: TaskFields) {
    const task = form?.task;
    await (task ? updateTask(task.id, fields) : createTask(fields));
    closeForm();
    setAnnouncement(task ? 'Changes saved' : 'Task added');
    await reload.current();
  }

  async function remove(task: Task) {
    await deleteTask(task.id);
    // Focus goes to Undo instead of the row, which is about to disappear.
    returnFocusTo.current = null;
    closeForm();
    showToast({
      message: `Deleted “${task.title}”`,
      actionLabel: 'Undo',
      onAction: () => void undoDelete(task),
    });
    await reload.current();
  }

  async function undoDelete(task: Task) {
    setToast(null);
    try {
      await restoreTask(task.id);
    } catch {
      showToast({
        message: `Couldn’t restore “${task.title}”`,
        actionLabel: 'Try again',
        onAction: () => void undoDelete(task),
      });
      return;
    }
    setAnnouncement('Task restored');
    focusRestored.current = task.id;
    await reload.current();
  }

  function toggle(task: Task) {
    const { id } = task;
    const completed = !task.completed;
    const tick = ++nextKey.current;
    latestTick.current[id] = tick;
    if (document.activeElement?.id === checkboxId(id)) {
      refocusCheckbox.current = id;
    }
    setTicks((current) => ({ ...current, [id]: completed }));

    // One at a time, so quick ticks reach the server in order.
    tickQueue.current = tickQueue.current.then(async () => {
      try {
        await updateTask(id, { completed });
        await reload.current();
      } catch {
        showToast({ message: `Couldn’t update “${task.title}”. Try again.` });
      }
      if (latestTick.current[id] !== tick) return;
      if (document.activeElement?.id === checkboxId(id)) {
        refocusCheckbox.current = id;
      }
      setTicks(({ [id]: _done, ...rest }) => rest);
    });
  }

  async function loadMore() {
    if (loadingMore || !data?.nextCursor) return;
    const id = ++latestLoad.current;
    setLoadingMore(true);
    try {
      const next = await listTasks(filters, PAGE_SIZE, data.nextCursor);
      if (id !== latestLoad.current) return;
      setData({ ...next, items: [...data.items, ...next.items] });
    } catch {
      if (id !== latestLoad.current) return;
      showToast({ message: 'Couldn’t load more tasks. Try again.' });
    }
    setLoadingMore(false);
  }

  const view = data && withTicks(data, ticks, filters);

  let content: ReactNode;
  if (loadError) {
    const signedOut = loadError === 'signed-out';
    content = (
      <Message
        alert
        title={signedOut ? 'You’re signed out' : 'Couldn’t load your tasks'}
        text={
          signedOut
            ? 'Sign in, then try again.'
            : 'Check your connection, then try again.'
        }
      >
        <button
          type="button"
          className="button primary"
          onClick={() => {
            setLoadError(null);
            setData(null);
            listRegion.current?.focus();
            void load();
          }}
        >
          Try again
        </button>
      </Message>
    );
  } else if (!view) {
    content = <Placeholder />;
  } else if (view.counts.all === 0) {
    content = (
      <Message title="No tasks yet" text="Add the first thing you need to do.">
        <button
          type="button"
          className="button primary"
          onClick={() => openForm(null)}
        >
          Add task
        </button>
      </Message>
    );
  } else if (view.items.length === 0) {
    content = (
      <Message
        title="No tasks match"
        text="Try another word or remove a filter."
      >
        <button
          type="button"
          className="button secondary"
          onClick={clearFilters}
        >
          Clear filters
        </button>
      </Message>
    );
  } else {
    content = (
      <TaskList
        tasks={view.items}
        today={today}
        selectedId={form?.task?.id}
        hasMore={view.nextCursor !== null}
        loadingMore={loadingMore}
        onOpen={openForm}
        onToggle={toggle}
        onLoadMore={() => void loadMore()}
      />
    );
  }

  return (
    <div className="page">
      <main inert={isPhone && form !== null}>
        <header className="page-header">
          <div>
            <p>{formatHeading(today)}</p>
            <h1>Tasks</h1>
          </div>
          <button
            ref={addButton}
            type="button"
            className="button primary add"
            onClick={() => openForm(null)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 1v14M1 8h14" stroke="currentColor" strokeWidth="2" />
            </svg>
            Add task
          </button>
        </header>
        <TaskToolbar
          filters={filters}
          search={search}
          counts={view?.counts}
          onSearch={setSearch}
          onChange={changeFilters}
        />
        <div
          ref={listRegion}
          className="list"
          role="region"
          aria-label="Task list"
          tabIndex={-1}
        >
          {content}
        </div>
      </main>

      {form && (
        <TaskForm
          key={form.key}
          task={form.task}
          modal={isPhone}
          handle={formHandle}
          onSave={save}
          onDelete={() => remove(form.task!)}
          onClose={() => {
            if (formHandle.current?.canClose()) closeForm();
          }}
        />
      )}

      {toast && (
        <UndoToast
          {...toast}
          key={toast.key}
          onExpire={() => {
            if (document.activeElement?.closest('.toast')) {
              addButton.current?.focus();
            }
            setToast(null);
          }}
        />
      )}
      <p className="sr-only" role="status">
        {announcement}
      </p>
    </div>
  );
}

/** Applies unconfirmed ticks to the last saved list and counts. */
function withTicks(
  data: TaskPageData,
  ticks: Record<string, boolean>,
  filters: Filters,
): TaskPageData {
  const counts = { ...data.counts };
  const items = data.items.map((task) => {
    const completed = ticks[task.id] ?? task.completed;
    if (completed === task.completed) return task;
    counts.completed += completed ? 1 : -1;
    counts.active -= completed ? 1 : -1;
    return { ...task, completed };
  });
  return {
    ...data,
    counts,
    items: items.filter(
      (task) =>
        filters.status === 'all' ||
        !(task.id in ticks) ||
        task.completed === (filters.status === 'completed'),
    ),
  };
}

function Message(props: {
  title: string;
  text: string;
  alert?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="card message" role={props.alert ? 'alert' : undefined}>
      <h2>{props.title}</h2>
      <p>{props.text}</p>
      {props.children}
    </div>
  );
}

function Placeholder() {
  return (
    <div className="card placeholder" aria-busy="true">
      <p className="sr-only">Loading tasks</p>
      {[235, 175, 215, 134].map((width) => (
        <div key={width} className="placeholder-row">
          <span />
          <span style={{ width }} />
        </div>
      ))}
    </div>
  );
}

function useIsPhone() {
  const [isPhone, setIsPhone] = useState(
    () => window.matchMedia(PHONE).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(PHONE);
    const update = () => setIsPhone(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return isPhone;
}

/** Keeps "today" right when a tab is left open overnight. */
function useToday() {
  const [today, setToday] = useState(() => localToday());
  useEffect(() => {
    const update = () => setToday(localToday());
    document.addEventListener('visibilitychange', update);
    const timer = setInterval(update, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', update);
      clearInterval(timer);
    };
  }, []);
  return today;
}
