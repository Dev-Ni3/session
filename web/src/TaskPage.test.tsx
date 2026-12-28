import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from './api';
import { describeDue, localToday } from './dates';
import { TaskPage } from './TaskPage';

type Reply = { status: number; body?: unknown };
type Intercept = (method: string, url: URL) => Promise<Reply> | undefined;

let tasks: Task[];
let requests: string[];
let intercept: Intercept;

function dayFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localToday(date);
}

const task = (id: string, changes: Partial<Task> = {}): Task => ({
  id,
  title: `Task ${id}`,
  notes: '',
  dueDate: null,
  priority: 'medium',
  completed: false,
  ...changes,
});

/** A small stand-in for the API, which has its own tests. */
function serve(method: string, url: URL, body: Partial<Task>): Reply {
  const [, id, restore] = url.pathname.replace('/api/tasks', '').split('/');
  if (method === 'GET') {
    const query = Object.fromEntries(url.searchParams);
    const start = Number(query.cursor ?? 0);
    const end = start + Number(query.limit);
    const matching = tasks
      .filter(
        (t) =>
          (query.status === 'all' ||
            t.completed === (query.status === 'completed')) &&
          (!query.priority || t.priority === query.priority) &&
          (t.title + t.notes)
            .toLowerCase()
            .includes((query.q ?? '').toLowerCase()),
      )
      .sort((a, b) => Number(a.completed) - Number(b.completed));
    const completed = tasks.filter((t) => t.completed).length;
    return {
      status: 200,
      body: {
        items: matching.slice(start, end),
        counts: {
          all: tasks.length,
          active: tasks.length - completed,
          completed,
        },
        nextCursor: end < matching.length ? String(end) : null,
      },
    };
  }
  if (restore) {
    tasks = [...tasks, deleted!];
    return { status: 200, body: deleted };
  }
  if (method === 'POST') {
    const created = task(`new-${tasks.length}`, body);
    tasks = [...tasks, created];
    return { status: 201, body: created };
  }
  if (method === 'DELETE') {
    deleted = tasks.find((t) => t.id === id);
    tasks = tasks.filter((t) => t.id !== id);
    return { status: 204 };
  }
  tasks = tasks.map((t) => (t.id === id ? { ...t, ...body } : t));
  return { status: 200, body: tasks.find((t) => t.id === id) };
}
let deleted: Task | undefined;

const fail: Intercept = () => Promise.reject(new TypeError('Failed to fetch'));
const failOn =
  (failing: string): Intercept =>
  (method, url) =>
    method === failing ? fail(method, url) : undefined;

