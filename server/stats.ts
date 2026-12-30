import type { DatabaseSync } from 'node:sqlite';
import {
  CATEGORIES,
  listGoals,
  listTasks,
  type Category,
  type Goal,
  type Task,
} from './db.js';
import { datePart, daysInMonth, monthLabel, todayStr, toDateStr, addDays } from './dates.js';

export interface Progress {
  done: number;
  total: number;
  percent: number;
}

export interface GoalWithProgress extends Goal {
  progress: Progress;
  monthlyCount?: number;
  parentTitle?: string | null;
}

export interface MonthOverview {
  month: number;
  label: string;
  goals: number;
  done: number;
  total: number;
  percent: number;
  completed: number;
}

export interface CategorySlice {
  category: string;
  done: number;
  total: number;
  percent: number;
}

export interface DayCount {
  date: string;
  count: number;
}

export interface Stats {
  year: number;
  month: number;
  today: string;
  yearProgress: Progress;
  monthProgress: Progress;
  todayStats: {
    date: string;
    completed: number;
    pendingDue: number;
    overdue: number;
    pendingTotal: number;
  };
  streak: {
    current: number;
    longest: number;
    todayCompleted: number;
  };
  week: { date: string; count: number; isToday: boolean }[];
  monthlyCompletion: {
    month: number;
    label: string;
    completed: number;
    dueDone: number;
    dueTotal: number;
    rate: number;
  }[];
  dailyCompletion: { date: string; day: number; completed: number }[];
  categories: CategorySlice[];
  heatmap: DayCount[];
  monthsOverview: MonthOverview[];
}

