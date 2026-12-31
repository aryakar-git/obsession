import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../db.js';
import { createApp } from '../app.js';
import { addDays, daysInMonth, lastDayOfMonthStr, pad2, todayStr } from '../dates.js';

let baseUrl = '';
let server: Server;
let db: DatabaseSync;

before(async () => {
  process.env.AI_ENABLED = 'false';
  db = openDatabase(':memory:');
  // Clear seeded sample data so API tests start from a clean slate.
  db.exec('DELETE FROM daily_notes; DELETE FROM tasks; DELETE FROM goals;');
  const app = createApp(db);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('No address');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

function wipe(): void {
  db.exec(
    `DELETE FROM daily_notes;
     DELETE FROM tasks;
     DELETE FROM goals;
     DELETE FROM time_blocks;
     DELETE FROM workout_items;
     DELETE FROM workout_days;
     DELETE FROM hydration_days;
     DELETE FROM screen_logs;
     DELETE FROM settings WHERE key LIKE 'board_%';`,
  );
}

function isoWeekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return day === 0 ? 7 : day;
}

after(() => {
  server?.close();
});

async function api<T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: res.status, data: data as T };
}

// ---------------------------------------------------------------------------
// Step 1 — tasks & database
// ---------------------------------------------------------------------------

test('health endpoint responds', async () => {
  const { status, data } = await api('GET', '/api/health');
  assert.equal(status, 200);
  assert.equal(data.ok, true);
});

