import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  PRIORITIES,
  REPEATS,
  getGoal,
  getTask,
  insertTaskRow,
  listTasks,
  mapTask,
  type Priority,
  type RepeatOption,
  type Task,
} from '../db.js';
import { isValidDateStr, nextRepeatDueDate, nowLocalIso, todayStr } from '../dates.js';
import { asPositiveInt, asString, badRequest, notFound, parseId } from '../validation.js';

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if (!a.completed) {
      if (a.dueDate !== b.dueDate) {
        if (a.dueDate === null) return 1;
        if (b.dueDate === null) return -1;
        return a.dueDate < b.dueDate ? -1 : 1;
      }
      const pr = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pr !== 0) return pr;
      return a.id - b.id;
    }
    const ac = a.completedAt ?? '';
    const bc = b.completedAt ?? '';
    if (ac !== bc) return ac < bc ? 1 : -1;
    return b.id - a.id;
  });
}

interface TaskInput {
  title: string;
  goalId: number | null;
  priority: Priority;
  dueDate: string | null;
  repeat: RepeatOption;
}

function parseTaskFields(
  db: DatabaseSync,
  body: Record<string, unknown>,
  existing?: Task,
): TaskInput {
  const title =
    body.title !== undefined
      ? asString(body.title, 'Title', { required: true, max: 180 })
      : existing?.title ?? '';
  if (!title) throw badRequest('Title is required.');

  let goalId: number | null = existing?.goalId ?? null;
  if (body.goalId !== undefined) {
    if (body.goalId === null || body.goalId === '') {
      goalId = null;
    } else {
      const id = asPositiveInt(body.goalId, 'Goal');
      if (!getGoal(db, id)) throw badRequest('The linked goal does not exist.');
      goalId = id;
    }
  }

  let priority: Priority = existing?.priority ?? 'medium';
  if (body.priority !== undefined) {
    if (typeof body.priority !== 'string' || !PRIORITIES.includes(body.priority as Priority)) {
      throw badRequest('Priority must be high, medium or low.');
    }
    priority = body.priority as Priority;
  }

  let dueDate: string | null = existing?.dueDate ?? null;
  if (body.dueDate !== undefined) {
    if (body.dueDate === null || body.dueDate === '') {
      dueDate = null;
    } else if (isValidDateStr(body.dueDate)) {
      dueDate = body.dueDate;
    } else {
      throw badRequest('Due date must be a valid date (YYYY-MM-DD).');
    }
  }

  let repeat: RepeatOption = existing?.repeat ?? 'none';
  if (body.repeat !== undefined) {
    if (typeof body.repeat !== 'string' || !REPEATS.includes(body.repeat as RepeatOption)) {
      throw badRequest('Repeat must be none, daily, weekly or monthly.');
    }
    repeat = body.repeat as RepeatOption;
  }

  return { title, goalId, priority, dueDate, repeat };
}

export function tasksRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (req, res) => {
    let tasks = listTasks(db);
    const { status, goalId, priority, year, month, from, to, q } = req.query;

    if (status === 'pending' || status === 'completed') {
      tasks = tasks.filter((t) => (status === 'completed' ? t.completed : !t.completed));
    }
    if (goalId !== undefined && goalId !== '') {
      const gid = Number(goalId);
      tasks = tasks.filter((t) => t.goalId === gid);
    }
    if (typeof priority === 'string' && priority) {
      tasks = tasks.filter((t) => t.priority === priority);
    }
    if (typeof year === 'string' && /^\d{4}$/.test(year)) {
      tasks = tasks.filter((t) => t.dueDate?.startsWith(`${year}-`) || t.completedAt?.startsWith(`${year}-`));
    }
    if (typeof year === 'string' && typeof month === 'string' && /^\d{4}$/.test(year) && /^\d{1,2}$/.test(month)) {
      const prefix = `${year}-${String(Number(month)).padStart(2, '0')}`;
      tasks = tasks.filter((t) => t.dueDate?.startsWith(prefix));
    }
    if (typeof from === 'string' && isValidDateStr(from)) {
      tasks = tasks.filter((t) => t.dueDate !== null && t.dueDate >= from);
    }
    if (typeof to === 'string' && isValidDateStr(to)) {
      tasks = tasks.filter((t) => t.dueDate !== null && t.dueDate <= to);
    }
    if (typeof q === 'string' && q.trim()) {
      const needle = q.trim().toLowerCase();
      tasks = tasks.filter((t) => t.title.toLowerCase().includes(needle));
    }

    res.json(sortTasks(tasks));
  });

  router.post('/', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const input = parseTaskFields(db, body);
    const ts = nowLocalIso();
    const id = insertTaskRow(db, {
      title: input.title,
      goalId: input.goalId,
      priority: input.priority,
      dueDate: input.dueDate,
      repeat: input.repeat,
      completed: false,
      createdAt: ts,
    });
    res.status(201).json(getTask(db, id));
  });

  router.put('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const existing = getTask(db, id);
    if (!existing) throw notFound('Task not found.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const input = parseTaskFields(db, body, existing);
    const ts = nowLocalIso();
    db.prepare(
      `UPDATE tasks SET title = ?, goal_id = ?, priority = ?, due_date = ?, repeat = ?, updated_at = ? WHERE id = ?`,
    ).run(input.title, input.goalId, input.priority, input.dueDate, input.repeat, ts, id);
    res.json(getTask(db, id));
  });

  router.post('/:id/toggle', (req, res) => {
    const id = parseId(req.params.id);
    const existing = getTask(db, id);
    if (!existing) throw notFound('Task not found.');

    const ts = nowLocalIso();

    if (!existing.completed) {
      db.prepare('UPDATE tasks SET completed = 1, completed_at = ?, updated_at = ? WHERE id = ?').run(ts, ts, id);

      let spawned: Task | null = null;
      if (existing.repeat !== 'none') {
        const nextDue = nextRepeatDueDate(existing.dueDate, existing.repeat, todayStr());
        const spawnedId = insertTaskRow(db, {
          title: existing.title,
          goalId: existing.goalId,
          priority: existing.priority,
          dueDate: nextDue,
          repeat: existing.repeat,
          completed: false,
          spawnedFrom: existing.id,
          createdAt: ts,
        });
        spawned = getTask(db, spawnedId);
      }

      res.json({ task: getTask(db, id), spawned, removedSpawnedIds: [] });
      return;
    }

    // Un-completing: restore to pending and remove the pending next occurrence it spawned.
    db.prepare('UPDATE tasks SET completed = 0, completed_at = NULL, updated_at = ? WHERE id = ?').run(ts, id);
    const pendingChildren = db
      .prepare('SELECT id FROM tasks WHERE spawned_from = ? AND completed = 0')
      .all(id) as { id: number }[];
    const removedSpawnedIds = pendingChildren.map((r) => Number(r.id));
    if (removedSpawnedIds.length > 0) {
      db.prepare('DELETE FROM tasks WHERE spawned_from = ? AND completed = 0').run(id);
    }
    res.json({ task: getTask(db, id), spawned: null, removedSpawnedIds });
  });

  router.delete('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const existing = getTask(db, id);
    if (!existing) throw notFound('Task not found.');
    db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    res.status(204).end();
  });

  return router;
}

export type { Task };
export { mapTask, sortTasks };
