import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {
  addDays,
  datePart,
  formatLocalDateTime,
  lastDayOfMonthStr,
  pad2,
  toDateStr,
  todayStr,
} from './dates.js';

export const CATEGORIES = ['Career', 'Health', 'Finance', 'Learning', 'Relationships', 'Creativity', 'Personal'] as const;
export type Category = (typeof CATEGORIES)[number];

export const GOAL_IMAGE_PRESETS = [
  'flame',
  'crown',
  'mountain',
  'compass',
  'lotus',
  'phoenix',
  'rose',
  'star',
  'key',
  'chalice',
  'castle',
  'eclipse',
] as const;
export type GoalImagePreset = (typeof GOAL_IMAGE_PRESETS)[number];

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const REPEATS = ['none', 'daily', 'weekly', 'monthly'] as const;
export type RepeatOption = (typeof REPEATS)[number];

export type GoalType = 'annual' | 'monthly';
export type NoteSource = 'ai' | 'template' | 'manual';

export interface Goal {
  id: number;
  title: string;
  description: string;
  category: Category;
  type: GoalType;
  parentId: number | null;
  year: number;
  month: number | null;
  targetDate: string | null;
  image: string;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: number;
  title: string;
  goalId: number | null;
  priority: Priority;
  dueDate: string | null;
  repeat: RepeatOption;
  completed: boolean;
  completedAt: string | null;
  spawnedFrom: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyNote {
  date: string;
  content: string;
  source: NoteSource;
  model: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  displayName: string;
  activeYear: number;
}

export const DEFAULT_DISPLAY_NAME = 'Visionary';

export function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    try {
      db.exec('PRAGMA journal_mode = WAL;');
    } catch {
      // WAL is optional (e.g. some network filesystems).
    }
  }
  initSchema(db);
  const initialized = getSetting(db, 'initialized');
  if (!initialized) {
    const hasData = countRows(db, 'goals') > 0 || countRows(db, 'tasks') > 0;
    if (!hasData) seedSampleData(db);
    setSetting(db, 'initialized', '1');
  }
  return db;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Personal',
      type TEXT NOT NULL CHECK (type IN ('annual', 'monthly')),
      parent_id INTEGER REFERENCES goals(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      month INTEGER CHECK (month IS NULL OR (month BETWEEN 1 AND 12)),
      target_date TEXT,
      image TEXT NOT NULL DEFAULT 'flame',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK (
        (type = 'annual' AND parent_id IS NULL AND month IS NULL)
        OR
        (type = 'monthly' AND parent_id IS NOT NULL AND month IS NOT NULL)
      )
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL,
      priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
      due_date TEXT,
      repeat TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none', 'daily', 'weekly', 'monthly')),
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
      completed_at TEXT,
      spawned_from INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_notes (
      date TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('ai', 'template', 'manual')),
      model TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS time_blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other' CHECK (category IN ('focus', 'study', 'workout', 'personal', 'screen', 'other')),
      start_min INTEGER NOT NULL CHECK (start_min >= 0 AND start_min < 1440),
      end_min INTEGER NOT NULL CHECK (end_min > start_min AND end_min <= 1440),
      actual_start_min INTEGER CHECK (actual_start_min IS NULL OR (actual_start_min >= 0 AND actual_start_min < 1440)),
      actual_end_min INTEGER CHECK (actual_end_min IS NULL OR (actual_end_min > 0 AND actual_end_min <= 1440)),
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workout_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      exercise TEXT NOT NULL,
      sets INTEGER NOT NULL DEFAULT 1 CHECK (sets BETWEEN 1 AND 50),
      reps INTEGER CHECK (reps IS NULL OR (reps BETWEEN 1 AND 1000)),
      duration_min INTEGER CHECK (duration_min IS NULL OR (duration_min BETWEEN 1 AND 600)),
      time_of_day TEXT NOT NULL DEFAULT '18:00',
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((reps IS NOT NULL AND duration_min IS NULL) OR (reps IS NULL AND duration_min IS NOT NULL))
    );

    CREATE TABLE IF NOT EXISTS workout_days (
      date TEXT PRIMARY KEY,
      is_rest INTEGER NOT NULL DEFAULT 0 CHECK (is_rest IN (0, 1)),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hydration_days (
      date TEXT PRIMARY KEY,
      glasses INTEGER NOT NULL DEFAULT 0 CHECK (glasses >= 0),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS screen_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('study', 'social', 'entertainment')),
      minutes INTEGER NOT NULL CHECK (minutes > 0),
      source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'focus')),
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_goals_type_year ON goals(type, year, month);
    CREATE INDEX IF NOT EXISTS idx_goals_parent ON goals(parent_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_goal ON tasks(goal_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);
    CREATE INDEX IF NOT EXISTS idx_tasks_completed ON tasks(completed, completed_at);
    CREATE INDEX IF NOT EXISTS idx_time_blocks_date ON time_blocks(date);
    CREATE INDEX IF NOT EXISTS idx_workout_items_date ON workout_items(date);
    CREATE INDEX IF NOT EXISTS idx_screen_logs_date ON screen_logs(date);
  `);
}

// ---------------------------------------------------------------------------
// Low-level query helpers
// ---------------------------------------------------------------------------

export function countRows(db: DatabaseSync, table: 'goals' | 'tasks' | 'daily_notes'): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
  return Number(row.n);
}

export function getSetting(db: DatabaseSync, key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

export function getSettings(db: DatabaseSync): Settings {
  const yearRaw = getSetting(db, 'active_year');
  const parsed = yearRaw ? Number(yearRaw) : NaN;
  return {
    displayName: getSetting(db, 'display_name') || DEFAULT_DISPLAY_NAME,
    activeYear: Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : new Date().getFullYear(),
  };
}

export function saveSettings(db: DatabaseSync, patch: Partial<Settings>): Settings {
  if (patch.displayName !== undefined) setSetting(db, 'display_name', patch.displayName);
  if (patch.activeYear !== undefined) setSetting(db, 'active_year', String(patch.activeYear));
  return getSettings(db);
}

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

type RawRow = Record<string, unknown>;

export function mapGoal(row: RawRow): Goal {
  return {
    id: Number(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    category: String(row.category) as Category,
    type: String(row.type) as GoalType,
    parentId: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
    year: Number(row.year),
    month: row.month === null || row.month === undefined ? null : Number(row.month),
    targetDate: row.target_date === null || row.target_date === undefined ? null : String(row.target_date),
    image: String(row.image ?? 'flame'),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapTask(row: RawRow): Task {
  return {
    id: Number(row.id),
    title: String(row.title),
    goalId: row.goal_id === null || row.goal_id === undefined ? null : Number(row.goal_id),
    priority: String(row.priority) as Priority,
    dueDate: row.due_date === null || row.due_date === undefined ? null : String(row.due_date),
    repeat: String(row.repeat) as RepeatOption,
    completed: Number(row.completed) === 1,
    completedAt: row.completed_at === null || row.completed_at === undefined ? null : String(row.completed_at),
    spawnedFrom: row.spawned_from === null || row.spawned_from === undefined ? null : Number(row.spawned_from),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapNote(row: RawRow): DailyNote {
  return {
    date: String(row.date),
    content: String(row.content),
    source: String(row.source) as NoteSource,
    model: row.model === null || row.model === undefined ? null : String(row.model),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listGoals(db: DatabaseSync): Goal[] {
  const rows = db.prepare('SELECT * FROM goals ORDER BY year DESC, type ASC, month ASC NULLS FIRST, id ASC').all() as RawRow[];
  return rows.map(mapGoal);
}

export function getGoal(db: DatabaseSync, id: number): Goal | null {
  const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(id) as RawRow | undefined;
  return row ? mapGoal(row) : null;
}

export function listTasks(db: DatabaseSync): Task[] {
  const rows = db.prepare('SELECT * FROM tasks ORDER BY id ASC').all() as RawRow[];
  return rows.map(mapTask);
}

export function getTask(db: DatabaseSync, id: number): Task | null {
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as RawRow | undefined;
  return row ? mapTask(row) : null;
}

// ---------------------------------------------------------------------------
// Destructive helpers (settings page)
// ---------------------------------------------------------------------------

export function resetAllData(db: DatabaseSync): void {
  db.exec('BEGIN');
  try {
    db.exec(
      `DELETE FROM daily_notes;
       DELETE FROM tasks;
       DELETE FROM goals;
       DELETE FROM time_blocks;
       DELETE FROM workout_items;
       DELETE FROM workout_days;
       DELETE FROM hydration_days;
       DELETE FROM screen_logs;`,
    );
    try {
      db.exec("DELETE FROM sqlite_sequence WHERE name IN ('goals', 'tasks', 'time_blocks', 'workout_items', 'screen_logs');");
    } catch {
      // sqlite_sequence may not exist in unusual setups.
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Sample data — friendly demo goals you can delete at any time
// ---------------------------------------------------------------------------

interface SeedMilestone {
  month: number;
  title: string;
  description: string;
}

interface SeedGoal {
  title: string;
  description: string;
  category: Category;
  image: GoalImagePreset;
  targetDate: string;
  milestones: [SeedMilestone, SeedMilestone];
  pending: { title: string; priority: Priority; dueOffset: number; repeat: RepeatOption; link: 'annual' | 'milestone' }[];
  completedTitles: string[];
}

function insertGoalRow(
  db: DatabaseSync,
  g: {
    title: string;
    description: string;
    category: Category;
    type: GoalType;
    parentId: number | null;
    year: number;
    month: number | null;
    targetDate: string | null;
    image: string;
  },
  ts: string,
): number {
  const res = db
    .prepare(
      `INSERT INTO goals (title, description, category, type, parent_id, year, month, target_date, image, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(g.title, g.description, g.category, g.type, g.parentId, g.year, g.month, g.targetDate, g.image, ts, ts);
  return Number(res.lastInsertRowid);
}

export function insertTaskRow(
  db: DatabaseSync,
  t: {
    title: string;
    goalId: number | null;
    priority: Priority;
    dueDate: string | null;
    repeat: RepeatOption;
    completed?: boolean;
    completedAt?: string | null;
    spawnedFrom?: number | null;
    createdAt: string;
    updatedAt?: string;
  },
): number {
  const res = db
    .prepare(
      `INSERT INTO tasks (title, goal_id, priority, due_date, repeat, completed, completed_at, spawned_from, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      t.title,
      t.goalId,
      t.priority,
      t.dueDate,
      t.repeat,
      t.completed ? 1 : 0,
      t.completedAt ?? null,
      t.spawnedFrom ?? null,
      t.createdAt,
      t.updatedAt ?? t.createdAt,
    );
  return Number(res.lastInsertRowid);
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function seedSampleData(db: DatabaseSync): void {
  const now = new Date();
  const Y = now.getFullYear();
  const M = now.getMonth() + 1;
  const today = toDateStr(now);
  const ts = formatLocalDateTime(now);

  const prev1 = shiftMonth(Y, M, -1);
  const prev2 = shiftMonth(Y, M, -2);

  const seedGoals: SeedGoal[] = [
    {
      title: 'Run a half marathon under 2:10',
      description: 'Build endurance steadily, protect recovery, and cross the finish line stronger than I started.',
      category: 'Health',
      image: 'flame',
      targetDate: `${Y}-11-30`,
      milestones: [
        { month: prev1.month, title: 'Build an aerobic base', description: 'Easy miles, consistent sleep and a weekly long run.' },
        { month: M, title: 'Peak week and race rehearsal', description: 'Practice race pace and dial in fuel and recovery.' },
      ],
      pending: [
        { title: 'Long run: 12 km at easy pace', priority: 'high', dueOffset: 0, repeat: 'weekly', link: 'milestone' },
        { title: 'Buy new running shoes', priority: 'medium', dueOffset: 3, repeat: 'none', link: 'annual' },
        { title: 'Book a sports massage', priority: 'low', dueOffset: -2, repeat: 'none', link: 'annual' },
      ],
      completedTitles: ['Morning 5k run', 'Stretch and mobility session', 'Tempo intervals', 'Core strength session'],
    },
    {
      title: 'Launch the Aurora Studio website',
      description: 'Ship a portfolio that tells the story clearly and wins three dream clients.',
      category: 'Career',
      image: 'crown',
      targetDate: `${Y}-12-31`,
      milestones: [
        { month: prev2.month, title: 'Finalize brand and copy', description: 'Lock the visual identity, story and service pages.' },
        { month: M, title: 'Launch and announce', description: 'Publish the site, share it everywhere and collect leads.' },
      ],
      pending: [
        { title: 'Write the homepage headline', priority: 'high', dueOffset: 0, repeat: 'none', link: 'milestone' },
        { title: 'Record a 60-second studio intro', priority: 'medium', dueOffset: 2, repeat: 'none', link: 'annual' },
        { title: 'Ask two past clients for testimonials', priority: 'high', dueOffset: -1, repeat: 'none', link: 'milestone' },
      ],
      completedTitles: ['Draft case study layout', 'Polish navigation menu', 'Collect portfolio photography', 'Proofread services page'],
    },
    {
      title: 'Build a six-month emergency fund',
      description: 'Automate saving, trim the leaks and make my future self feel secure.',
      category: 'Finance',
      image: 'key',
      targetDate: `${Y}-12-31`,
      milestones: [
        { month: prev1.month, title: 'Automate weekly transfers', description: 'Set up a recurring transfer the day after each payday.' },
        { month: M, title: 'Reach this quarter’s savings target', description: 'Review spending and move any surplus to savings.' },
      ],
      pending: [
        { title: 'Move this week’s savings transfer', priority: 'high', dueOffset: 0, repeat: 'weekly', link: 'milestone' },
        { title: 'Review subscriptions and cancel one', priority: 'medium', dueOffset: 1, repeat: 'none', link: 'annual' },
        { title: 'Check annual insurance renewal', priority: 'low', dueOffset: 5, repeat: 'none', link: 'annual' },
      ],
      completedTitles: ['Cooked dinner at home', 'Tracked weekly spending', 'Skipped an impulse purchase', 'Reviewed budget categories'],
    },
    {
      title: 'Read 24 books this year',
      description: 'Trade scrolling for pages and finish what I start.',
      category: 'Learning',
      image: 'compass',
      targetDate: `${Y}-12-31`,
      milestones: [
        { month: prev2.month, title: 'Finish two books from the shelf', description: 'Pick two titles that have waited long enough.' },
        { month: M, title: 'Write reading notes for each finish', description: 'Capture three lessons from every book.' },
      ],
      pending: [
        { title: 'Read 20 pages of the current book', priority: 'high', dueOffset: 0, repeat: 'daily', link: 'milestone' },
        { title: 'Summarize the last book in my journal', priority: 'medium', dueOffset: -1, repeat: 'none', link: 'annual' },
        { title: 'Choose the next book club pick', priority: 'low', dueOffset: 4, repeat: 'none', link: 'annual' },
      ],
      completedTitles: ['Read a chapter before bed', 'Visited the library', 'Listened to a book summary', 'Shared a favorite quote'],
    },
    {
      title: 'Create one original artwork each month',
      description: 'Keep the creative muscle warm through small, finished pieces.',
      category: 'Creativity',
      image: 'rose',
      targetDate: `${Y}-12-31`,
      milestones: [
        { month: prev1.month, title: 'Sketch this month’s piece', description: 'Explore thumbnail ideas and choose a direction.' },
        { month: M, title: 'Finish and frame the piece', description: 'Complete the work, photograph it and hang it.' },
      ],
      pending: [
        { title: 'Paint the background layer', priority: 'high', dueOffset: -1, repeat: 'none', link: 'milestone' },
        { title: '15-minute sketch warm-up', priority: 'medium', dueOffset: 0, repeat: 'daily', link: 'annual' },
        { title: 'Order canvas and gold paint', priority: 'low', dueOffset: 2, repeat: 'none', link: 'annual' },
      ],
      completedTitles: ['Filled a sketchbook page', 'Studied a master’s color palette', 'Photographed finished piece', 'Mixed a new palette'],
    },
  ];

  db.exec('BEGIN');
  try {
    const annualIds: number[] = [];
    const currentMilestoneIds: number[] = [];
    const prevMilestoneIds: number[] = [];

    for (const sg of seedGoals) {
      const annualId = insertGoalRow(
        db,
        {
          title: sg.title,
          description: sg.description,
          category: sg.category,
          type: 'annual',
          parentId: null,
          year: Y,
          month: null,
          targetDate: sg.targetDate,
          image: sg.image,
        },
        ts,
      );
      annualIds.push(annualId);

      const prevTarget = lastDayOfMonthStr(prev1.year, prev1.month);
      const currTarget = lastDayOfMonthStr(Y, M);
      const prevId = insertGoalRow(
        db,
        {
          title: sg.milestones[0].title,
          description: sg.milestones[0].description,
          category: sg.category,
          type: 'monthly',
          parentId: annualId,
          year: Y,
          month: prev1.month,
          targetDate: prevTarget,
          image: sg.image,
        },
        ts,
      );
      const currId = insertGoalRow(
        db,
        {
          title: sg.milestones[1].title,
          description: sg.milestones[1].description,
          category: sg.category,
          type: 'monthly',
          parentId: annualId,
          year: Y,
          month: M,
          targetDate: currTarget,
          image: sg.image,
        },
        ts,
      );
      prevMilestoneIds.push(prevId);
      currentMilestoneIds.push(currId);
    }

    const todayDay = now.getDate();

    // Pending tasks
    seedGoals.forEach((sg, gi) => {
      for (const p of sg.pending) {
        const due = addDays(today, p.dueOffset);
        insertTaskRow(db, {
          title: p.title,
          goalId: p.link === 'milestone' ? currentMilestoneIds[gi] : annualIds[gi],
          priority: p.priority,
          dueDate: due,
          repeat: p.repeat,
          completed: false,
          createdAt: `${addDays(today, -6)}T08:00:00`,
        });
      }
    });

    // Completed history for previous months of this year (drives the bar chart and heatmap)
    for (let month = 1; month < M; month += 1) {
      const count = 1 + (month % 3); // 1..3 completions per month
      for (let j = 0; j < count; j += 1) {
        const day = Math.min(28, 4 + j * 8 + (month % 5));
        const dateStr = `${Y}-${pad2(month)}-${pad2(day)}`;
        const gi = (month + j) % seedGoals.length;
        const title = seedGoals[gi].completedTitles[(month + j) % seedGoals[gi].completedTitles.length];
        const priority: Priority = j === 0 ? 'high' : j === 1 ? 'medium' : 'low';
        const hour = 9 + ((month + j) % 8);
        insertTaskRow(db, {
          title,
          goalId: gi % 2 === 0 ? annualIds[gi] : prevMilestoneIds[gi],
          priority,
          dueDate: dateStr,
          repeat: 'none',
          completed: true,
          completedAt: `${dateStr}T${pad2(hour)}:${pad2(((month * 7 + j * 13) % 60))}:00`,
          createdAt: `${dateStr}T07:30:00`,
          updatedAt: `${dateStr}T${pad2(hour)}:${pad2(((month * 7 + j * 13) % 60))}:00`,
        });
      }
    }

    // Completed history for the current month, ending with a live streak up to today.
    let completionCounter = 0;
    const currentMonthLimit = Math.min(todayDay - 1, 20);
    for (let offset = Math.min(currentMonthLimit, 20); offset >= 0; offset -= 1) {
      const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      if (dayDate.getFullYear() !== Y || dayDate.getMonth() + 1 !== M) continue;
      let count: number;
      if (offset <= 4) count = offset === 0 ? 2 : 1 + (offset % 2);
      else if (offset % 2 === 0) count = 1 + (offset % 3 === 0 ? 1 : 0);
      else continue;
      const dateStr = toDateStr(dayDate);
      for (let k = 0; k < count; k += 1) {
        completionCounter += 1;
        const gi = (completionCounter + k) % seedGoals.length;
        const title = seedGoals[gi].completedTitles[(completionCounter + k * 2) % seedGoals[gi].completedTitles.length];
        const priority: Priority = k === 0 ? 'high' : k === 1 ? 'medium' : 'low';
        let completedAt: string;
        if (offset === 0) {
          const t = new Date(now.getTime() - (k + 1) * 11 * 60 * 1000);
          completedAt = formatLocalDateTime(t);
        } else {
          const hour = k === 0 ? 9 : k === 1 ? 14 : 19;
          completedAt = `${dateStr}T${pad2(hour)}:${pad2((completionCounter * 11) % 60)}:00`;
        }
        const goalId =
          dayDate.getMonth() + 1 === M && (k + completionCounter) % 2 === 0 ? currentMilestoneIds[gi] : annualIds[gi];
        insertTaskRow(db, {
          title,
          goalId,
          priority,
          dueDate: dateStr,
          repeat: 'none',
          completed: true,
          completedAt,
          createdAt: `${dateStr}T07:00:00`,
          updatedAt: completedAt,
        });
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Utility used by notes generation: pretty date without timezone drift. */
export function prettyDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

export { datePart };
