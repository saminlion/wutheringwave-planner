const DAY = 86400000;
// Shared checklist reset at 05:00 KST (20:00 UTC the previous day).
export function taskReset(task, now) {
  const offset = 4 * 3600000;
  const today = Math.floor((now + offset) / DAY) * DAY - offset;
  if (task.type === 'daily') return today + DAY;
  if (task.type === 'weekly') {
    const weekday = new Date(today + offset).getUTCDay();
    return today + (weekday === 0 ? 1 : 8 - weekday) * DAY;
  }
  const anchor = Date.parse(task.nextReset + 'T05:00:00+09:00');
  if (now < anchor) return anchor;
  if (!task.interval) return null;
  const period = task.interval * DAY;
  return anchor + (Math.floor((now - anchor) / period) + 1) * period;
}
