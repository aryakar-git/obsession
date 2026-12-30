/** Local-time date helpers. All dates in the app are local `YYYY-MM-DD` strings. */

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(d: Date = new Date()): string {
  return toDateStr(d);
}

/** Formats a Date as a local ISO-like timestamp without timezone: YYYY-MM-DDTHH:mm:ss */
export function formatLocalDateTime(d: Date): string {
  return `${toDateStr(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function nowLocalIso(): string {
  return formatLocalDateTime(new Date());
}

export function datePart(ts: string | null | undefined): string {
  return (ts ?? '').slice(0, 10);
}

export function isValidDateStr(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function parseDateStr(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function lastDayOfMonthStr(year: number, month: number): string {
  return `${year}-${pad2(month)}-${pad2(daysInMonth(year, month))}`;
}

/** Adds calendar months, clamping the day to the target month's length (Jan 31 + 1 -> Feb 28/29). */
export function addMonths(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const ty = target.getFullYear();
  const tm = target.getMonth() + 1;
  const day = Math.min(d, daysInMonth(ty, tm));
  return `${ty}-${pad2(tm)}-${pad2(day)}`;
}

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';

export function addRepeatOnce(dateStr: string, repeat: Repeat): string {
  if (repeat === 'daily') return addDays(dateStr, 1);
  if (repeat === 'weekly') return addDays(dateStr, 7);
  if (repeat === 'monthly') return addMonths(dateStr, 1);
  return dateStr;
}

/**
 * Computes the due date of the next occurrence of a recurring task.
 * Starts from the task's due date (or today), steps by the repeat interval,
 * and keeps stepping until the date is strictly after today.
 */
export function nextRepeatDueDate(dueDate: string | null, repeat: Repeat, today: string): string | null {
  if (repeat === 'none') return null;
  let next = dueDate ?? today;
  let guard = 0;
  do {
    next = addRepeatOnce(next, repeat);
    guard += 1;
  } while (next <= today && guard < 5000);
  return next;
}

export function monthLabel(month: number, style: 'short' | 'long' = 'short'): string {
  const d = new Date(2024, month - 1, 1);
  return d.toLocaleString('en-US', { month: style });
}
