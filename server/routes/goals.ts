import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  CATEGORIES,
  GOAL_IMAGE_PRESETS,
  getGoal,
  getSettings,
  type Category,
  type Goal,
} from '../db.js';
import { isValidDateStr, lastDayOfMonthStr, nowLocalIso } from '../dates.js';
import { goalsWithProgress, type GoalWithProgress } from '../stats.js';
import { asPositiveInt, asString, badRequest, notFound, parseId } from '../validation.js';

function parseCategory(value: unknown, fallback: Category): Category {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string' || !CATEGORIES.includes(value as Category)) {
    throw badRequest(`Category must be one of: ${CATEGORIES.join(', ')}.`);
  }
  return value as Category;
}

function parseImage(value: unknown, fallback: string): string {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') throw badRequest('Image must be a preset, URL or uploaded image.');
  const v = value.trim();
  if ((GOAL_IMAGE_PRESETS as readonly string[]).includes(v)) return v;
  if (/^https?:\/\/\S+$/i.test(v) && v.length <= 2000) return v;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(v) && v.length <= 3_000_000) return v;
  throw badRequest('Image must be a built-in preset, an http(s) URL, or an uploaded PNG/JPG/WebP/GIF.');
}

function parseYear(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n < 2000 || n > 2100) throw badRequest('Year must be a whole number between 2000 and 2100.');
  return n;
}

function parseMonth(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 12) throw badRequest('Month must be a whole number from 1 to 12.');
  return n;
}

function parseTargetDate(value: unknown, fallback: string | null): string | null {
  if (value === undefined) return fallback;
  if (value === null || value === '') return null;
  if (!isValidDateStr(value)) throw badRequest('Target date must be a valid date (YYYY-MM-DD).');
  return value;
}

