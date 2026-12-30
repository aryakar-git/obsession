import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  PRIORITIES,
  REPEATS,
  getGoal,
  insertTaskRow,
  listTasks,
  type Priority,
  type RepeatOption,
} from '../db.js';
import { isValidDateStr, lastDayOfMonthStr, nowLocalIso } from '../dates.js';
import { checkAiStatus, suggestGoalPlan, type PlanMilestone, type PlanTask } from '../ai.js';
import { goalsWithProgress } from '../stats.js';
import { asPositiveInt, asString, badRequest, notFound } from '../validation.js';

function parseMonthValue(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 12) throw badRequest('Milestone month must be a whole number from 1 to 12.');
  return n;
}

function parsePriorityValue(value: unknown): Priority {
  if (value === undefined || value === null || value === '') return 'medium';
  if (typeof value !== 'string' || !PRIORITIES.includes(value as Priority)) {
    throw badRequest('Priority must be high, medium or low.');
  }
  return value as Priority;
}

function parseRepeatValue(value: unknown): RepeatOption {
  if (value === undefined || value === null || value === '') return 'none';
  if (typeof value !== 'string' || !REPEATS.includes(value as RepeatOption)) {
    throw badRequest('Repeat must be none, daily, weekly or monthly.');
  }
  return value as RepeatOption;
}

export function aiRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/status', async (_req, res) => {
    res.json(await checkAiStatus());
  });

  // AI goal helper: suggest monthly milestones and tasks for an annual goal (not saved).
  router.post('/goal-plan', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const goalId = asPositiveInt(body.goalId, 'Goal');
    const goal = getGoal(db, goalId);
    if (!goal) throw notFound('Goal not found.');
    if (goal.type !== 'annual') throw badRequest('The goal helper works on annual goals. Pick the annual goal you want to break down.');
    const plan = await suggestGoalPlan({
      id: goal.id,
      title: goal.title,
      description: goal.description,
      category: goal.category,
      year: goal.year,
      targetDate: goal.targetDate,
    });
    res.json(plan);
  });

  // Save only what the user approved in the goal helper.
  router.post('/goal-plan/apply', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const annualGoalId = asPositiveInt(body.annualGoalId, 'Annual goal');
    const annual = getGoal(db, annualGoalId);
    if (!annual) throw notFound('Annual goal not found.');
    if (annual.type !== 'annual') throw badRequest('Approved plans can only be saved to an annual goal.');

    const rawMilestones = Array.isArray(body.milestones) ? body.milestones : [];
    const rawTasks = Array.isArray(body.tasks) ? body.tasks : [];
    if (rawMilestones.length > 24) throw badRequest('Too many milestones (24 maximum).');
    if (rawTasks.length > 60) throw badRequest('Too many tasks (60 maximum).');
    if (rawMilestones.length === 0 && rawTasks.length === 0) {
      throw badRequest('Approve at least one milestone or task before saving.');
    }

    const milestones: PlanMilestone[] = rawMilestones.map((item, idx) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      const title = asString(rec.title, `Milestone ${idx + 1} title`, { required: true, max: 140 });
      const description = asString(rec.description, `Milestone ${idx + 1} description`, { max: 2000 });
      const month = parseMonthValue(rec.month);
      let targetDate = lastDayOfMonthStr(annual.year, month);
      if (rec.targetDate !== undefined && rec.targetDate !== null && rec.targetDate !== '') {
        if (!isValidDateStr(rec.targetDate)) throw badRequest(`Milestone ${idx + 1} targetDate is not a valid date.`);
        targetDate = rec.targetDate;
      }
      return { title, description, month, targetDate };
    });

    const tasks: PlanTask[] = rawTasks.map((item, idx) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      const title = asString(rec.title, `Task ${idx + 1} title`, { required: true, max: 180 });
      const priority = parsePriorityValue(rec.priority);
      const repeat = parseRepeatValue(rec.repeat);
      let dueDate: string | null = null;
      if (rec.dueDate !== undefined && rec.dueDate !== null && rec.dueDate !== '') {
        if (!isValidDateStr(rec.dueDate)) throw badRequest(`Task ${idx + 1} dueDate is not a valid date.`);
        dueDate = rec.dueDate;
      }
      let milestoneIndex: number | null = null;
      if (rec.milestoneIndex !== undefined && rec.milestoneIndex !== null && rec.milestoneIndex !== '') {
        const mi = Number(rec.milestoneIndex);
        if (!Number.isInteger(mi) || mi < 0 || mi >= milestones.length) {
          throw badRequest(`Task ${idx + 1} refers to a milestone that was not approved.`);
        }
        milestoneIndex = mi;
      }
      return { title, priority, repeat, dueDate, milestoneIndex };
    });

    const ts = nowLocalIso();
    const createdMilestoneIds: number[] = [];
    const createdTaskIds: number[] = [];

    db.exec('BEGIN');
    try {
      const insertMilestone = db.prepare(
        `INSERT INTO goals (title, description, category, type, parent_id, year, month, target_date, image, created_at, updated_at)
         VALUES (?, ?, ?, 'monthly', ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const m of milestones) {
        const r = insertMilestone.run(
          m.title,
          m.description,
          annual.category,
          annual.id,
          annual.year,
          m.month,
          m.targetDate,
          annual.image,
          ts,
          ts,
        );
        createdMilestoneIds.push(Number(r.lastInsertRowid));
      }
      for (const t of tasks) {
        const goalId = t.milestoneIndex !== null ? createdMilestoneIds[t.milestoneIndex] : annual.id;
        const id = insertTaskRow(db, {
          title: t.title,
          goalId,
          priority: t.priority,
          dueDate: t.dueDate,
          repeat: t.repeat,
          completed: false,
          createdAt: ts,
        });
        createdTaskIds.push(id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const milestonesById = new Map(goalsWithProgress(db).map((g) => [g.id, g]));
    const tasksById = new Map(listTasks(db).map((t) => [t.id, t]));
    res.status(201).json({
      milestonesCreated: createdMilestoneIds.length,
      tasksCreated: createdTaskIds.length,
      milestones: createdMilestoneIds.map((id) => milestonesById.get(id)).filter(Boolean),
      tasks: createdTaskIds.map((id) => tasksById.get(id)).filter(Boolean),
    });
  });

  return router;
}