test('tasks: create, list, edit, toggle and delete', async () => {
  const today = todayStr();

  const created = await api('POST', '/api/tasks', {
    title: 'Write the first chapter',
    priority: 'high',
    dueDate: today,
    repeat: 'none',
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.title, 'Write the first chapter');
  assert.equal(created.data.priority, 'high');
  assert.equal(created.data.completed, false);
  assert.equal(created.data.dueDate, today);
  const id = created.data.id as number;

  const invalid = await api('POST', '/api/tasks', { title: '   ' });
  assert.equal(invalid.status, 400);
  assert.match(invalid.data.error, /Title is required/);

  const badPriority = await api('POST', '/api/tasks', { title: 'Bad priority', priority: 'urgent' });
  assert.equal(badPriority.status, 400);

  const badDate = await api('POST', '/api/tasks', { title: 'Bad date', dueDate: '2026-02-31' });
  assert.equal(badDate.status, 400);

  const listed = await api('GET', '/api/tasks');
  assert.equal(listed.status, 200);
  assert.equal(listed.data.length, 1);
  assert.equal(listed.data[0].id, id);

  const edited = await api('PUT', `/api/tasks/${id}`, {
    title: 'Write chapter one and two',
    priority: 'medium',
    dueDate: addDays(today, 2),
    repeat: 'weekly',
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.title, 'Write chapter one and two');
  assert.equal(edited.data.priority, 'medium');
  assert.equal(edited.data.repeat, 'weekly');
  assert.equal(edited.data.dueDate, addDays(today, 2));

  const toggled = await api('POST', `/api/tasks/${id}/toggle`);
  assert.equal(toggled.status, 200);
  assert.equal(toggled.data.task.completed, true);
  assert.ok(toggled.data.task.completedAt);
  // Weekly repeat from a future due date spawns the next occurrence one week later.
  assert.equal(toggled.data.spawned.completed, false);
  assert.equal(toggled.data.spawned.dueDate, addDays(today, 9));
  assert.equal(toggled.data.spawned.spawnedFrom, id);
  const spawnedId = toggled.data.spawned.id as number;

  const completed = await api('GET', '/api/tasks?status=completed');
  assert.equal(completed.data.length, 1);
  assert.equal(completed.data[0].id, id);

  const pending = await api('GET', '/api/tasks?status=pending');
  assert.equal(pending.data.length, 1);
  assert.equal(pending.data[0].id, spawnedId);

  // Un-ticking removes the spawned next occurrence.
  const untoggled = await api('POST', `/api/tasks/${id}/toggle`);
  assert.equal(untoggled.data.task.completed, false);
  assert.equal(untoggled.data.task.completedAt, null);
  assert.deepEqual(untoggled.data.removedSpawnedIds, [spawnedId]);
  const afterUndo = await api('GET', '/api/tasks');
  assert.equal(afterUndo.data.length, 1);

  const removed = await api('DELETE', `/api/tasks/${id}`);
  assert.equal(removed.status, 204);
  const missing = await api('DELETE', `/api/tasks/${id}`);
  assert.equal(missing.status, 404);
  const empty = await api('GET', '/api/tasks');
  assert.equal(empty.data.length, 0);
});

test('tasks: daily repeat scheduled from today when overdue; searches and filters work', async () => {
  const today = todayStr();
  const overdue = await api('POST', '/api/tasks', {
    title: 'Daily stretch',
    priority: 'low',
    dueDate: addDays(today, -5),
    repeat: 'daily',
  });
  assert.equal(overdue.status, 201);
  const toggled = await api('POST', `/api/tasks/${overdue.data.id}/toggle`);
  assert.equal(toggled.status, 200);
  assert.equal(toggled.data.spawned.dueDate, addDays(today, 1));

  const second = await api('POST', '/api/tasks', { title: 'Plan the week', priority: 'high' });
  const search = await api('GET', '/api/tasks?q=stretch');
  assert.equal(search.data.length, 2); // the completed original + its pending next occurrence
  assert.ok(search.data.every((t: { title: string }) => t.title === 'Daily stretch'));
  const pendingLow = await api('GET', '/api/tasks?status=pending&priority=low');
  assert.equal(pendingLow.data.length, 1);
  assert.equal(pendingLow.data[0].dueDate, addDays(today, 1));

  // Clean up all tasks so later test groups start fresh.
  const all = await api('GET', '/api/tasks');
  for (const t of all.data) {
    const r = await api('DELETE', `/api/tasks/${t.id}`);
    assert.equal(r.status, 204);
  }
  void second;
});

// ---------------------------------------------------------------------------
// Step 2 — goals: annual board + monthly board, progress from real tasks
// ---------------------------------------------------------------------------

test('goals: annual and monthly CRUD, validation and cascading rules', async () => {
  wipe();
  const Y = new Date().getFullYear();

  const annual = await api('POST', '/api/goals', {
    title: 'Run a marathon',
    description: 'Finish strong.',
    category: 'Health',
    year: Y,
    targetDate: `${Y}-12-31`,
    image: 'flame',
  });
  assert.equal(annual.status, 201);
  assert.equal(annual.data.type, 'annual');
  assert.equal(annual.data.progress.percent, 0);
  assert.equal(annual.data.monthlyCount, 0);
  const annualId = annual.data.id as number;

  // Invalid inputs
  assert.equal((await api('POST', '/api/goals', { title: '' })).status, 400);
  assert.equal((await api('POST', '/api/goals', { title: 'X', category: 'Nope' })).status, 400);
  assert.equal((await api('POST', '/api/goals', { title: 'X', image: 'javascript:alert(1)' })).status, 400);
  assert.equal((await api('POST', '/api/goals', { title: 'X', type: 'monthly', month: 3 })).status, 400);
  assert.equal((await api('POST', '/api/goals', { title: 'X', type: 'monthly', parentId: annualId, month: 13 })).status, 400);

  // Monthly milestone inherits year, category and image from its annual goal.
  const monthly = await api('POST', '/api/goals', {
    title: 'Run 100 km in March',
    type: 'monthly',
    parentId: annualId,
    month: 3,
  });
  assert.equal(monthly.status, 201);
  assert.equal(monthly.data.type, 'monthly');
  assert.equal(monthly.data.parentId, annualId);
  assert.equal(monthly.data.year, Y);
  assert.equal(monthly.data.month, 3);
  assert.equal(monthly.data.category, 'Health');
  assert.equal(monthly.data.image, 'flame');
  assert.equal(monthly.data.targetDate, lastDayOfMonthStr(Y, 3));
  assert.equal(monthly.data.parentTitle, 'Run a marathon');
  const monthlyId = monthly.data.id as number;

  // A monthly goal cannot be a parent.
  const nested = await api('POST', '/api/goals', { title: 'Nested', type: 'monthly', parentId: monthlyId, month: 4 });
  assert.equal(nested.status, 400);

  // Tasks feed goal progress.
  const t1 = await api('POST', '/api/tasks', { title: 'Long run', goalId: monthlyId, priority: 'high', dueDate: `${Y}-03-05` });
  const t2 = await api('POST', '/api/tasks', { title: 'Buy shoes', goalId: monthlyId, priority: 'medium', dueDate: `${Y}-03-02` });
  const t3 = await api('POST', '/api/tasks', { title: 'Book race', goalId: annualId, priority: 'high', dueDate: `${Y}-02-01` });
  assert.equal(t1.status, 201);
  assert.equal(t2.status, 201);
  assert.equal(t3.status, 201);
  assert.equal((await api('POST', '/api/tasks', { title: 'Bad goal', goalId: 99999 })).status, 400);

  await api('POST', `/api/tasks/${t1.data.id}/toggle`);
  await api('POST', `/api/tasks/${t3.data.id}/toggle`);

  const monthlyList = await api('GET', `/api/goals?type=monthly&year=${Y}&month=3`);
  assert.equal(monthlyList.data.length, 1);
  assert.deepEqual(monthlyList.data[0].progress, { done: 1, total: 2, percent: 50 });

  const annualList = await api('GET', `/api/goals?type=annual&year=${Y}`);
  assert.equal(annualList.data.length, 1);
  // Annual progress rolls up tasks linked to it directly AND tasks of its monthly milestones.
  assert.deepEqual(annualList.data[0].progress, { done: 2, total: 3, percent: 67 });
  assert.equal(annualList.data[0].monthlyCount, 1);

  // Edit monthly goal: month, title, target date.
  const editedMonthly = await api('PUT', `/api/goals/${monthlyId}`, {
    title: 'Run 120 km in April',
    month: 4,
    targetDate: `${Y}-04-30`,
  });
  assert.equal(editedMonthly.status, 200);
  assert.equal(editedMonthly.data.month, 4);
  assert.equal(editedMonthly.data.title, 'Run 120 km in April');
  assert.equal(editedMonthly.data.targetDate, `${Y}-04-30`);

  // Moving the annual goal to another year keeps its milestones in sync.
  const movedAnnual = await api('PUT', `/api/goals/${annualId}`, { year: Y + 1, category: 'Career' });
  assert.equal(movedAnnual.status, 200);
  assert.equal(movedAnnual.data.year, Y + 1);
  const syncedMonthly = await api('GET', `/api/goals?type=monthly&year=${Y + 1}`);
  assert.equal(syncedMonthly.data.length, 1);
  assert.equal(syncedMonthly.data[0].year, Y + 1);
  assert.equal(syncedMonthly.data[0].category, 'Career');

  // Deleting an annual goal cascades to its milestones but keeps tasks (unlinked).
  const second = await api('POST', '/api/goals', { title: 'Second goal', category: 'Finance', year: Y });
  const secondMonthly = await api('POST', '/api/goals', { title: 'M2', type: 'monthly', parentId: second.data.id, month: 5 });
  const orphanTask = await api('POST', '/api/tasks', { title: 'Keep me', goalId: secondMonthly.data.id });
  assert.equal((await api('DELETE', `/api/goals/${second.data.id}`)).status, 204);
  const allGoalsAfter = await api('GET', '/api/goals');
  assert.ok(!allGoalsAfter.data.some((g: { id: number }) => g.id === secondMonthly.data.id));
  const allTasksAfter = await api('GET', '/api/tasks');
  const kept = allTasksAfter.data.find((t: { id: number }) => t.id === orphanTask.data.id);
  assert.ok(kept);
  assert.equal(kept.goalId, null);
  assert.equal((await api('GET', `/api/goals/${second.data.id}`)).status, 404);
  assert.equal(monthly.data.targetDate, lastDayOfMonthStr(Y, 3));
  wipe();
});

// ---------------------------------------------------------------------------
// Step 3 — progress charts data from real task data
// ---------------------------------------------------------------------------

test('stats: year/month progress, streaks, categories, charts and heatmap from real tasks', async () => {
  wipe();
  const today = todayStr();
  const Y = Number(today.slice(0, 4));
  const M = Number(today.slice(5, 7));
  const D = Number(today.slice(8, 10));

  const career = await api('POST', '/api/goals', { title: 'Career goal', category: 'Career', year: Y });
  const careerMilestone = await api('POST', '/api/goals', {
    title: 'Career milestone',
    type: 'monthly',
    parentId: career.data.id,
    month: M,
  });
  const health = await api('POST', '/api/goals', { title: 'Health goal', category: 'Health', year: Y });

  const t1 = await api('POST', '/api/tasks', { title: 'Pending milestone task', goalId: careerMilestone.data.id, dueDate: today, priority: 'high' });
  const t2 = await api('POST', '/api/tasks', { title: 'Done today', goalId: career.data.id, dueDate: today, priority: 'high' });
  const t3 = await api('POST', '/api/tasks', { title: 'Done yesterday', goalId: health.data.id, dueDate: today, priority: 'medium' });
  const t4 = await api('POST', '/api/tasks', { title: 'Done two days ago', goalId: health.data.id, dueDate: today, priority: 'low' });
  const t5 = await api('POST', '/api/tasks', { title: 'Pending health task', goalId: health.data.id, dueDate: today, priority: 'low' });

  await api('POST', `/api/tasks/${t2.data.id}/toggle`);
  await api('POST', `/api/tasks/${t3.data.id}/toggle`);
  await api('POST', `/api/tasks/${t4.data.id}/toggle`);

  // Backdate two completions so the streak and daily chart have consecutive days.
  const setCompletedAt = (id: number, ts: string) =>
    db.prepare('UPDATE tasks SET completed_at = ? WHERE id = ?').run(ts, id);
  setCompletedAt(t3.data.id, `${addDays(today, -1)}T10:00:00`);
  setCompletedAt(t4.data.id, `${addDays(today, -2)}T10:00:00`);

  const stats = await api('GET', `/api/stats?year=${Y}&month=${M}`);
  assert.equal(stats.status, 200);
  const s = stats.data;

  // Month & year progress: 5 tasks due today, 3 completed.
  assert.deepEqual(s.monthProgress, { done: 3, total: 5, percent: 60 });
  assert.deepEqual(s.yearProgress, { done: 3, total: 5, percent: 60 });

  // Streak: today, yesterday, two days ago.
  assert.equal(s.streak.current, 3);
  assert.equal(s.streak.longest, 3);
  assert.equal(s.streak.todayCompleted, 1);
  assert.equal(s.week.length, 7);
  assert.equal(s.week[6].isToday, true);
  assert.equal(s.week[6].count, 1);
  assert.equal(s.week[5].count, 1);

  // Categories: Health (3 total, 2 done), Career (2 total, 1 done).
  assert.equal(s.categories.length, 2);
  assert.equal(s.categories[0].category, 'Health');
  assert.deepEqual(
    { done: s.categories[0].done, total: s.categories[0].total, percent: s.categories[0].percent },
    { done: 2, total: 3, percent: 67 },
  );
  assert.equal(s.categories[1].category, 'Career');
  assert.equal(s.categories[1].percent, 50);

  // Monthly completion bar chart: 12 months; current month counts completions that fall inside it.
  assert.equal(s.monthlyCompletion.length, 12);
  const currentMonth = s.monthlyCompletion[M - 1];
  const expectedMonthCompleted = [t2, t3, t4].filter((t) =>
    String(db.prepare('SELECT completed_at FROM tasks WHERE id = ?').get(t.data.id).completed_at).startsWith(`${Y}-${pad2(M)}`),
  ).length;
  assert.equal(currentMonth.completed, expectedMonthCompleted);
  assert.equal(currentMonth.dueDone, 3);
  assert.equal(currentMonth.dueTotal, 5);
  assert.equal(currentMonth.rate, 60);

  // Daily completion line chart: one entry per day of the selected month.
  assert.equal(s.dailyCompletion.length, daysInMonth(Y, M));
  assert.equal(s.dailyCompletion[D - 1].date, today);
  assert.equal(s.dailyCompletion[D - 1].completed, 1);

  // Year heatmap: every day of the year, real counts.
  assert.equal(s.heatmap.length, (Y % 4 === 0 && Y % 100 !== 0) || Y % 400 === 0 ? 366 : 365);
  assert.equal(s.heatmap.find((d: { date: string }) => d.date === today).count, 1);
  assert.equal(s.heatmap.find((d: { date: string }) => d.date === addDays(today, -1)).count, 1);
  assert.equal(s.heatmap.find((d: { date: string }) => d.date === addDays(today, -2)).count, 1);

  // Today snapshot.
  assert.deepEqual(s.todayStats, { date: today, completed: 1, pendingDue: 2, overdue: 0, pendingTotal: 2 });

  // 12-month overview.
  assert.equal(s.monthsOverview.length, 12);
  const overviewMonth = s.monthsOverview[M - 1];
  assert.equal(overviewMonth.goals, 1);
  assert.equal(overviewMonth.done, 3);
  assert.equal(overviewMonth.total, 5);
  assert.equal(overviewMonth.percent, 60);
  assert.equal(overviewMonth.completed, expectedMonthCompleted);

  // Validation
  assert.equal((await api('GET', '/api/stats?year=abc')).status, 400);
  assert.equal((await api('GET', `/api/stats?year=${Y}&month=13`)).status, 400);

  void t1;
  void t5;
  void health;
  wipe();
});

// ---------------------------------------------------------------------------
// Step 4 — AI daily notes, goal helper, export and settings
// ---------------------------------------------------------------------------

test('ai status reports template mode when AI is turned off', async () => {
  const { status, data } = await api('GET', '/api/ai/status');
  assert.equal(status, 200);
  assert.equal(data.enabled, false);
  assert.equal(data.reachable, false);
  assert.equal(data.modelAvailable, false);
  assert.match(data.error, /turned off/i);
});

test('daily note: generate from task list via template, save, list, export Markdown/PDF and delete', async () => {
  wipe();
  const today = todayStr();
  const Y = Number(today.slice(0, 4));

  const goal = await api('POST', '/api/goals', { title: 'Write a novel', category: 'Creativity', year: Y });
  const done1 = await api('POST', '/api/tasks', { title: 'Morning pages', goalId: goal.data.id, priority: 'medium', dueDate: today });
  await api('POST', `/api/tasks/${done1.data.id}/toggle`);

  const overdueHigh = await api('POST', '/api/tasks', { title: 'Outline chapter two', goalId: goal.data.id, priority: 'high', dueDate: addDays(today, -2) });
  await api('POST', '/api/tasks', { title: 'Buy a new notebook', priority: 'low', dueDate: addDays(today, 3), repeat: 'weekly' });
  await api('POST', '/api/tasks', { title: 'Edit opening scene', priority: 'high', dueDate: today });
  await api('POST', '/api/tasks', { title: 'Read one craft essay', priority: 'medium', dueDate: today });
  await api('POST', '/api/tasks', { title: 'Water the plants', priority: 'low' });

  // A note for today has not been saved yet.
  assert.equal((await api('GET', `/api/notes/${today}`)).status, 404);
  assert.equal((await api('GET', `/api/notes/${today}/export?format=md`)).status, 404);

  // Generating does not save the note.
  const gen = await api('POST', '/api/notes/generate', { date: today });
  assert.equal(gen.status, 200);
  assert.equal(gen.data.date, today);
  assert.equal(gen.data.source, 'template');
  assert.equal(gen.data.model, null);
  assert.match(gen.data.warning, /turned off/i);
  const content: string = gen.data.content;
  assert.match(content, /^# Daily Vision — /);
  for (const section of ['## Top 3 priorities', '## Pending tasks', '## Completed', '## Daily Goal Board', '## Suggested order', '## Motivation']) {
    assert.ok(content.includes(section), `missing section ${section}`);
  }
  // Empty board data is described honestly in the note, never invented.
  const boardSection = content.split('## Daily Goal Board')[1].split('## Suggested order')[0];
  assert.ok(boardSection.includes('no time blocks planned'));
  assert.ok(boardSection.includes('no exercises planned'));
  assert.ok(boardSection.includes('0 of 8 glasses'));
  assert.ok(boardSection.includes('no screen time logged'));
  // Completed task shows as checked, pending tasks as unchecked.
  assert.ok(content.includes('- [x] Morning pages'));
  assert.ok(content.includes('- [ ] **Outline chapter two**'));
  assert.ok(content.includes('- [ ] **Water the plants**'));
  // Overdue high-priority task is the first priority and the first in suggested order.
  const topSection = content.split('## Top 3 priorities')[1].split('## Pending tasks')[0];
  assert.match(topSection, /1\. \*\*Outline chapter two\*\* — High priority, overdue since/);
  assert.match(topSection, /2\. \*\*Edit opening scene\*\* — High priority, due today/);
  assert.match(topSection, /3\. \*\*Read one craft essay\*\* — Medium priority, due today/);
  assert.ok(topSection.includes('Write a novel'));
  // The motivation line exists and is non-empty.
  const motivation = content.split('## Motivation')[1].trim();
  assert.ok(motivation.startsWith('> ') && motivation.length > 10);
  // Nothing was saved by generating.
  assert.equal((await api('GET', '/api/notes')).data.length, 0);

  // Validation on generate.
  assert.equal((await api('POST', '/api/notes/generate', { date: '2026-02-31' })).status, 400);

  // Save the generated note, then edit it.
  const saved = await api('PUT', `/api/notes/${today}`, { content, source: 'template' });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.source, 'template');
  assert.equal(saved.data.date, today);
  assert.ok(saved.data.createdAt);
  const edited = await api('PUT', `/api/notes/${today}`, {
    content: `${content}\n\n_Edited by hand._`,
    source: 'manual',
    model: null,
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.source, 'manual');
  assert.ok(edited.data.content.endsWith('_Edited by hand._'));
  assert.equal(edited.data.createdAt, saved.data.createdAt);

  assert.equal((await api('PUT', `/api/notes/${today}`, { content: '   ' })).status, 400);
  assert.equal((await api('PUT', '/api/notes/not-a-date', { content: 'x' })).status, 400);

  // List summaries, newest first.
  const yesterday = addDays(today, -1);
  await api('PUT', `/api/notes/${yesterday}`, { content: '# Yesterday\n\nA quiet day of reading.', source: 'manual' });
  const list = await api('GET', '/api/notes');
  assert.equal(list.status, 200);
  assert.equal(list.data.length, 2);
  assert.equal(list.data[0].date, today);
  assert.equal(list.data[0].source, 'manual');
  assert.match(list.data[0].title, /^Daily Vision/);
  assert.ok(list.data[0].snippet.startsWith('Daily Vision'));
  assert.ok(!list.data[0].snippet.includes('#'));
  assert.ok(list.data[0].snippet.length <= 150);
  assert.equal(list.data[1].date, yesterday);
  assert.equal(list.data[1].title, 'Yesterday');
  assert.ok(!('content' in list.data[0]));

  // Fetch by date.
  const fetched = await api('GET', `/api/notes/${today}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.data.content, edited.data.content);

  // Export Markdown.
  const mdRes = await fetch(`${baseUrl}/api/notes/${today}/export?format=md`);
  assert.equal(mdRes.status, 200);
  assert.match(mdRes.headers.get('content-type') ?? '', /text\/markdown/);
  assert.match(mdRes.headers.get('content-disposition') ?? '', new RegExp(`attachment; filename="obsession-note-${today}\\.md"`));
  const mdBody = await mdRes.text();
  assert.ok(mdBody.startsWith('# Daily Vision'));
  assert.ok(mdBody.endsWith('_Edited by hand._\n'));

  // Export PDF (generated for real by pdfkit).
  const pdfRes = await fetch(`${baseUrl}/api/notes/${today}/export?format=pdf`);
  assert.equal(pdfRes.status, 200);
  assert.match(pdfRes.headers.get('content-type') ?? '', /application\/pdf/);
  assert.match(pdfRes.headers.get('content-disposition') ?? '', new RegExp(`attachment; filename="obsession-note-${today}\\.pdf"`));
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(pdfBuf.length > 1500, 'PDF should have real content');
  assert.ok(pdfBuf.subarray(-20).toString('latin1').includes('%%EOF'));

  // Export validation.
  assert.equal((await api('GET', `/api/notes/${today}/export?format=docx`)).status, 400);
  assert.equal((await api('GET', `/api/notes/${addDays(today, -9)}/export?format=md`)).status, 404);
  assert.equal((await api('GET', '/api/notes/nope/export')).status, 400);

  // Delete.
  assert.equal((await api('DELETE', `/api/notes/${today}`)).status, 204);
  assert.equal((await api('GET', `/api/notes/${today}`)).status, 404);
  assert.equal((await api('DELETE', `/api/notes/${today}`)).status, 404);
  assert.equal((await api('GET', '/api/notes')).data.length, 1);

  void overdueHigh;
  wipe();
});

test('daily note: empty task list still produces a usable note', async () => {
  wipe();
  const gen = await api('POST', '/api/notes/generate', {});
  assert.equal(gen.status, 200);
  const content: string = gen.data.content;
  assert.ok(content.includes('_No pending tasks.'));
  assert.ok(content.includes('_Nothing completed yet'));
  assert.ok(content.includes('## Suggested order'));
});

test('goal helper: template plan for an annual goal, approval required, apply with remapped indices', async () => {
  wipe();
  const Y = new Date().getFullYear();
  const annual = await api('POST', '/api/goals', {
    title: 'Learn conversational Spanish',
    description: 'Hold a fifteen minute conversation without switching to English.',
    category: 'Learning',
    year: Y,
  });
  const annualId = annual.data.id as number;

  const monthly = await api('POST', '/api/goals', { title: 'A milestone', type: 'monthly', parentId: annualId, month: 3 });

  const plan = await api('POST', '/api/ai/goal-plan', { goalId: annualId });
  assert.equal(plan.status, 200);
  assert.equal(plan.data.source, 'template');
  assert.equal(plan.data.model, null);
  assert.match(plan.data.warning, /turned off/i);
  assert.ok(plan.data.milestones.length >= 3 && plan.data.milestones.length <= 4);
  assert.equal(plan.data.tasks.length, 7);
  for (const m of plan.data.milestones) {
    assert.ok(Number.isInteger(m.month) && m.month >= 1 && m.month <= 12);
    assert.ok(m.targetDate.startsWith(`${Y}-`));
    assert.ok(m.title.length > 0 && m.title.length <= 140);
    assert.ok(m.description.length > 0);
  }
  for (const t of plan.data.tasks) {
    assert.ok(t.title.length > 0);
    assert.ok(['high', 'medium', 'low'].includes(t.priority));
    assert.ok(['none', 'daily', 'weekly', 'monthly'].includes(t.repeat));
    assert.ok(t.milestoneIndex === null || (t.milestoneIndex >= 0 && t.milestoneIndex < plan.data.milestones.length));
    if (t.dueDate !== null) assert.match(t.dueDate, /^\d{4}-\d{2}-\d{2}$/);
  }
  // Nothing was saved by generating the suggestion.
  assert.equal((await api('GET', '/api/goals?type=monthly')).data.length, 1);

  // Validation.
  assert.equal((await api('POST', '/api/ai/goal-plan', {})).status, 400);
  assert.equal((await api('POST', '/api/ai/goal-plan', { goalId: 999999 })).status, 404);
  const onMonthly = await api('POST', '/api/ai/goal-plan', { goalId: monthly.data.id });
  assert.equal(onMonthly.status, 400);
  assert.match(onMonthly.data.error, /annual goals/i);

  // Apply nothing -> rejected.
  assert.equal((await api('POST', '/api/ai/goal-plan/apply', { annualGoalId: annualId, milestones: [], tasks: [] })).status, 400);
  assert.equal((await api('POST', '/api/ai/goal-plan/apply', { annualGoalId: monthly.data.id, milestones: [], tasks: [{ title: 'x' }] })).status, 400);
  // Out-of-range milestone index -> rejected, and nothing is partially saved.
  const badIndex = await api('POST', '/api/ai/goal-plan/apply', {
    annualGoalId: annualId,
    milestones: [{ title: 'Only milestone', month: 4 }],
    tasks: [{ title: 'Task pointing at missing milestone', milestoneIndex: 3 }],
  });
  assert.equal(badIndex.status, 400);
  assert.match(badIndex.data.error, /milestone that was not approved/i);
  assert.equal((await api('GET', '/api/goals?type=monthly')).data.length, 1);
  assert.equal((await api('GET', '/api/tasks')).data.length, 0);

  // Approve a subset: milestones 0 and 2 of the suggestion, tasks remapped to the approved subset.
  const chosen = [plan.data.milestones[0], plan.data.milestones[2]];
  const approvedTasks = plan.data.tasks.slice(0, 5).map((t: { milestoneIndex: number | null; title: string; priority: string; dueDate: string | null; repeat: string }) => {
    let milestoneIndex: number | null = null;
    if (t.milestoneIndex === 0) milestoneIndex = 0;
    if (t.milestoneIndex === 2) milestoneIndex = 1;
    return { ...t, milestoneIndex };
  });
  const applied = await api('POST', '/api/ai/goal-plan/apply', {
    annualGoalId: annualId,
    milestones: chosen,
    tasks: approvedTasks,
  });
  assert.equal(applied.status, 201);
  assert.equal(applied.data.milestonesCreated, 2);
  assert.equal(applied.data.tasksCreated, 5);
  assert.equal(applied.data.milestones.length, 2);
  assert.equal(applied.data.tasks.length, 5);
  for (const m of applied.data.milestones) {
    assert.equal(m.type, 'monthly');
    assert.equal(m.parentId, annualId);
    assert.equal(m.year, Y);
    assert.equal(m.category, 'Learning');
    assert.equal(m.image, annual.data.image);
  }
  // Tasks linked to approved milestones or to the annual goal itself.
  const allowedGoalIds = new Set<number>([annualId, ...applied.data.milestones.map((m: { id: number }) => m.id)]);
  for (const t of applied.data.tasks) {
    assert.ok(allowedGoalIds.has(t.goalId));
    assert.equal(t.completed, false);
  }

  // Annual goal now reflects the new milestones and linked tasks.
  const refreshed = await api('GET', `/api/goals/${annualId}`);
  assert.equal(refreshed.data.monthlyCount, 3); // 1 existing + 2 approved
  assert.equal(refreshed.data.progress.total, 5);
  assert.deepEqual(refreshed.data.progress, { done: 0, total: 5, percent: 0 });
  // Monthly milestones list grows.
  const allMonthly = await api('GET', `/api/goals?type=monthly&year=${Y}`);
  assert.equal(allMonthly.data.length, 3);

  wipe();
});

test('AI powered paths: mocked Ollama responses are used, invalid ones fall back to templates', async () => {
  wipe();
  const Y = new Date().getFullYear();
  const goal = await api('POST', '/api/goals', { title: 'Run a 10k', category: 'Health', year: Y, targetDate: `${Y}-12-31` });
  await api('POST', '/api/tasks', { title: 'Easy 3k jog', priority: 'high', dueDate: todayStr() });

  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  let mode: 'good' | 'bad-json' | 'server-error' = 'good';

  const aiNote = [
    '# Daily Vision — AI edition',
    '',
    '## Top 3 priorities',
    '1. **Easy 3k jog** — High priority, due today',
    '',
    '## Pending tasks',
    '- [ ] **Easy 3k jog** — High priority, due today',
    '',
    '## Completed',
    'Nothing yet.',
    '',
    '## Daily Goal Board',
    '- Schedule: no time blocks planned.',
    '- Workout: no exercises planned.',
    '- Hydration: 0 of 8 glasses.',
    '- Screen time: nothing logged.',
    '',
    '## Suggested order',
    '1. **Easy 3k jog** — warm up first.',
    '',
    '## Motivation',
    'Lace up before the doubt wakes up.',
  ].join('\n');

  const aiPlan = {
    milestones: [
      { month: 3, title: 'Finish couch to 5k', description: 'Three runs a week.' },
      { month: 6, title: 'First 10k race', description: 'Race it relaxed.' },
    ],
    tasks: [
      { title: 'Easy 3k jog', priority: 'high', dueDate: `${Y}-01-05`, repeat: 'weekly', milestoneIndex: 0 },
      { title: 'Book the race entry', priority: 'medium', repeat: 'none', milestoneIndex: 1 },
      { title: 'Weird task', priority: 'extreme', dueDate: 'soon', repeat: 'hourly', milestoneIndex: 42 },
    ],
  };

  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    if (!url.startsWith('http://localhost:11434')) return realFetch(input as RequestInfo, init);
    calls.push(url);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.endsWith('/api/tags')) {
      return json({ models: [{ name: 'llama3.2:latest' }, { name: 'nomic-embed-text:latest' }] });
    }
    if (url.endsWith('/api/chat')) {
      if (mode === 'server-error') return new Response('model crashed', { status: 500 });
      const body = JSON.parse(String(init?.body ?? '{}')) as { format?: string };
      if (body.format === 'json') {
        if (mode === 'bad-json') return json({ message: { content: 'I cannot do JSON today, sorry!' } });
        return json({ message: { content: JSON.stringify(aiPlan) } });
      }
      if (mode === 'bad-json') return json({ message: { content: 'Sorry, here is a rambling note without any of the requested sections.' } });
      return json({ message: { content: aiNote } });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;

  const prevEnabled = process.env.AI_ENABLED;
  process.env.AI_ENABLED = 'true';
  try {
    // Status sees the model installed in Ollama.
    const status = await api('GET', '/api/ai/status');
    assert.equal(status.status, 200);
    assert.equal(status.data.enabled, true);
    assert.equal(status.data.reachable, true);
    assert.equal(status.data.modelAvailable, true);
    assert.deepEqual(status.data.models, ['llama3.2:latest', 'nomic-embed-text:latest']);
    assert.equal(status.data.error, null);

    // AI-generated note.
    mode = 'good';
    const note = await api('POST', '/api/notes/generate', { date: todayStr() });
    assert.equal(note.status, 200);
    assert.equal(note.data.source, 'ai');
    assert.equal(note.data.model, 'llama3.2');
    assert.equal(note.data.warning, null);
    assert.ok(note.data.content.includes('Lace up before the doubt wakes up.'));

    // AI note with an unusable response -> template fallback with a warning.
    mode = 'bad-json';
    const badNote = await api('POST', '/api/notes/generate', { date: todayStr() });
    assert.equal(badNote.status, 200);
    assert.equal(badNote.data.source, 'template');
    assert.match(badNote.data.warning, /incomplete/i);
    assert.ok(badNote.data.content.includes('## Top 3 priorities'));

    // AI note when Ollama errors -> template fallback naming the failure.
    mode = 'server-error';
    const errNote = await api('POST', '/api/notes/generate', { date: todayStr() });
    assert.equal(errNote.data.source, 'template');
    assert.match(errNote.data.warning, /responded with 500/);

    // AI goal plan is normalised: bad priority/repeat/date/index are repaired or dropped.
    mode = 'good';
    const plan = await api('POST', '/api/ai/goal-plan', { goalId: goal.data.id });
    assert.equal(plan.status, 200);
    assert.equal(plan.data.source, 'ai');
    assert.equal(plan.data.model, 'llama3.2');
    assert.equal(plan.data.milestones.length, 2);
    assert.equal(plan.data.milestones[0].month, 3);
    assert.equal(plan.data.milestones[0].targetDate, lastDayOfMonthStr(Y, 3));
    assert.equal(plan.data.tasks.length, 3);
    assert.deepEqual(plan.data.tasks[0], {
      title: 'Easy 3k jog',
      priority: 'high',
      dueDate: `${Y}-01-05`,
      repeat: 'weekly',
      milestoneIndex: 0,
    });
    assert.equal(plan.data.tasks[1].dueDate, null);
    assert.deepEqual(plan.data.tasks[2], {
      title: 'Weird task',
      priority: 'medium',
      dueDate: null,
      repeat: 'none',
      milestoneIndex: null,
    });

    // Unparseable JSON plan -> template fallback.
    mode = 'bad-json';
    const badPlan = await api('POST', '/api/ai/goal-plan', { goalId: goal.data.id });
    assert.equal(badPlan.status, 200);
    assert.equal(badPlan.data.source, 'template');
    assert.equal(badPlan.data.tasks.length, 7);
    assert.match(badPlan.data.warning, /built from the built-in template/);
  } finally {
    globalThis.fetch = realFetch;
    process.env.AI_ENABLED = prevEnabled;
  }
  assert.ok(calls.some((u) => u.endsWith('/api/tags')));
  assert.ok(calls.some((u) => u.endsWith('/api/chat')));
  wipe();
});

test('settings: read/update, add sample data, reset with confirmation', async () => {
  wipe();
  const initial = await api('GET', '/api/settings');
  assert.equal(initial.status, 200);
  assert.equal(initial.data.displayName, 'Visionary');
  assert.equal(typeof initial.data.activeYear, 'number');
  assert.equal(initial.data.ai.provider, 'ollama');
  assert.equal(initial.data.ai.enabled, false); // AI_ENABLED=false in tests
  assert.equal(initial.data.ai.model, 'llama3.2');
  assert.match(initial.data.ai.baseUrl, /^http:\/\//);

  const updated = await api('PUT', '/api/settings', { displayName: 'Arya', activeYear: 2027 });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.displayName, 'Arya');
  assert.equal(updated.data.activeYear, 2027);
  assert.equal((await api('PUT', '/api/settings', { displayName: '  ' })).status, 400);
  assert.equal((await api('PUT', '/api/settings', { activeYear: 1999 })).status, 400);
  assert.equal((await api('PUT', '/api/settings', { activeYear: 'soon' })).status, 400);

  // Sample data: 5 annual goals each with 2 milestones = 15 goals, plus pending and historical tasks.
  const seeded = await api('POST', '/api/settings/sample-data');
  assert.equal(seeded.status, 201);
  assert.equal(seeded.data.goalsAdded, 15);
  assert.ok(seeded.data.tasksAdded >= 45, `expected a rich sample, got ${seeded.data.tasksAdded}`);
  const goals = await api('GET', '/api/goals');
  assert.equal(goals.data.filter((g: { type: string }) => g.type === 'annual').length, 5);
  assert.equal(goals.data.filter((g: { type: string }) => g.type === 'monthly').length, 10);
  const tasks = await api('GET', '/api/tasks');
  assert.equal(tasks.data.filter((t: { completed: boolean }) => !t.completed).length, 15);
  assert.ok(tasks.data.filter((t: { completed: boolean }) => t.completed).length >= 20);
  // Seed produced a live streak and real chart data.
  const stats = await api('GET', `/api/stats?year=${new Date().getFullYear()}&month=${new Date().getMonth() + 1}`);
  assert.ok(stats.data.streak.current >= 1, 'sample data should include a streak ending today');
  assert.ok(stats.data.categories.length >= 4);
  assert.ok(stats.data.monthlyCompletion.some((m: { completed: number }) => m.completed > 0));
  assert.ok(stats.data.heatmap.some((d: { count: number }) => d.count > 0));

  // Reset requires explicit confirmation.
  assert.equal((await api('POST', '/api/settings/reset', {})).status, 400);
  assert.equal((await api('POST', '/api/settings/reset', { confirm: 'yes' })).status, 400);
  const reset = await api('POST', '/api/settings/reset', { confirm: true });
  assert.equal(reset.status, 200);
  assert.equal(reset.data.ok, true);
  assert.equal((await api('GET', '/api/goals')).data.length, 0);
  assert.equal((await api('GET', '/api/tasks')).data.length, 0);
  assert.equal((await api('GET', '/api/notes')).data.length, 0);
  // Settings survive the reset.
  const after = await api('GET', '/api/settings');
  assert.equal(after.data.displayName, 'Arya');
  assert.equal(after.data.activeYear, 2027);
});

// ---------------------------------------------------------------------------
// Step 5 — Daily Goal Board: settings, schedule, workout, hydration, screen, history, notes
// ---------------------------------------------------------------------------

test('board settings: defaults, validation and partial updates', async () => {
  wipe();
  const initial = await api('GET', '/api/board/settings');
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.data, { hydrationTarget: 8, glassSizeMl: 250, screenLimitMin: 180, restDays: [] });

  const invalidBodies = [
    { hydrationTarget: 0 },
    { hydrationTarget: 31 },
    { hydrationTarget: 2.5 },
    { hydrationTarget: '8' },
    { glassSizeMl: 49 },
    { glassSizeMl: 2001 },
    { glassSizeMl: 250.5 },
    { screenLimitMin: 14 },
    { screenLimitMin: 1441 },
    { screenLimitMin: null },
    { restDays: [0] },
    { restDays: [8] },
    { restDays: ['1'] },
    { restDays: 'Mon' },
  ];
  for (const bad of invalidBodies) {
    const res = await api('PUT', '/api/board/settings', bad);
    assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(bad)}, got ${res.status}`);
  }

  const saved = await api('PUT', '/api/board/settings', {
    hydrationTarget: 10,
    glassSizeMl: 300,
    screenLimitMin: 120,
    restDays: [7, 6, 7],
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data, { hydrationTarget: 10, glassSizeMl: 300, screenLimitMin: 120, restDays: [6, 7] });

  const partial = await api('PUT', '/api/board/settings', { hydrationTarget: 6 });
  assert.equal(partial.status, 200);
  assert.deepEqual(partial.data, { hydrationTarget: 6, glassSizeMl: 300, screenLimitMin: 120, restDays: [6, 7] });
  assert.deepEqual((await api('GET', '/api/board/settings')).data, partial.data);
  wipe();
});

test('board schedule: time block CRUD, validation, planned vs actual and completion', async () => {
  wipe();
  const date = '2026-03-10';

  const invalidBodies = [
    { date: '2026-02-31', title: 'Bad date', category: 'focus', startMin: 540, endMin: 600 },
    { date, title: '   ', category: 'focus', startMin: 540, endMin: 600 },
    { date, title: 'Bad category', category: 'sleep', startMin: 540, endMin: 600 },
    { date, title: 'Zero length', category: 'focus', startMin: 540, endMin: 540 },
    { date, title: 'Backwards', category: 'focus', startMin: 600, endMin: 540 },
    { date, title: 'Too late', category: 'focus', startMin: 1400, endMin: 1441 },
    { date, title: 'Negative', category: 'focus', startMin: -15, endMin: 60 },
    { date, title: 'Fraction', category: 'focus', startMin: 60.5, endMin: 120 },
    { date, title: 'Half actual', category: 'focus', startMin: 540, endMin: 600, actualStartMin: 545 },
    { date, title: 'Bad actual', category: 'focus', startMin: 540, endMin: 600, actualStartMin: 610, actualEndMin: 600 },
  ];
  for (const body of invalidBodies) {
    assert.equal((await api('POST', '/api/board/blocks', body)).status, 400, `expected 400 for ${JSON.stringify(body)}`);
  }

  const first = await api('POST', '/api/board/blocks', { date, title: 'Deep work', category: 'focus', startMin: 540, endMin: 630 });
  assert.equal(first.status, 201);
  assert.equal(first.data.date, date);
  assert.equal(first.data.category, 'focus');
  assert.equal(first.data.completed, false);
  assert.equal(first.data.actualStartMin, null);
  assert.equal(first.data.actualEndMin, null);
  const firstId = first.data.id as number;

  // Marking a block done without actual times assumes it ran as planned.
  const second = await api('POST', '/api/board/blocks', {
    date,
    title: 'Gym session',
    category: 'workout',
    startMin: 1080,
    endMin: 1140,
    completed: true,
  });
  assert.equal(second.status, 201);
  assert.equal(second.data.completed, true);
  assert.equal(second.data.actualStartMin, 1080);
  assert.equal(second.data.actualEndMin, 1140);
  const secondId = second.data.id as number;

  // Drag & resize edit; actual times stay untouched when not supplied.
  const moved = await api('PUT', `/api/board/blocks/${firstId}`, { title: 'Deep work session', startMin: 555, endMin: 645 });
  assert.equal(moved.status, 200);
  assert.equal(moved.data.title, 'Deep work session');
  assert.equal(moved.data.startMin, 555);
  assert.equal(moved.data.endMin, 645);
  assert.equal(moved.data.actualStartMin, null);

  // Completed later: actual fills from the new planned times.
  const done = await api('PUT', `/api/board/blocks/${firstId}`, { completed: true });
  assert.equal(done.status, 200);
  assert.equal(done.data.completed, true);
  assert.equal(done.data.actualStartMin, 555);
  assert.equal(done.data.actualEndMin, 645);

  // Explicit actual times (ran late) are kept.
  const late = await api('PUT', `/api/board/blocks/${secondId}`, { actualStartMin: 1095, actualEndMin: 1160 });
  assert.equal(late.status, 200);
  assert.equal(late.data.actualStartMin, 1095);
  assert.equal(late.data.actualEndMin, 1160);

  // Clearing actual on a completed block re-fills from planned.
  const clearActual = await api('PUT', `/api/board/blocks/${secondId}`, { actualStartMin: null, actualEndMin: null });
  assert.equal(clearActual.data.actualStartMin, 1080);
  assert.equal(clearActual.data.actualEndMin, 1140);

  assert.equal((await api('PUT', `/api/board/blocks/${firstId}`, { startMin: 700, endMin: 640 })).status, 400);
  assert.equal((await api('PUT', `/api/board/blocks/${firstId}`, { actualStartMin: 555 })).status, 400);
  assert.equal((await api('PUT', '/api/board/blocks/99999', { completed: true })).status, 404);
  assert.equal((await api('PUT', '/api/board/blocks/abc', { completed: true })).status, 400);

  const day = await api('GET', `/api/board/day/${date}`);
  assert.equal(day.status, 200);
  assert.deepEqual(day.data.blocks.map((b: { id: number }) => b.id), [firstId, secondId]);
  // Schedule = 2/2 done; workout = 0 (no items, not a rest day); hydration = 0; screen = 0.
  assert.deepEqual(day.data.progress.schedule, { done: 2, total: 2, percent: 100, met: true });
  assert.equal(day.data.progress.overall, 25);

  // Un-completing lowers the schedule pillar; recorded actual times are preserved.
  const undone = await api('PUT', `/api/board/blocks/${secondId}`, { completed: false });
  assert.equal(undone.status, 200);
  assert.equal(undone.data.completed, false);
  assert.equal(undone.data.actualStartMin, 1080);
  const day2 = await api('GET', `/api/board/day/${date}`);
  assert.deepEqual(day2.data.progress.schedule, { done: 1, total: 2, percent: 50, met: false });

  // Empty schedule is not "met".
  assert.equal((await api('DELETE', `/api/board/blocks/${firstId}`)).status, 204);
  assert.equal((await api('DELETE', `/api/board/blocks/${secondId}`)).status, 204);
  assert.equal((await api('DELETE', `/api/board/blocks/${firstId}`)).status, 404);
  const empty = await api('GET', `/api/board/day/${date}`);
  assert.deepEqual(empty.data.progress.schedule, { done: 0, total: 0, percent: 0, met: false });
  assert.equal((await api('GET', '/api/board/day/nope')).status, 400);
  wipe();
});

test('board workout: items, ticking, rest days, weekly streak and week strip', async () => {
  wipe();
  const today = todayStr();
  const base = addDays(today, -14);
  const d2 = addDays(base, -2);
  const d3 = addDays(base, -3);
  const restWeekday = isoWeekdayOf(addDays(base, -1));

  const settingsRes = await api('PUT', '/api/board/settings', { restDays: [restWeekday] });
  assert.equal(settingsRes.status, 200);

  const invalidBodies = [
    { date: base, exercise: '', sets: 3, reps: 10, timeOfDay: '07:30' },
    { date: base, exercise: 'Push-ups', sets: 0, reps: 10, timeOfDay: '07:30' },
    { date: base, exercise: 'Push-ups', sets: 3, timeOfDay: '07:30' },
    { date: base, exercise: 'Push-ups', sets: 3, reps: 10, durationMin: 5, timeOfDay: '07:30' },
    { date: base, exercise: 'Push-ups', sets: 3, reps: 10, timeOfDay: '25:00' },
    { date: 'bad', exercise: 'Push-ups', sets: 3, reps: 10, timeOfDay: '07:30' },
  ];
  for (const bad of invalidBodies) {
    assert.equal((await api('POST', '/api/board/workout', bad)).status, 400, `expected 400 for ${JSON.stringify(bad)}`);
  }

  const pushups = await api('POST', '/api/board/workout', {
    date: d2,
    exercise: 'Push-ups',
    sets: 3,
    reps: 15,
    timeOfDay: '07:30',
  });
  assert.equal(pushups.status, 201);
  assert.equal(pushups.data.reps, 15);
  assert.equal(pushups.data.durationMin, null);
  assert.equal(pushups.data.completed, false);
  assert.equal(pushups.data.completedAt, null);

  const plank = await api('POST', '/api/board/workout', {
    date: base,
    exercise: 'Plank',
    sets: 3,
    durationMin: 1,
    timeOfDay: '18:00',
  });
  assert.equal(plank.status, 201);
  assert.equal(plank.data.reps, null);
  assert.equal(plank.data.durationMin, 1);

  const squat = await api('POST', '/api/board/workout', {
    date: base,
    exercise: 'Squat',
    sets: 4,
    reps: 10,
    timeOfDay: '06:00',
    completed: true,
  });
  assert.equal(squat.status, 201);
  assert.equal(squat.data.completed, true);
  assert.ok(squat.data.completedAt);

  // Tick off the push-ups.
  const ticked = await api('PUT', `/api/board/workout/${pushups.data.id}`, { completed: true });
  assert.equal(ticked.status, 200);
  assert.equal(ticked.data.completed, true);
  assert.ok(ticked.data.completedAt);

  // Streak on d2: d2 completed + d3 explicit rest; d4 has nothing -> 2.
  await api('PUT', `/api/board/workout/rest/${d3}`, { isRest: true });
  const dayD2 = await api('GET', `/api/board/day/${d2}`);
  assert.equal(dayD2.data.workout.streak, 2);
  assert.deepEqual(
    {
      done: dayD2.data.workout.completedCount,
      total: dayD2.data.workout.totalCount,
      percent: dayD2.data.progress.workout.percent,
      met: dayD2.data.progress.workout.met,
    },
    { done: 1, total: 1, percent: 100, met: true },
  );

  // A weekly rest weekday counts as a rest day automatically.
  const weeklyRest = await api('PUT', `/api/board/workout/rest/${addDays(base, -1)}`, { isRest: true });
  assert.equal(weeklyRest.status, 200);
  assert.equal(weeklyRest.data.weekdayRest, true);
  assert.equal(weeklyRest.data.isRest, true);

  const day = await api('GET', `/api/board/day/${base}`);
  assert.equal(day.status, 200);
  // Items ordered by time of day.
  assert.deepEqual(day.data.workout.items.map((i: { exercise: string }) => i.exercise), ['Squat', 'Plank']);
  assert.equal(day.data.workout.streak, 4); // base, base-1 (weekly rest), base-2 (done), base-3 (explicit rest)
  assert.deepEqual(day.data.progress.workout, { done: 1, total: 2, percent: 50, met: false });
  // Week strip: Monday-first 7 days containing base.
  assert.equal(day.data.workout.week.length, 7);
  day.data.workout.week.forEach((w: { weekday: number }, i: number) => assert.equal(w.weekday, i + 1));
  const strip: Record<string, any> = Object.fromEntries(day.data.workout.week.map((w: { date: string }) => [w.date, w]));
  assert.equal(strip[base].completedExercises, 1);
  assert.equal(strip[base].totalExercises, 2);
  assert.equal(strip[base].qualified, true);
  assert.equal(strip[d2].completedExercises, 1);
  assert.equal(strip[addDays(base, -1)].weekdayRest, true);
  assert.equal(strip[addDays(base, -1)].qualified, true);
  assert.equal(strip[d3].explicitRest, true);
  // Any other day in the strip is quiet and does not break or extend the streak.
  const quiet = day.data.workout.week.find(
    (w: { date: string }) => ![base, addDays(base, -1), d2, d3].includes(w.date),
  );
  assert.ok(quiet);
  assert.equal(quiet.qualified, false);
  assert.equal(quiet.isRest, false);

  // Edit: switching from duration to reps requires clearing the other measure.
  assert.equal((await api('PUT', `/api/board/workout/${plank.data.id}`, { reps: 20, durationMin: 2 })).status, 400);
  const edited = await api('PUT', `/api/board/workout/${plank.data.id}`, { exercise: 'Side plank', sets: 4, durationMin: 2, reps: null });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.exercise, 'Side plank');
  assert.equal(edited.data.sets, 4);
  assert.equal(edited.data.durationMin, 2);
  assert.equal(edited.data.reps, null);

  // Untick clears completedAt.
  const unticked = await api('PUT', `/api/board/workout/${squat.data.id}`, { completed: false });
  assert.equal(unticked.status, 200);
  assert.equal(unticked.data.completed, false);
  assert.equal(unticked.data.completedAt, null);

  // Rest toggle overrides the exercise ratio; switching off restores it.
  const restOn = await api('PUT', `/api/board/workout/rest/${base}`, { isRest: true });
  assert.equal(restOn.data.explicitRest, true);
  assert.equal(restOn.data.isRest, true);
  const restedDay = await api('GET', `/api/board/day/${base}`);
  assert.equal(restedDay.data.workout.isRest, true);
  assert.deepEqual(restedDay.data.progress.workout, { done: 0, total: 2, percent: 100, met: true });
  const restOff = await api('PUT', `/api/board/workout/rest/${base}`, { isRest: false });
  assert.equal(restOff.data.explicitRest, false);
  assert.equal(restOff.data.isRest, false);
  assert.equal((await api('GET', `/api/board/day/${base}`)).data.progress.workout.percent, 0);
  assert.equal((await api('PUT', `/api/board/workout/rest/${base}`, { isRest: 'yes' })).status, 400);
  assert.equal((await api('PUT', '/api/board/workout/rest/bad-date', { isRest: true })).status, 400);

  // Delete & missing ids.
  assert.equal((await api('DELETE', `/api/board/workout/${plank.data.id}`)).status, 204);
  assert.equal((await api('DELETE', `/api/board/workout/${plank.data.id}`)).status, 404);
  assert.equal((await api('PUT', '/api/board/workout/99999', { completed: true })).status, 404);
  assert.equal((await api('PUT', '/api/board/workout/abc', { completed: true })).status, 400);

  // Today grace: nothing logged yet today, but yesterday and the day before are rest days -> streak 2.
  wipe();
  await api('PUT', `/api/board/workout/rest/${addDays(today, -1)}`, { isRest: true });
  await api('PUT', `/api/board/workout/rest/${addDays(today, -2)}`, { isRest: true });
  const grace = await api('GET', `/api/board/day/${today}`);
  assert.equal(grace.data.workout.completedCount, 0);
  assert.equal(grace.data.workout.totalCount, 0);
  assert.equal(grace.data.workout.streak, 2);
  // A past day with nothing on it has no grace.
  const past = await api('GET', `/api/board/day/${addDays(today, -5)}`);
  assert.equal(past.data.workout.streak, 0);
  wipe();
});

test('board hydration: add, undo, clamping, goal and day isolation', async () => {
  wipe();
  const date = '2026-03-11';
  await api('PUT', '/api/board/settings', { hydrationTarget: 3, glassSizeMl: 400 });

  assert.equal((await api('POST', `/api/board/hydration/${date}`, { delta: 0 })).status, 400);
  assert.equal((await api('POST', `/api/board/hydration/${date}`, { delta: 2 })).status, 400);
  assert.equal((await api('POST', `/api/board/hydration/${date}`, { delta: '1' })).status, 400);
  assert.equal((await api('POST', '/api/board/hydration/not-a-date', { delta: 1 })).status, 400);

  for (const expected of [1, 2, 3]) {
    const res = await api('POST', `/api/board/hydration/${date}`, { delta: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.data.glasses, expected);
  }
  const met = await api('GET', `/api/board/day/${date}`);
  assert.deepEqual(met.data.hydration, {
    date,
    glasses: 3,
    target: 3,
    glassSizeMl: 400,
    totalMl: 1200,
    targetMl: 1200,
    percent: 100,
    met: true,
  });
  assert.deepEqual(met.data.progress.hydration, { done: 3, total: 3, percent: 100, met: true });
  // Schedule 0, workout 0, hydration 100, screen 0 -> overall 25.
  assert.equal(met.data.progress.overall, 25);

  const undone = await api('POST', `/api/board/hydration/${date}`, { delta: -1 });
  assert.equal(undone.data.glasses, 2);
  const partial = await api('GET', `/api/board/day/${date}`);
  assert.equal(partial.data.hydration.percent, 67);
  assert.equal(partial.data.hydration.met, false);

  // Undo never goes below zero.
  assert.equal((await api('POST', `/api/board/hydration/${date}`, { delta: -1 })).data.glasses, 1);
  assert.equal((await api('POST', `/api/board/hydration/${date}`, { delta: -1 })).data.glasses, 0);
  assert.equal((await api('POST', `/api/board/hydration/${date}`, { delta: -1 })).data.glasses, 0);

  // Going over the target keeps the ring full and reports real millilitres.
  for (let i = 0; i < 5; i += 1) await api('POST', `/api/board/hydration/${date}`, { delta: 1 });
  const over = await api('GET', `/api/board/day/${date}`);
  assert.equal(over.data.hydration.glasses, 5);
  assert.equal(over.data.hydration.percent, 100);
  assert.equal(over.data.hydration.totalMl, 2000);
  assert.equal(over.data.hydration.targetMl, 1200);
  assert.equal(over.data.hydration.met, true);

  // Per-date isolation.
  const other = await api('GET', '/api/board/day/2026-03-12');
  assert.equal(other.data.hydration.glasses, 0);
  assert.equal(other.data.hydration.percent, 0);
  assert.equal(other.data.hydration.met, false);
  wipe();
});

test('board screen time: manual logs, categories, totals, over-limit and focus source', async () => {
  wipe();
  const date = '2026-03-11';
  await api('PUT', '/api/board/settings', { screenLimitMin: 120 });

  const invalidBodies = [
    { date, category: 'work', minutes: 30 },
    { date, category: 'study', minutes: 0 },
    { date, category: 'study', minutes: -5 },
    { date, category: 'study', minutes: 1.5 },
    { date, category: 'study', minutes: '30' },
    { date, category: 'study', minutes: 30, source: 'device' },
    { date: 'nope', category: 'study', minutes: 30 },
  ];
  for (const bad of invalidBodies) {
    assert.equal((await api('POST', '/api/board/screen', bad)).status, 400, `expected 400 for ${JSON.stringify(bad)}`);
  }

  const studyManual = await api('POST', '/api/board/screen', { date, category: 'study', minutes: 60 });
  assert.equal(studyManual.status, 201);
  assert.equal(studyManual.data.source, 'manual');
  assert.equal(studyManual.data.minutes, 60);
  const studyFocus = await api('POST', '/api/board/screen', { date, category: 'study', minutes: 30, source: 'focus' });
  assert.equal(studyFocus.status, 201);
  assert.equal(studyFocus.data.source, 'focus');
  await api('POST', '/api/board/screen', { date, category: 'social', minutes: 20 });
  const ent = await api('POST', '/api/board/screen', { date, category: 'entertainment', minutes: 15 });

  const over = await api('GET', `/api/board/day/${date}`);
  assert.equal(over.data.screen.totalMinutes, 125);
  assert.deepEqual(over.data.screen.byCategory, { study: 90, social: 20, entertainment: 15 });
  assert.equal(over.data.screen.limitMinutes, 120);
  assert.equal(over.data.screen.overLimit, true);
  assert.equal(over.data.screen.met, false);
  assert.equal(over.data.screen.percentOfLimit, 104);
  assert.equal(over.data.screen.logs.length, 4);
  assert.equal(over.data.screen.logs[0].id, ent.data.id); // newest first
  assert.ok(over.data.screen.logs.some((l: { source: string }) => l.source === 'focus'));
  // Over the limit earns no screen pillar credit.
  assert.deepEqual(over.data.progress.screen, { done: 125, total: 120, percent: 0, met: false });

  // Removing the entertainment entry brings it back within the limit.
  assert.equal((await api('DELETE', `/api/board/screen/${ent.data.id}`)).status, 204);
  assert.equal((await api('DELETE', `/api/board/screen/${ent.data.id}`)).status, 404);
  assert.equal((await api('DELETE', '/api/board/screen/abc')).status, 400);
  const within = await api('GET', `/api/board/day/${date}`);
  assert.equal(within.data.screen.totalMinutes, 110);
  assert.equal(within.data.screen.overLimit, false);
  assert.equal(within.data.screen.met, true);
  assert.equal(within.data.screen.percentOfLimit, 92);
  assert.deepEqual(within.data.progress.screen, { done: 110, total: 120, percent: 100, met: true });

  // Exactly at the limit is within, not over.
  await api('POST', '/api/board/screen', { date: '2026-03-12', category: 'social', minutes: 120 });
  const exact = await api('GET', '/api/board/day/2026-03-12');
  assert.equal(exact.data.screen.overLimit, false);
  assert.equal(exact.data.screen.met, true);
  assert.equal(exact.data.screen.percentOfLimit, 100);

  // No logs: 0% and not met.
  const empty = await api('GET', '/api/board/day/2026-03-13');
  assert.equal(empty.data.screen.totalMinutes, 0);
  assert.equal(empty.data.screen.met, false);
  assert.equal(empty.data.screen.overLimit, false);
  assert.deepEqual(empty.data.progress.screen, { done: 0, total: 120, percent: 0, met: false });
  wipe();
});

test('board history: weekly and monthly zero-filled summaries from real data', async () => {
  wipe();
  const settings = await api('PUT', '/api/board/settings', { hydrationTarget: 4, screenLimitMin: 100, restDays: [2] });
  assert.equal(settings.status, 200);

  // 2026-03-11 is a Wednesday; its week runs Mon 2026-03-09 .. Sun 2026-03-15.
  for (let i = 0; i < 3; i += 1) await api('POST', '/api/board/hydration/2026-03-10', { delta: 1 });
  for (let i = 0; i < 4; i += 1) await api('POST', '/api/board/hydration/2026-03-11', { delta: 1 });
  await api('POST', '/api/board/screen', { date: '2026-03-10', category: 'study', minutes: 40 });
  await api('POST', '/api/board/screen', { date: '2026-03-10', category: 'social', minutes: 20 });
  await api('POST', '/api/board/screen', { date: '2026-03-11', category: 'entertainment', minutes: 150 });
  await api('POST', '/api/board/workout', { date: '2026-03-11', exercise: 'Push-ups', sets: 3, reps: 10, timeOfDay: '07:30', completed: true });
  await api('POST', '/api/board/workout', { date: '2026-03-11', exercise: 'Plank', sets: 3, durationMin: 1, timeOfDay: '18:00' });
  await api('PUT', '/api/board/workout/rest/2026-03-12', { isRest: true });

  const res = await api('GET', '/api/board/history?date=2026-03-11');
  assert.equal(res.status, 200);
  const h = res.data;
  assert.deepEqual(h.settings, { hydrationTarget: 4, glassSizeMl: 250, screenLimitMin: 100, restDays: [2] });
  assert.equal(h.week.from, '2026-03-09');
  assert.equal(h.week.to, '2026-03-15');
  assert.equal(h.week.days.length, 7);
  assert.deepEqual(
    h.week.days.map((d: { date: string }) => d.date),
    ['2026-03-09', '2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14', '2026-03-15'],
  );
  // Tuesday is a weekly rest day (restDays: [2]).
  assert.deepEqual(h.week.days[1], {
    date: '2026-03-10',
    workoutsCompleted: 0,
    workoutTotal: 0,
    restDay: true,
    waterGlasses: 3,
    screenMinutes: 60,
    screenByCategory: { study: 40, social: 20, entertainment: 0 },
  });
  assert.deepEqual(h.week.days[2], {
    date: '2026-03-11',
    workoutsCompleted: 1,
    workoutTotal: 2,
    restDay: false,
    waterGlasses: 4,
    screenMinutes: 150,
    screenByCategory: { study: 0, social: 0, entertainment: 150 },
  });
  // Explicit rest on Thursday; other days are zero-filled.
  assert.equal(h.week.days[3].restDay, true);
  assert.deepEqual(h.week.days[0], {
    date: '2026-03-09',
    workoutsCompleted: 0,
    workoutTotal: 0,
    restDay: false,
    waterGlasses: 0,
    screenMinutes: 0,
    screenByCategory: { study: 0, social: 0, entertainment: 0 },
  });
  assert.equal(h.week.days[6].date, '2026-03-15');

  assert.equal(h.month.from, '2026-03-01');
  assert.equal(h.month.to, '2026-03-31');
  assert.equal(h.month.days.length, 31);
  assert.equal(h.month.days[0].date, '2026-03-01');
  assert.equal(h.month.days[9].waterGlasses, 3);
  assert.equal(h.month.days[10].screenMinutes, 150);
  assert.equal(h.month.days[10].screenByCategory.entertainment, 150);
  assert.equal(h.month.days[20].waterGlasses, 0);

  // Week can span a month boundary; month stays the selected date's month.
  const first = await api('GET', '/api/board/history?date=2026-03-01');
  assert.equal(first.data.week.from, '2026-02-23');
  assert.equal(first.data.week.to, '2026-03-01');
  assert.equal(first.data.week.days.length, 7);
  assert.equal(first.data.month.from, '2026-03-01');

  // Leap-year February has 29 days.
  const leap = await api('GET', '/api/board/history?date=2028-02-15');
  assert.equal(leap.data.month.days.length, 29);

  // Defaults to today; rejects invalid dates.
  const todayHistory = await api('GET', '/api/board/history');
  assert.equal(todayHistory.status, 200);
  assert.equal(todayHistory.data.week.days.length, 7);
  assert.equal(
    todayHistory.data.month.days.length,
    daysInMonth(Number(todayStr().slice(0, 4)), Number(todayStr().slice(5, 7))),
  );
  assert.equal((await api('GET', '/api/board/history?date=2026-02-31')).status, 400);
  wipe();
});

test('board data is cleared by reset while board settings survive', async () => {
  wipe();
  await api('PUT', '/api/board/settings', { hydrationTarget: 9, glassSizeMl: 300, screenLimitMin: 90, restDays: [6] });
  await api('POST', '/api/board/blocks', {
    date: '2026-03-11',
    title: 'Read',
    category: 'study',
    startMin: 600,
    endMin: 660,
    completed: true,
  });
  await api('POST', '/api/board/workout', {
    date: '2026-03-11',
    exercise: 'Squat',
    sets: 3,
    reps: 10,
    timeOfDay: '07:30',
    completed: true,
  });
  await api('PUT', '/api/board/workout/rest/2026-03-12', { isRest: true });
  await api('POST', '/api/board/hydration/2026-03-11', { delta: 1 });
  await api('POST', '/api/board/screen', { date: '2026-03-11', category: 'social', minutes: 30 });

  const reset = await api('POST', '/api/settings/reset', { confirm: true });
  assert.equal(reset.status, 200);
  const day = await api('GET', '/api/board/day/2026-03-11');
  assert.equal(day.data.blocks.length, 0);
  assert.equal(day.data.workout.items.length, 0);
  assert.equal(day.data.workout.explicitRest, false);
  assert.equal(day.data.hydration.glasses, 0);
  assert.equal(day.data.screen.logs.length, 0);
  assert.equal(day.data.progress.overall, 0);
  const restDay = await api('GET', '/api/board/day/2026-03-12');
  assert.equal(restDay.data.workout.explicitRest, false);
  assert.deepEqual((await api('GET', '/api/board/settings')).data, {
    hydrationTarget: 9,
    glassSizeMl: 300,
    screenLimitMin: 90,
    restDays: [6],
  });
  wipe();
});

test('daily note: template includes real board data and rest days', async () => {
  wipe();
  const date = todayStr();
  await api('PUT', '/api/board/settings', { hydrationTarget: 4, glassSizeMl: 300, screenLimitMin: 100 });

  const doneBlock = await api('POST', '/api/board/blocks', {
    date,
    title: 'Deep work',
    category: 'focus',
    startMin: 540,
    endMin: 630,
  });
  await api('PUT', `/api/board/blocks/${doneBlock.data.id}`, { completed: true });
  await api('POST', '/api/board/blocks', { date, title: 'Gym session', category: 'workout', startMin: 1080, endMin: 1140 });
  await api('POST', '/api/board/workout', {
    date,
    exercise: 'Push-ups',
    sets: 3,
    reps: 15,
    timeOfDay: '07:30',
    completed: true,
  });
  for (let i = 0; i < 3; i += 1) await api('POST', `/api/board/hydration/${date}`, { delta: 1 });
  await api('POST', '/api/board/screen', { date, category: 'study', minutes: 40 });
  await api('POST', '/api/board/screen', { date, category: 'social', minutes: 20 });

  const gen = await api('POST', '/api/notes/generate', { date });
  assert.equal(gen.status, 200);
  assert.equal(gen.data.source, 'template');
  const content: string = gen.data.content;
  const board = content.split('## Daily Goal Board')[1].split('## Suggested order')[0];
  assert.ok(board.includes('- **Schedule:** 1 of 2 time blocks done (50%).'));
  assert.ok(board.includes('09:00–10:30 Deep work (focus) — done; actual 09:00–10:30'));
  assert.ok(board.includes('18:00–19:00 Gym session (workout) — not done'));
  assert.ok(board.includes('- **Workout:** 1 of 1 exercises done (100%) — 1-day streak.'));
  assert.ok(board.includes('Push-ups — 3 × 15 reps at 07:30 — done'));
  assert.ok(board.includes('- **Hydration:** 3 of 4 glasses (900 of 1200 ml) — goal not met.'));
  assert.ok(
    board.includes('- **Screen time:** 60 of 100 min (within the limit; study 40 min, social 20 min, entertainment 0 min).'),
  );
  // (50 + 100 + 75 + 100) / 4 = 81.25 -> 81.
  assert.ok(
    board.includes('- **Overall day completion:** 81% (schedule 50%, workout 100%, hydration 75%, screen time 100%).'),
  );

  // Screen time over the limit is called out with the real overage.
  await api('POST', '/api/board/screen', { date, category: 'entertainment', minutes: 80 });
  const overGen = await api('POST', '/api/notes/generate', { date });
  assert.ok(overGen.data.content.includes('140 of 100 min (over the limit by 40 min;'));

  // A rest day is reported as a rest day and still shows the streak.
  const restDate = addDays(date, -6);
  await api('PUT', `/api/board/workout/rest/${restDate}`, { isRest: true });
  const restGen = await api('POST', '/api/notes/generate', { date: restDate });
  const restBoard = restGen.data.content.split('## Daily Goal Board')[1].split('## Suggested order')[0];
  assert.ok(restBoard.includes('- **Workout:** Rest day (explicit rest day) — 1-day streak.'));
  assert.ok(restBoard.includes('no time blocks planned'));
  assert.ok(restBoard.includes('0 of 4 glasses (0 of 1200 ml) — goal not met.'));
  assert.ok(restBoard.includes('no screen time logged (limit 100 min; study 0 min, social 0 min, entertainment 0 min).'));
  assert.ok(
    restBoard.includes('- **Overall day completion:** 25% (schedule 0%, workout 100%, hydration 0%, screen time 0%).'),
  );
  wipe();
});

test('daily note: AI prompt carries board data and responses without the board section fall back', async () => {
  wipe();
  const date = todayStr();
  await api('PUT', '/api/board/settings', { hydrationTarget: 4, glassSizeMl: 250 });
  for (let i = 0; i < 2; i += 1) await api('POST', `/api/board/hydration/${date}`, { delta: 1 });
  await api('POST', '/api/board/workout', {
    date,
    exercise: 'Squat',
    sets: 3,
    reps: 10,
    timeOfDay: '07:30',
    completed: true,
  });

  const realFetch = globalThis.fetch;
  const chatBodies: string[] = [];
  let includeBoard = true;
  const prevEnabled = process.env.AI_ENABLED;
  process.env.AI_ENABLED = 'true';
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    if (!url.startsWith('http://localhost:11434')) return realFetch(input as RequestInfo, init);
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url.endsWith('/api/tags')) return json({ models: [{ name: 'llama3.2:latest' }] });
    if (url.endsWith('/api/chat')) {
      chatBodies.push(String(init?.body ?? ''));
      const lines = [
        '# Daily Vision — AI edition',
        '',
        '## Top 3 priorities',
        'No pending tasks today.',
        '',
        '## Pending tasks',
        'Nothing pending.',
        '',
        '## Completed',
        'No tasks completed.',
        '',
        ...(includeBoard ? ['## Daily Goal Board', '- Hydration: 2 of 4 glasses.', ''] : []),
        '## Suggested order',
        'Nothing to order.',
        '',
        '## Motivation',
        'Keep the streak alive.',
      ];
      return json({ message: { content: lines.join('\n') } });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;

  try {
    includeBoard = true;
    const good = await api('POST', '/api/notes/generate', { date });
    assert.equal(good.status, 200);
    assert.equal(good.data.source, 'ai');
    assert.equal(good.data.model, 'llama3.2');
    const promptBody = chatBodies[chatBodies.length - 1];
    assert.ok(promptBody.includes('Daily Goal Board data for this date'));
    assert.ok(promptBody.includes('2 of 4 glasses (500 of 1000 ml)'));
    assert.ok(promptBody.includes('Squat — 3 × 10 reps at 07:30 — done'));
    assert.ok(promptBody.includes('## Daily Goal Board'));
    assert.ok(promptBody.includes('## Top 3 priorities'));

    // An AI response that skips the Daily Goal Board section is rejected -> template fallback.
    includeBoard = false;
    const bad = await api('POST', '/api/notes/generate', { date });
    assert.equal(bad.status, 200);
    assert.equal(bad.data.source, 'template');
    assert.match(bad.data.warning, /incomplete/i);
    assert.ok(bad.data.content.includes('## Daily Goal Board'));
    assert.ok(bad.data.content.includes('- **Hydration:** 2 of 4 glasses (500 of 1000 ml) — goal not met.'));
  } finally {
    globalThis.fetch = realFetch;
    process.env.AI_ENABLED = prevEnabled;
  }
  wipe();
});
