const DAY = 24 * 60 * 60 * 1000;

/** Today in the user's own time zone, as YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function formatHeading(today: string): string {
  const date = new Date(`${today}T00:00:00`);
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'long' });
  const day = date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
  });
  return `${weekday}, ${day}`;
}

export function describeDue(
  dueDate: string | null,
  completed: boolean,
  today: string,
): { text: string; tone: 'overdue' | 'today' | 'plain' } {
  if (!dueDate) return { text: 'No date', tone: 'plain' };
  if (dueDate === today) return { text: 'Today', tone: 'today' };

  // Due dates have no time, so format them in UTC to keep the day fixed.
  const due = new Date(`${dueDate}T00:00:00Z`);
  const distance = Math.abs(due.getTime() - Date.parse(`${today}T00:00:00Z`));
  const text = due.toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    // The year only matters when the date is far away.
    year: distance > 180 * DAY ? 'numeric' : undefined,
  });
  return !completed && dueDate < today
    ? { text: `Overdue, ${text}`, tone: 'overdue' }
    : { text, tone: 'plain' };
}