export function goalsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (req, res) => {
    let goals = goalsWithProgress(db);
    const { type, year, month, parentId } = req.query;
    if (type === 'annual' || type === 'monthly') goals = goals.filter((g) => g.type === type);
    if (typeof year === 'string' && /^\d{4}$/.test(year)) goals = goals.filter((g) => g.year === Number(year));
    if (typeof month === 'string' && /^\d{1,2}$/.test(month)) goals = goals.filter((g) => g.month === Number(month));
    if (typeof parentId === 'string' && /^\d+$/.test(parentId)) goals = goals.filter((g) => g.parentId === Number(parentId));
    res.json(goals);
  });

  router.get('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const goal = goalsWithProgress(db).find((g) => g.id === id);
    if (!goal) throw notFound('Goal not found.');
    res.json(goal);
  });

  router.post('/', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const type = body.type === 'monthly' ? 'monthly' : 'annual';
    const title = asString(body.title, 'Title', { required: true, max: 140 });
    const description = asString(body.description, 'Description', { max: 2000 });
    const ts = nowLocalIso();

    if (type === 'annual') {
      const year = parseYear(body.year ?? getSettings(db).activeYear, getSettings(db).activeYear);
      const category = parseCategory(body.category, 'Personal');
      const image = parseImage(body.image, 'flame');
      const targetDate = parseTargetDate(body.targetDate, lastDayOfMonthStr(year, 12));
      const result = db
        .prepare(
          `INSERT INTO goals (title, description, category, type, parent_id, year, month, target_date, image, created_at, updated_at)
           VALUES (?, ?, ?, 'annual', NULL, ?, NULL, ?, ?, ?, ?)`,
        )
        .run(title, description, category, year, targetDate, image, ts, ts);
      res.status(201).json(getGoalWithProgress(db, Number(result.lastInsertRowid)));
      return;
    }

    // Monthly milestone: must belong to an annual goal and inherit its year/category.
    const parentId = asPositiveInt(body.parentId, 'Annual goal');
    const parent = getGoal(db, parentId);
    if (!parent) throw badRequest('The linked annual goal does not exist.');
    if (parent.type !== 'annual') throw badRequest('Monthly goals can only be linked to an annual goal.');
    const month = parseMonth(body.month);
    const image = parseImage(body.image, parent.image);
    const targetDate = parseTargetDate(body.targetDate, lastDayOfMonthStr(parent.year, month));
    const result = db
      .prepare(
        `INSERT INTO goals (title, description, category, type, parent_id, year, month, target_date, image, created_at, updated_at)
         VALUES (?, ?, ?, 'monthly', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(title, description, parent.category, parentId, parent.year, month, targetDate, image, ts, ts);
    res.status(201).json(getGoalWithProgress(db, Number(result.lastInsertRowid)));
  });

  router.put('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const existing = getGoal(db, id);
    if (!existing) throw notFound('Goal not found.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.type !== undefined && body.type !== existing.type) throw badRequest('Goal type cannot be changed.');
    const title = body.title !== undefined ? asString(body.title, 'Title', { required: true, max: 140 }) : existing.title;
    const description =
      body.description !== undefined ? asString(body.description, 'Description', { max: 2000 }) : existing.description;
    const ts = nowLocalIso();

    if (existing.type === 'annual') {
      const year = body.year !== undefined ? parseYear(body.year, existing.year) : existing.year;
      const category = body.category !== undefined ? parseCategory(body.category, existing.category) : existing.category;
      const image = body.image !== undefined ? parseImage(body.image, existing.image) : existing.image;
      const targetDate = parseTargetDate(body.targetDate, existing.targetDate);
      db.exec('BEGIN');
      try {
        db.prepare(
          `UPDATE goals SET title = ?, description = ?, category = ?, year = ?, target_date = ?, image = ?, updated_at = ? WHERE id = ?`,
        ).run(title, description, category, year, targetDate, image, ts, id);
        if (year !== existing.year) {
          db.prepare('UPDATE goals SET year = ?, updated_at = ? WHERE parent_id = ?').run(year, ts, id);
        }
        // Monthly milestones inherit their annual goal's category, so keep them in sync.
        if (category !== existing.category) {
          db.prepare('UPDATE goals SET category = ?, updated_at = ? WHERE parent_id = ?').run(category, ts, id);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      res.json(getGoalWithProgress(db, id));
      return;
    }

    // Monthly goal
    const parentId = body.parentId !== undefined ? asPositiveInt(body.parentId, 'Annual goal') : existing.parentId;
    if (parentId === null) throw badRequest('A monthly goal needs an annual goal.');
    const parent = getGoal(db, parentId);
    if (!parent) throw badRequest('The linked annual goal does not exist.');
    if (parent.type !== 'annual') throw badRequest('Monthly goals can only be linked to an annual goal.');
    const parentChanged = parentId !== existing.parentId;
    const month = body.month !== undefined ? parseMonth(body.month) : (existing.month as number);
    const image =
      body.image !== undefined
        ? parseImage(body.image, parent.image)
        : parentChanged
          ? parent.image
          : existing.image;
    const defaultTarget = lastDayOfMonthStr(parent.year, month);
    const targetDate = parseTargetDate(body.targetDate, existing.targetDate ?? defaultTarget);
    db.prepare(
      `UPDATE goals SET title = ?, description = ?, category = ?, parent_id = ?, year = ?, month = ?, target_date = ?, image = ?, updated_at = ? WHERE id = ?`,
    ).run(title, description, parent.category, parentId, parent.year, month, targetDate, image, ts, id);
    res.json(getGoalWithProgress(db, id));
  });

  router.delete('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const existing = getGoal(db, id);
    if (!existing) throw notFound('Goal not found.');
    db.prepare('DELETE FROM goals WHERE id = ?').run(id);
    res.status(204).end();
  });

  return router;
}

function getGoalWithProgress(db: DatabaseSync, id: number): GoalWithProgress {
  const goal = goalsWithProgress(db).find((g) => g.id === id);
  if (!goal) throw notFound('Goal not found.');
  return goal;
}

export type { Goal };