function pct(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

/** Progress for every goal, calculated from linked tasks. Annual goals include tasks of their monthly milestones. */
export function computeGoalProgress(goals: Goal[], tasks: Task[]): Map<number, Progress> {
  const children = new Map<number, number[]>();
  for (const g of goals) {
    if (g.type === 'monthly' && g.parentId !== null) {
      const list = children.get(g.parentId) ?? [];
      list.push(g.id);
      children.set(g.parentId, list);
    }
  }

  const direct = new Map<number, { done: number; total: number }>();
  for (const t of tasks) {
    if (t.goalId === null) continue;
    const entry = direct.get(t.goalId) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (t.completed) entry.done += 1;
    direct.set(t.goalId, entry);
  }

  const result = new Map<number, Progress>();
  for (const g of goals) {
    const ids = g.type === 'annual' ? [g.id, ...(children.get(g.id) ?? [])] : [g.id];
    let done = 0;
    let total = 0;
    for (const id of ids) {
      const d = direct.get(id);
      if (d) {
        done += d.done;
        total += d.total;
      }
    }
    result.set(g.id, { done, total, percent: pct(done, total) });
  }
  return result;
}

export function goalsWithProgress(db: DatabaseSync): GoalWithProgress[] {
  const goals = listGoals(db);
  const tasks = listTasks(db);
  const progress = computeGoalProgress(goals, tasks);
  const byId = new Map(goals.map((g) => [g.id, g]));
  const monthlyCounts = new Map<number, number>();
  for (const g of goals) {
    if (g.type === 'monthly' && g.parentId !== null) {
      monthlyCounts.set(g.parentId, (monthlyCounts.get(g.parentId) ?? 0) + 1);
    }
  }
  return goals.map((g) => {
    const parent = g.parentId !== null ? byId.get(g.parentId) : undefined;
    return {
      ...g,
      progress: progress.get(g.id) ?? { done: 0, total: 0, percent: 0 },
      ...(g.type === 'annual' ? { monthlyCount: monthlyCounts.get(g.id) ?? 0 } : {}),
      parentTitle: parent?.title ?? null,
    };
  });
}

export function computeStats(db: DatabaseSync, year: number, month: number, now: Date = new Date()): Stats {
  const goals = listGoals(db);
  const tasks = listTasks(db);
  const today = todayStr(now);
  const yearPrefix = `${year}-`;
  const monthStr = String(month).padStart(2, '0');
  const monthPrefix = `${year}-${monthStr}`;

  // --- Year & month progress: completion of tasks due in that period ---
  const yearTasks = tasks.filter((t) => t.dueDate?.startsWith(yearPrefix));
  const yearDone = yearTasks.filter((t) => t.completed).length;
  const monthTasks = tasks.filter((t) => t.dueDate?.startsWith(monthPrefix));
  const monthDone = monthTasks.filter((t) => t.completed).length;

  // --- Completion counts by local calendar day ---
  const completedByDate = new Map<string, number>();
  for (const t of tasks) {
    if (!t.completed || !t.completedAt) continue;
    const d = datePart(t.completedAt);
    completedByDate.set(d, (completedByDate.get(d) ?? 0) + 1);
  }

  // --- Streak ---
  const todayCount = completedByDate.get(today) ?? 0;
  let cursor = todayCount > 0 ? today : addDays(today, -1);
  let current = 0;
  while ((completedByDate.get(cursor) ?? 0) > 0) {
    current += 1;
    cursor = addDays(cursor, -1);
    if (current > 100000) break;
  }
  const sortedDays = [...completedByDate.keys()].filter((d) => (completedByDate.get(d) ?? 0) > 0).sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sortedDays) {
    if (prev !== null && addDays(prev, 1) === d) run += 1;
    else run = 1;
    if (run > longest) longest = run;
    prev = d;
  }

  // --- Last 7 days (for the sidebar streak strip) ---
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, count: completedByDate.get(date) ?? 0, isToday: date === today };
  });

  // --- Monthly completion across the selected year ---
  const monthlyCompletion = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const prefix = `${year}-${String(m).padStart(2, '0')}`;
    const completed = [...completedByDate.entries()]
      .filter(([d]) => d.startsWith(prefix))
      .reduce((sum, [, n]) => sum + n, 0);
    const due = tasks.filter((t) => t.dueDate?.startsWith(prefix));
    const dueDone = due.filter((t) => t.completed).length;
    return {
      month: m,
      label: monthLabel(m),
      completed,
      dueDone,
      dueTotal: due.length,
      rate: pct(dueDone, due.length),
    };
  });

  // --- Daily completion for the selected month ---
  const dayTotal = daysInMonth(year, month);
  const dailyCompletion = Array.from({ length: dayTotal }, (_, i) => {
    const day = i + 1;
    const date = `${year}-${monthStr}-${String(day).padStart(2, '0')}`;
    return { date, day, completed: completedByDate.get(date) ?? 0 };
  });

  // --- Category comparison (tasks linked to goals, grouped by category) ---
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const categoryMap = new Map<string, { done: number; total: number }>();
  for (const c of CATEGORIES) categoryMap.set(c, { done: 0, total: 0 });
  for (const t of tasks) {
    if (t.goalId === null) continue;
    const g = goalById.get(t.goalId);
    if (!g) continue;
    const entry = categoryMap.get(g.category) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (t.completed) entry.done += 1;
    categoryMap.set(g.category, entry);
  }
  const categories: CategorySlice[] = [...categoryMap.entries()]
    .filter(([, v]) => v.total > 0)
    .map(([category, v]) => ({ category, done: v.done, total: v.total, percent: pct(v.done, v.total) }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  // --- Year heatmap (every day of the year) ---
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  const heatmap: DayCount[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const ds = toDateStr(d);
    heatmap.push({ date: ds, count: completedByDate.get(ds) ?? 0 });
  }

  // --- 12-month overview (monthly milestones + due-task completion) ---
  const monthsOverview: MonthOverview[] = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const prefix = `${year}-${String(m).padStart(2, '0')}`;
    const due = tasks.filter((t) => t.dueDate?.startsWith(prefix));
    const done = due.filter((t) => t.completed).length;
    return {
      month: m,
      label: monthLabel(m),
      goals: goals.filter((g) => g.type === 'monthly' && g.year === year && g.month === m).length,
      done,
      total: due.length,
      percent: pct(done, due.length),
      completed: monthlyCompletion[i].completed,
    };
  });

  // --- Today snapshot ---
  const pending = tasks.filter((t) => !t.completed);
  const todayStats = {
    date: today,
    completed: todayCount,
    pendingDue: pending.filter((t) => t.dueDate === today).length,
    overdue: pending.filter((t) => t.dueDate !== null && t.dueDate < today).length,
    pendingTotal: pending.length,
  };

  return {
    year,
    month,
    today,
    yearProgress: { done: yearDone, total: yearTasks.length, percent: pct(yearDone, yearTasks.length) },
    monthProgress: { done: monthDone, total: monthTasks.length, percent: pct(monthDone, monthTasks.length) },
    todayStats,
    streak: { current, longest, todayCompleted: todayCount },
    week,
    monthlyCompletion,
    dailyCompletion,
    categories,
    heatmap,
    monthsOverview,
  };
}
