/**
 * Daily Goal Board — data access, goal rules, streaks and history.
 *
 * Everything on the board is stored per local calendar date (YYYY-MM-DD) in
 * the same SQLite database as the rest of Obsession. Board preferences live in
 * the shared `settings` key/value table.
 */
import type { DatabaseSync } from 'node:sqlite';
import { getSetting, setSetting } from './db.js';
import {
  addDays,
  isValidDateStr,
  lastDayOfMonthStr,
  nowLocalIso,
  pad2,
  parseDateStr,
  todayStr,
} from './dates.js';

type RawRow = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Constants & types
// ---------------------------------------------------------------------------

export const BLOCK_CATEGORIES = ['focus', 'study', 'workout', 'personal', 'screen', 'other'] as const;
export type BlockCategory = (typeof BLOCK_CATEGORIES)[number];

export const SCREEN_CATEGORIES = ['study', 'social', 'entertainment'] as const;
export type ScreenCategory = (typeof SCREEN_CATEGORIES)[number];

export type ScreenSource = 'manual' | 'focus';

export interface BoardSettings {
  hydrationTarget: number;
  glassSizeMl: number;
  screenLimitMin: number;
  /** ISO weekdays (1 = Monday … 7 = Sunday) that are weekly rest days. */
  restDays: number[];
}

export const DEFAULT_BOARD_SETTINGS: BoardSettings = {
  hydrationTarget: 8,
  glassSizeMl: 250,
  screenLimitMin: 180,
  restDays: [],
};

export const BOARD_SETTING_LIMITS = {
  hydrationTarget: { min: 1, max: 30 },
  glassSizeMl: { min: 50, max: 2000 },
  screenLimitMin: { min: 15, max: 1440 },
} as const;

