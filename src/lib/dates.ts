/** Local-time date helpers. All calendar dates are local `YYYY-MM-DD` strings. */

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(): string {
  return toDateStr(new Date());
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

export function addDaysStr(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function lastDayOfMonth(year: number, month: number): string {
  return `${year}-${pad2(month)}-${pad2(daysInMonth(year, month))}`;
}

/** Converts a local timestamp like `2026-12-31T14:05:00` into a Date without timezone drift. */
export function parseLocalDateTime(ts: string): Date {
  const [datePart, timePart = '00:00:00'] = ts.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm, ss] = timePart.split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, ss || 0);
}

export function monthName(month: number, style: 'short' | 'long' = 'long'): string {
  return new Date(2024, month - 1, 1).toLocaleString('en-US', { month: style });
}

export function formatLongDate(dateStr: string): string {
  return parseDateStr(dateStr).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function formatMediumDate(dateStr: string): string {
  return parseDateStr(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatShortDate(dateStr: string): string {
  return parseDateStr(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Friendly "when" for a local timestamp, e.g. "Dec 31, 10:42 PM". */
export function formatTimestamp(ts: string): string {
  return parseLocalDateTime(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export interface CalendarCell {
  date: string;
  day: number;
  inMonth: boolean;
}

/** Month grid, weeks starting on Monday. Returns 5 or 6 weeks of 7 cells. */
export function monthCalendar(year: number, month: number): CalendarCell[][] {
  const first = new Date(year, month - 1, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  const total = daysInMonth(year, month);
  const cellCount = offset + total > 35 ? 42 : 35;
  const cells: CalendarCell[] = [];
  for (let i = 0; i < cellCount; i += 1) {
    const d = new Date(year, month - 1, 1 - offset + i);
    cells.push({ date: toDateStr(d), day: d.getDate(), inMonth: d.getMonth() === month - 1 });
  }
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export type DueTone = 'overdue' | 'today' | 'soon' | 'later' | 'none';

export function dueInfo(dueDate: string | null, today: string): { label: string; tone: DueTone } {
  if (!dueDate) return { label: 'No due date', tone: 'none' };
  if (dueDate < today) {
    const days = Math.round((parseDateStr(today).getTime() - parseDateStr(dueDate).getTime()) / 86400000);
    return { label: days <= 1 ? 'Overdue by 1 day' : `Overdue by ${days} days`, tone: 'overdue' };
  }
  if (dueDate === today) return { label: 'Due today', tone: 'today' };
  if (dueDate === addDaysStr(today, 1)) return { label: 'Due tomorrow', tone: 'soon' };
  return { label: `Due ${formatMediumDate(dueDate)}`, tone: dueDate <= addDaysStr(today, 7) ? 'soon' : 'later' };
}

export function greetingForNow(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function weekdayLabelsMondayFirst(): string[] {
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
}