beforeEach(() => {
  tasks = [];
  requests = [];
  intercept = () => undefined;
  window.history.replaceState(null, '', '/tasks');
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost');
    const method = init.method!;
    requests.push(`${method} ${url.pathname}${url.search}`);
    const reply =
      (await intercept(method, url)) ??
      serve(method, url, JSON.parse((init.body as string) ?? '{}'));
    return new Response(
      reply.status === 204 ? null : JSON.stringify(reply.body),
      { status: reply.status },
    );
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const open = async (firstTask = 'Task 1') => {
  const user = userEvent.setup();
  render(<TaskPage />);
  await screen.findByRole('button', { name: firstTask });
  return user;
};
const button = (name: string) => screen.getByRole('button', { name });
const form = () => within(screen.getByRole('dialog'));
const group = (name: string) => within(screen.getByRole('region', { name }));
const writes = () => requests.filter((request) => !request.startsWith('GET'));

describe('screen states', () => {
  it('shows placeholders with the toolbar while loading', () => {
    intercept = () => new Promise(() => {});
    render(<TaskPage />);
    expect(screen.getByText('Loading tasks')).toBeTruthy();
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });

  it('shows "No tasks yet" with a way to add one', async () => {
    render(<TaskPage />);
    const heading = await screen.findByText('No tasks yet');
    const add = within(heading.parentElement!).getByRole('button');
    await userEvent.click(add);
    expect(form().getByText('New task')).toBeTruthy();
  });

  it('shows "No tasks match" and clears the filters', async () => {
    tasks = [task('1')];
    window.history.replaceState(null, '', '/tasks?q=zzz&priority=low');
    render(<TaskPage />);
    await screen.findByText('No tasks match');
    await userEvent.click(button('Clear filters'));
    await screen.findByRole('button', { name: 'Task 1' });
    expect(window.location.search).toBe('');
  });

  it('shows a failed load and tries again', async () => {
    tasks = [task('1')];
    intercept = fail;
    render(<TaskPage />);
    await screen.findByText('Couldn’t load your tasks');
    intercept = () => undefined;
    await userEvent.click(button('Try again'));
    await screen.findByRole('button', { name: 'Task 1' });
  });

  it('says when the user is signed out', async () => {
    intercept = async () => ({ status: 401, body: {} });
    render(<TaskPage />);
    await screen.findByText('You’re signed out');
  });
});

describe('form', () => {
  it('adds a task without a reload (AC1)', async () => {
    tasks = [task('1')];
    const user = await open();
    await user.click(button('Add task'));
    await user.type(form().getByLabelText('Title'), '  Order cake ');
    await user.click(form().getByLabelText('high'));
    await user.click(form().getByRole('button', { name: 'Add task' }));
    await group('Active tasks').findByRole('button', { name: 'Order cake' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(tasks[1]).toMatchObject({
      title: 'Order cake',
      priority: 'high',
      dueDate: null,
    });
  });

  it.each([
    ['', 'Enter a title'],
    ['   ', 'Enter a title'],
    ['x'.repeat(121), 'Use 120 characters or fewer'],
  ])('explains a bad title and saves nothing (AC2)', async (title, message) => {
    tasks = [task('1')];
    const user = await open();
    await user.click(button('Add task'));
    const input = form().getByLabelText('Title');
    fireEvent.change(input, { target: { value: title } });
    await user.click(form().getByRole('button', { name: 'Add task' }));
    expect(form().getByRole('alert').textContent).toBe(message);
    expect(input.getAttribute('aria-describedby')).toBe('title-error');
    expect(document.activeElement).toBe(input);
    expect(writes()).toEqual([]);
  });

  it('edits every field (AC3)', async () => {
    tasks = [task('1', { notes: 'Old', dueDate: '2026-12-28' })];
    const user = await open();
    await user.click(button('Task 1'));
    const title = form().getByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Renamed');
    fireEvent.change(form().getByLabelText('Due date'), {
      target: { value: '' },
    });
    await user.click(form().getByLabelText('low'));
    await user.click(button('Save changes'));
    await screen.findByRole('button', { name: 'Renamed' });
    expect(tasks[0]).toMatchObject({
      title: 'Renamed',
      notes: 'Old',
      dueDate: null,
      priority: 'low',
    });
  });

  it('prevents a second save while saving', async () => {
    tasks = [task('1')];
    const user = await open();
    await user.click(button('Add task'));
    await user.type(form().getByLabelText('Title'), 'Once');
    let finish = (_reply: Reply) => {};
    intercept = (method) =>
      method === 'POST'
        ? new Promise((resolve) => (finish = resolve))
        : undefined;
    await user.click(form().getByRole('button', { name: 'Add task' }));
    expect((button('Saving…') as HTMLButtonElement).disabled).toBe(true);
    await user.keyboard('{Escape}');
    await user.type(form().getByLabelText('Title'), '{Enter}');
    expect(writes()).toHaveLength(1);
    await act(async () => finish({ status: 201, body: {} }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps the text after a failed save, then retries (AC11)', async () => {
    tasks = [task('1')];
    const user = await open();
    await user.click(button('Task 1'));
    await user.type(form().getByLabelText('Title'), ' edited');
    intercept = failOn('PATCH');
    await user.click(button('Save changes'));
    const retry = await form().findByRole('button', { name: 'Try again' });
    expect(form().getByRole('alert').textContent).toMatch(/Couldn’t save/);
    expect(document.activeElement).toBe(retry);
    expect((form().getByLabelText('Title') as HTMLInputElement).value).toBe(
      'Task 1 edited',
    );
    button('Task 1');

    intercept = () => undefined;
    await user.click(retry);
    await screen.findByRole('button', { name: 'Task 1 edited' });
  });

  it('shows problems found only by the server', async () => {
    tasks = [task('1')];
    const user = await open();
    await user.click(button('Task 1'));
    intercept = async (method) =>
      method === 'PATCH'
        ? {
            status: 400,
            body: { error: { fields: { dueDate: 'Enter a real date' } } },
          }
        : (undefined as never);
    await user.click(button('Save changes'));
    await form().findByText('Enter a real date');
  });

  it('asks before losing unsaved changes, and Esc closes (AC12)', async () => {
    tasks = [task('1')];
    const user = await open();
    await user.click(button('Task 1'));
    await user.type(form().getByLabelText('Title'), '!');
    vi.mocked(window.confirm).mockReturnValue(false);
    await user.keyboard('{Escape}');
    await user.click(button('Close'));
    await user.click(button('Add task'));
    expect(form().getByText('Edit task')).toBeTruthy();
    expect(window.confirm).toHaveBeenCalledTimes(3);

    vi.mocked(window.confirm).mockReturnValue(true);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(button('Task 1'));
  });
});

describe('list', () => {
  const check = (title: string) =>
    screen.getByRole('checkbox', { name: `Completed: ${title}` });

  it('completes and reopens at once, keeping focus (AC4, AC5)', async () => {
    tasks = [task('1'), task('2')];
    const user = await open();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    intercept = (method) =>
      method === 'PATCH' ? held.then(() => undefined as never) : undefined;

    check('Task 1').focus();
    await user.keyboard(' ');
    // The server has not replied yet.
    group('Completed tasks').getByRole('button', { name: 'Task 1' });
    button('Completed 1');
    expect(document.activeElement).toBe(check('Task 1'));

    await act(async () => release());
    await waitFor(() => expect(tasks[0].completed).toBe(true));
    await user.keyboard(' ');
    group('Active tasks').getByRole('button', { name: 'Task 1' });
    button('Active 2');
    await waitFor(() => expect(tasks[0].completed).toBe(false));
    expect(document.activeElement).toBe(check('Task 1'));
  });

  it('puts a task back when completing it fails (AC11)', async () => {
    tasks = [task('1')];
    const user = await open();
    intercept = failOn('PATCH');
    await user.click(check('Task 1'));
    await screen.findByText('Couldn’t update “Task 1”. Try again.');
    group('Active tasks').getByRole('button', { name: 'Task 1' });
    button('Active 1');
  });

  it('removes a ticked task from the Active filter', async () => {
    tasks = [task('1'), task('2')];
    window.history.replaceState(null, '', '/tasks?status=active');
    const user = await open();
    await user.click(check('Task 1'));
    expect(screen.queryByRole('button', { name: 'Task 1' })).toBeNull();
    button('Task 2');
  });

  it('keeps the filter in the URL (AC7)', async () => {
    tasks = [task('1'), task('2', { completed: true })];
    const user = await open();
    await user.click(button('Completed 1'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Task 1' })).toBeNull(),
    );
    await user.selectOptions(screen.getByLabelText('Sort tasks'), 'newest');
    expect(window.location.search).toBe('?status=completed&sort=newest');

    refresh();
    await screen.findByRole('button', { name: 'Task 2' });
    expect(button('Completed 1').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Task 1' })).toBeNull();
  });

  it('searches once typing stops, ignoring older replies (AC8)', async () => {
    tasks = [task('1'), task('2', { notes: 'Dentist' })];
    const user = await open();
    let releaseOld = () => {};
    intercept = (_method, url) =>
      url.searchParams.get('q') === 'task 1'
        ? new Promise((resolve) => {
            releaseOld = () => resolve(serve('GET', url, {}));
          })
        : undefined;
    const search = screen.getByRole('searchbox');
    await user.type(search, 'task 1');
    await waitFor(() => expect(requests.at(-1)).toContain('q=task+1'));
    expect(requests.filter((r) => r.includes('q='))).toHaveLength(1);

    await user.clear(search);
    await user.type(search, 'DENT');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Task 1' })).toBeNull(),
    );
    await act(async () => releaseOld());
    button('Task 2');
    expect(screen.queryByRole('button', { name: 'Task 1' })).toBeNull();
  });

  it('labels overdue tasks in words (AC9)', async () => {
    tasks = [
      task('1', { dueDate: dayFromToday(-1) }),
      task('2', { dueDate: dayFromToday(0) }),
      task('3', { dueDate: dayFromToday(-1), completed: true }),
    ];
    await open();
    expect(group('Active tasks').getByText(/^Overdue, /)).toBeTruthy();
    expect(group('Active tasks').getByText('Today')).toBeTruthy();
    expect(group('Completed tasks').queryByText(/Overdue/)).toBeNull();
  });

  it('shows 50 tasks at a time', async () => {
    tasks = Array.from({ length: 60 }, (_, i) => task(String(i + 1)));
    const user = await open();
    expect(screen.getAllByRole('checkbox')).toHaveLength(50);
    await user.click(button('Show more'));
    await waitFor(() =>
      expect(screen.getAllByRole('checkbox')).toHaveLength(60),
    );
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('shows titles and notes as plain text', async () => {
    tasks = [task('1', { title: '<b>Hi</b>', notes: '<img src=x>' })];
    await open('<b>Hi</b>');
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('delete', () => {
  it('deletes, then restores with Undo (AC6)', async () => {
    tasks = [task('1', { notes: 'Keep' }), task('2')];
    const before = tasks[0];
    const user = await open();
    await user.click(button('Task 1'));
    await user.click(button('Delete'));
    await screen.findByText('Deleted “Task 1”');
    expect(document.activeElement).toBe(button('Undo'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Task 1' })).toBeNull(),
    );

    await user.keyboard('{Enter}');
    await waitFor(() => expect(document.activeElement).toBe(button('Task 1')));
    expect(tasks).toContainEqual(before);
    expect(screen.queryByText('Deleted “Task 1”')).toBeNull();
  });

  it('offers Undo for 6 seconds', async () => {
    tasks = [task('1'), task('2')];
    await open();
    vi.useFakeTimers();
    fireEvent.click(button('Task 1'));
    await act(async () => fireEvent.click(button('Delete')));
    await act(async () => vi.advanceTimersByTime(5900));
    button('Undo');
    await act(async () => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(document.activeElement).toBe(button('Add task'));
  });

  it('keeps the form open when deleting fails', async () => {
    tasks = [task('1')];
    const user = await open();
    await user.click(button('Task 1'));
    intercept = failOn('DELETE');
    await user.click(button('Delete'));
    await form().findByText('Couldn’t delete this task. Try again.');
    button('Task 1');
  });
});

describe('due dates', () => {
  it.each([
    ['2026-12-24', false, 'Overdue, 24 Dec'],
    ['2026-12-24', true, '24 Dec'],
    ['2026-12-26', false, 'Today'],
    ['2027-01-02', false, '2 Jan'],
    ['2028-01-02', false, '2 Jan 2028'],
    [null, false, 'No date'],
  ])('describes %s (completed: %s) as %s', (date, completed, text) => {
    expect(describeDue(date, completed, '2026-12-26').text).toBe(text);
  });

  it('uses the local day, not the UTC day', () => {
    expect(localToday(new Date(2026, 11, 26, 0, 30))).toBe('2026-12-26');
    expect(localToday(new Date(2026, 11, 26, 23, 30))).toBe('2026-12-26');
  });
});

/** A refresh: a new page that knows only the URL. */
function refresh() {
  cleanup();
  render(<TaskPage />);
}