export interface TimeBlock {
  id: number;
  date: string;
  title: string;
  category: BlockCategory;
  startMin: number;
  endMin: number;
  actualStartMin: number | null;
  actualEndMin: number | null;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutItem {
  id: number;
  date: string;
  exercise: string;
  sets: number;
  reps: number | null;
  durationMin: number | null;
  timeOfDay: string;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScreenLog {
  id: number;
  date: string;
  category: ScreenCategory;
  minutes: number;
  source: ScreenSource;
  createdAt: string;
}

export interface PillarProgress {
  done: number;
  total: number;
  percent: number;
  met: boolean;
}

export interface WorkoutDaySummary {
  date: string;
  /** ISO weekday, 1 = Monday … 7 = Sunday. */
  weekday: number;
  isToday: boolean;
  explicitRest: boolean;
  weekdayRest: boolean;
  isRest: boolean;
  completedExercises: number;
  totalExercises: number;
  qualified: boolean;
}

export interface BoardDay {
  date: string;
  settings: BoardSettings;
  blocks: TimeBlock[];
  workout: {
    items: WorkoutItem[];
    explicitRest: boolean;
    weekdayRest: boolean;
    isRest: boolean;
    completedCount: number;
    totalCount: number;
    streak: number;
    week: WorkoutDaySummary[];
  };
  hydration: {
    date: string;
    glasses: number;
    target: number;
    glassSizeMl: number;
    totalMl: number;
    targetMl: number;
    percent: number;
    met: boolean;
  };
  screen: {
    date: string;
    logs: ScreenLog[];
    totalMinutes: number;
    limitMinutes: number;
    byCategory: Record<ScreenCategory, number>;
    percentOfLimit: number;
    overLimit: boolean;
    met: boolean;
  };
  progress: {
    schedule: PillarProgress;
    workout: PillarProgress;
    hydration: PillarProgress;
    screen: PillarProgress;
    overall: number;
  };
}

export interface BoardDaySummary {
  date: string;
  workoutsCompleted: number;
  workoutTotal: number;
  restDay: boolean;
  waterGlasses: number;
  screenMinutes: number;
  screenByCategory: Record<ScreenCategory, number>;
}

export interface BoardHistory {
  date: string;
  settings: BoardSettings;
  week: { from: string; to: string; days: BoardDaySummary[] };
  month: { from: string; to: string; days: BoardDaySummary[] };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function intSetting(db: DatabaseSync, key: string, fallback: number, min: number, max: number): number {
  const raw = getSetting(db, key);
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export function getBoardSettings(db: DatabaseSync): BoardSettings {
  let restDays: number[] = [];
  const rawRest = getSetting(db, 'board_rest_days');
  if (rawRest) {
    try {
      const parsed = JSON.parse(rawRest);
      if (Array.isArray(parsed)) {
        restDays = [...new Set(parsed.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= 7))].sort(
          (a, b) => a - b,
        );
      }
    } catch {
      restDays = [];
    }
  }
  return {
    hydrationTarget: intSetting(
      db,
      'board_hydration_target',
      DEFAULT_BOARD_SETTINGS.hydrationTarget,
      BOARD_SETTING_LIMITS.hydrationTarget.min,
      BOARD_SETTING_LIMITS.hydrationTarget.max,
    ),
    glassSizeMl: intSetting(
      db,
      'board_glass_size_ml',
      DEFAULT_BOARD_SETTINGS.glassSizeMl,
      BOARD_SETTING_LIMITS.glassSizeMl.min,
      BOARD_SETTING_LIMITS.glassSizeMl.max,
    ),
    screenLimitMin: intSetting(
      db,
      'board_screen_limit_min',
      DEFAULT_BOARD_SETTINGS.screenLimitMin,
      BOARD_SETTING_LIMITS.screenLimitMin.min,
      BOARD_SETTING_LIMITS.screenLimitMin.max,
    ),
    restDays,
  };
}

export function saveBoardSettings(db: DatabaseSync, patch: Partial<BoardSettings>): BoardSettings {
  if (patch.hydrationTarget !== undefined) setSetting(db, 'board_hydration_target', String(patch.hydrationTarget));
  if (patch.glassSizeMl !== undefined) setSetting(db, 'board_glass_size_ml', String(patch.glassSizeMl));
  if (patch.screenLimitMin !== undefined) setSetting(db, 'board_screen_limit_min', String(patch.screenLimitMin));
  if (patch.restDays !== undefined) setSetting(db, 'board_rest_days', JSON.stringify(patch.restDays));
  return getBoardSettings(db);
}

// ---------------------------------------------------------------------------
// Row mappers & queries
// ---------------------------------------------------------------------------

export function mapBlock(row: RawRow): TimeBlock {
  return {
    id: Number(row.id),
    date: String(row.date),
    title: String(row.title),
    category: String(row.category) as BlockCategory,
    startMin: Number(row.start_min),
    endMin: Number(row.end_min),
    actualStartMin: row.actual_start_min === null || row.actual_start_min === undefined ? null : Number(row.actual_start_min),
    actualEndMin: row.actual_end_min === null || row.actual_end_min === undefined ? null : Number(row.actual_end_min),
    completed: Number(row.completed) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapWorkoutItem(row: RawRow): WorkoutItem {
  return {
    id: Number(row.id),
    date: String(row.date),
    exercise: String(row.exercise),
    sets: Number(row.sets),
    reps: row.reps === null || row.reps === undefined ? null : Number(row.reps),
    durationMin: row.duration_min === null || row.duration_min === undefined ? null : Number(row.duration_min),
    timeOfDay: String(row.time_of_day),
    completed: Number(row.completed) === 1,
    completedAt: row.completed_at === null || row.completed_at === undefined ? null : String(row.completed_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapScreenLog(row: RawRow): ScreenLog {
  return {
    id: Number(row.id),
    date: String(row.date),
    category: String(row.category) as ScreenCategory,
    minutes: Number(row.minutes),
    source: String(row.source) as ScreenSource,
    createdAt: String(row.created_at),
  };
}

export function listBlocks(db: DatabaseSync, date: string): TimeBlock[] {
  const rows = db
    .prepare('SELECT * FROM time_blocks WHERE date = ? ORDER BY start_min ASC, id ASC')
    .all(date) as RawRow[];
  return rows.map(mapBlock);
}

export function getBlock(db: DatabaseSync, id: number): TimeBlock | null {
  const row = db.prepare('SELECT * FROM time_blocks WHERE id = ?').get(id) as RawRow | undefined;
  return row ? mapBlock(row) : null;
}

export function listWorkoutItems(db: DatabaseSync, date: string): WorkoutItem[] {
  const rows = db
    .prepare('SELECT * FROM workout_items WHERE date = ? ORDER BY time_of_day ASC, id ASC')
    .all(date) as RawRow[];
  return rows.map(mapWorkoutItem);
}

export function getWorkoutItem(db: DatabaseSync, id: number): WorkoutItem | null {
  const row = db.prepare('SELECT * FROM workout_items WHERE id = ?').get(id) as RawRow | undefined;
  return row ? mapWorkoutItem(row) : null;
}

export function isExplicitRestDay(db: DatabaseSync, date: string): boolean {
  const row = db.prepare('SELECT is_rest FROM workout_days WHERE date = ?').get(date) as { is_rest: number } | undefined;
  return row !== undefined && Number(row.is_rest) === 1;
}

export function setExplicitRestDay(db: DatabaseSync, date: string, isRest: boolean): void {
  if (isRest) {
    db.prepare(
      `INSERT INTO workout_days (date, is_rest, updated_at) VALUES (?, 1, ?)
       ON CONFLICT(date) DO UPDATE SET is_rest = 1, updated_at = excluded.updated_at`,
    ).run(date, nowLocalIso());
  } else {
    db.prepare('DELETE FROM workout_days WHERE date = ?').run(date);
  }
}

export function getHydrationGlasses(db: DatabaseSync, date: string): number {
  const row = db.prepare('SELECT glasses FROM hydration_days WHERE date = ?').get(date) as { glasses: number } | undefined;
  return row ? Number(row.glasses) : 0;
}

export function addHydrationGlass(db: DatabaseSync, date: string, delta: 1 | -1): number {
  const current = getHydrationGlasses(db, date);
  const next = Math.max(0, current + delta);
  db.prepare(
    `INSERT INTO hydration_days (date, glasses, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET glasses = excluded.glasses, updated_at = excluded.updated_at`,
  ).run(date, next, nowLocalIso());
  return next;
}

export function listScreenLogs(db: DatabaseSync, date: string): ScreenLog[] {
  const rows = db
    .prepare('SELECT * FROM screen_logs WHERE date = ? ORDER BY created_at DESC, id DESC')
    .all(date) as RawRow[];
  return rows.map(mapScreenLog);
}

export function getScreenLog(db: DatabaseSync, id: number): ScreenLog | null {
  const row = db.prepare('SELECT * FROM screen_logs WHERE id = ?').get(id) as RawRow | undefined;
  return row ? mapScreenLog(row) : null;
}

// ---------------------------------------------------------------------------
// Workout streak & week strip
// ---------------------------------------------------------------------------

export function isoWeekday(date: string): number {
  const day = parseDateStr(date).getDay();
  return day === 0 ? 7 : day;
}

function mondayOfWeek(date: string): string {
  return addDays(date, -(isoWeekday(date) - 1));
}

/**
 * Consecutive qualifying days ending on `date` (going backwards).
 * A day qualifies when it is an explicit rest day, a weekly rest weekday, or
 * has at least one completed exercise. Today gets grace: if nothing is logged
 * yet the streak still counts back from yesterday.
 */
export function workoutStreak(db: DatabaseSync, date: string, settings: BoardSettings): number {
  const completedRows = db
    .prepare('SELECT DISTINCT date FROM workout_items WHERE completed = 1 AND date <= ?')
    .all(date) as { date: string }[];
  const completedDates = new Set(completedRows.map((r) => r.date));
  const restRows = db
    .prepare('SELECT date FROM workout_days WHERE is_rest = 1 AND date <= ?')
    .all(date) as { date: string }[];
  const explicitRest = new Set(restRows.map((r) => r.date));
  const restWeekdays = new Set(settings.restDays);

  const qualifies = (d: string): boolean =>
    explicitRest.has(d) || restWeekdays.has(isoWeekday(d)) || completedDates.has(d);

  let cursor = date;
  // Grace only for the real current day, not for arbitrary dates in the past.
  if (date === todayStr() && !qualifies(cursor)) cursor = addDays(cursor, -1);

  let streak = 0;
  for (let guard = 0; guard < 3700; guard += 1) {
    if (!qualifies(cursor)) break;
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function workoutWeek(db: DatabaseSync, date: string, settings: BoardSettings, today: string = todayStr()): WorkoutDaySummary[] {
  const from = mondayOfWeek(date);
  const to = addDays(from, 6);
  const totalsRows = db
    .prepare(
      `SELECT date, COUNT(*) AS total, SUM(completed) AS done
       FROM workout_items WHERE date BETWEEN ? AND ? GROUP BY date`,
    )
    .all(from, to) as { date: string; total: number; done: number }[];
  const restRows = db
    .prepare('SELECT date FROM workout_days WHERE is_rest = 1 AND date BETWEEN ? AND ?')
    .all(from, to) as { date: string }[];
  const totals = new Map(totalsRows.map((r) => [r.date, { total: Number(r.total), done: Number(r.done ?? 0) }]));
  const explicitRest = new Set(restRows.map((r) => r.date));
  const restWeekdays = new Set(settings.restDays);

  const days: WorkoutDaySummary[] = [];
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(from, i);
    const t = totals.get(d) ?? { total: 0, done: 0 };
    const weekday = isoWeekday(d);
    const isExplicit = explicitRest.has(d);
    const isWeekdayRest = restWeekdays.has(weekday);
    const isRest = isExplicit || isWeekdayRest;
    days.push({
      date: d,
      weekday,
      isToday: d === today,
      explicitRest: isExplicit,
      weekdayRest: isWeekdayRest,
      isRest,
      completedExercises: t.done,
      totalExercises: t.total,
      qualified: isRest || t.done > 0,
    });
  }
  return days;
}

// ---------------------------------------------------------------------------
// Aggregated day board
// ---------------------------------------------------------------------------

function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 100);
}

export function getBoardDay(db: DatabaseSync, date: string): BoardDay {
  const settings = getBoardSettings(db);
  const blocks = listBlocks(db, date);
  const today = todayStr();

  const items = listWorkoutItems(db, date);
  const completedCount = items.filter((i) => i.completed).length;
  const totalCount = items.length;
  const weekdayRest = settings.restDays.includes(isoWeekday(date));
  const explicitRest = isExplicitRestDay(db, date);
  const isRest = explicitRest || weekdayRest;
  const streak = workoutStreak(db, date, settings);
  const week = workoutWeek(db, date, settings, today);

  const glasses = getHydrationGlasses(db, date);
  const target = settings.hydrationTarget;
  const hydrationPercent = Math.min(100, percent(glasses, target));
  const hydrationMet = glasses >= target;

  const logs = listScreenLogs(db, date);
  const byCategory: Record<ScreenCategory, number> = { study: 0, social: 0, entertainment: 0 };
  for (const log of logs) byCategory[log.category] += log.minutes;
  const totalMinutes = byCategory.study + byCategory.social + byCategory.entertainment;
  const limitMinutes = settings.screenLimitMin;
  const overLimit = totalMinutes > limitMinutes;
  const screenMet = totalMinutes > 0 && totalMinutes <= limitMinutes;
  const percentOfLimit = limitMinutes > 0 ? percent(totalMinutes, limitMinutes) : 0;

  const scheduleDone = blocks.filter((b) => b.completed).length;
  const scheduleTotal = blocks.length;
  const schedule: PillarProgress = {
    done: scheduleDone,
    total: scheduleTotal,
    percent: percent(scheduleDone, scheduleTotal),
    met: scheduleTotal > 0 && scheduleDone === scheduleTotal,
  };
  const workout: PillarProgress = {
    done: completedCount,
    total: totalCount,
    percent: isRest ? 100 : percent(completedCount, totalCount),
    met: isRest || (totalCount > 0 && completedCount === totalCount),
  };
  const hydration: PillarProgress = {
    done: glasses,
    total: target,
    percent: hydrationPercent,
    met: hydrationMet,
  };
  // Screen time is a "stay under" goal: no logs means not yet met, within the
  // limit earns full credit, and going over earns none.
  const screen: PillarProgress = {
    done: totalMinutes,
    total: limitMinutes,
    percent: screenMet ? 100 : 0,
    met: screenMet,
  };
  const overall = Math.round((schedule.percent + workout.percent + hydration.percent + screen.percent) / 4);

  return {
    date,
    settings,
    blocks,
    workout: {
      items,
      explicitRest,
      weekdayRest,
      isRest,
      completedCount,
      totalCount,
      streak,
      week,
    },
    hydration: {
      date,
      glasses,
      target,
      glassSizeMl: settings.glassSizeMl,
      totalMl: glasses * settings.glassSizeMl,
      targetMl: target * settings.glassSizeMl,
      percent: hydrationPercent,
      met: hydrationMet,
    },
    screen: {
      date,
      logs,
      totalMinutes,
      limitMinutes,
      byCategory,
      percentOfLimit,
      overLimit,
      met: screenMet,
    },
    progress: { schedule, workout, hydration, screen, overall },
  };
}

// ---------------------------------------------------------------------------
// History (weekly & monthly)
// ---------------------------------------------------------------------------

function summarizeRange(db: DatabaseSync, settings: BoardSettings, from: string, to: string): BoardDaySummary[] {
  const workoutRows = db
    .prepare(
      `SELECT date, COUNT(*) AS total, SUM(completed) AS done
       FROM workout_items WHERE date BETWEEN ? AND ? GROUP BY date`,
    )
    .all(from, to) as { date: string; total: number; done: number }[];
  const restRows = db
    .prepare('SELECT date FROM workout_days WHERE is_rest = 1 AND date BETWEEN ? AND ?')
    .all(from, to) as { date: string }[];
  const waterRows = db
    .prepare('SELECT date, glasses FROM hydration_days WHERE date BETWEEN ? AND ?')
    .all(from, to) as { date: string; glasses: number }[];
  const screenRows = db
    .prepare(
      `SELECT date, category, SUM(minutes) AS minutes
       FROM screen_logs WHERE date BETWEEN ? AND ? GROUP BY date, category`,
    )
    .all(from, to) as { date: string; category: string; minutes: number }[];

  const workouts = new Map(workoutRows.map((r) => [r.date, { total: Number(r.total), done: Number(r.done ?? 0) }]));
  const explicitRest = new Set(restRows.map((r) => r.date));
  const water = new Map(waterRows.map((r) => [r.date, Number(r.glasses)]));
  const restWeekdays = new Set(settings.restDays);

  const screen = new Map<string, Record<ScreenCategory, number>>();
  for (const r of screenRows) {
    const bucket = screen.get(r.date) ?? { study: 0, social: 0, entertainment: 0 };
    if (r.category === 'study' || r.category === 'social' || r.category === 'entertainment') {
      bucket[r.category] += Number(r.minutes);
    }
    screen.set(r.date, bucket);
  }

  const days: BoardDaySummary[] = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard < 400) {
    const w = workouts.get(cursor) ?? { total: 0, done: 0 };
    const s = screen.get(cursor) ?? { study: 0, social: 0, entertainment: 0 };
    days.push({
      date: cursor,
      workoutsCompleted: w.done,
      workoutTotal: w.total,
      restDay: explicitRest.has(cursor) || restWeekdays.has(isoWeekday(cursor)),
      waterGlasses: water.get(cursor) ?? 0,
      screenMinutes: s.study + s.social + s.entertainment,
      screenByCategory: s,
    });
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return days;
}

export function getBoardHistory(db: DatabaseSync, date: string): BoardHistory {
  const settings = getBoardSettings(db);
  const weekFrom = mondayOfWeek(date);
  const weekTo = addDays(weekFrom, 6);
  const [year, month] = date.split('-').map(Number);
  const monthFrom = `${year}-${pad2(month)}-01`;
  const monthTo = lastDayOfMonthStr(year, month);
  return {
    date,
    settings,
    week: { from: weekFrom, to: weekTo, days: summarizeRange(db, settings, weekFrom, weekTo) },
    month: { from: monthFrom, to: monthTo, days: summarizeRange(db, settings, monthFrom, monthTo) },
  };
}

export { isValidDateStr };
