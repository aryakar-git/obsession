import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  BLOCK_CATEGORIES,
  BOARD_SETTING_LIMITS,
  SCREEN_CATEGORIES,
  addHydrationGlass,
  getBlock,
  getBoardDay,
  getBoardHistory,
  getBoardSettings,
  getScreenLog,
  getWorkoutItem,
  isExplicitRestDay,
  isoWeekday,
  saveBoardSettings,
  setExplicitRestDay,
  type BlockCategory,
  type BoardSettings,
  type ScreenCategory,
  type ScreenSource,
  type TimeBlock,
  type WorkoutItem,
} from '../board.js';
import { isValidDateStr, nowLocalIso, todayStr } from '../dates.js';
import { asString, badRequest, notFound, parseId } from '../validation.js';

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function requireDate(value: unknown, field = 'Date'): string {
  if (!isValidDateStr(value)) throw badRequest(`${field} must be a valid date (YYYY-MM-DD).`);
  return value;
}

function intInRange(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw badRequest(`${field} must be a whole number between ${min} and ${max}.`);
  }
  return value;
}

function requireBool(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw badRequest(`${field} must be true or false.`);
  return value;
}

function optionalBool(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return requireBool(value, field);
}

// ---------------------------------------------------------------------------
// Time blocks
// ---------------------------------------------------------------------------

interface BlockFields {
  title: string;
  category: BlockCategory;
  startMin: number;
  endMin: number;
  actualStartMin: number | null;
  actualEndMin: number | null;
  completed: boolean;
}

function parseBlockFields(body: Record<string, unknown>, existing?: TimeBlock): BlockFields {
  const title =
    body.title !== undefined
      ? asString(body.title, 'Title', { required: true, max: 80 })
      : existing?.title ?? '';
  if (!title) throw badRequest('Title is required.');

  let category: BlockCategory = existing?.category ?? 'other';
  if (body.category !== undefined) {
    if (typeof body.category !== 'string' || !BLOCK_CATEGORIES.includes(body.category as BlockCategory)) {
      throw badRequest(`Category must be one of: ${BLOCK_CATEGORIES.join(', ')}.`);
    }
    category = body.category as BlockCategory;
  }

  let startMin = existing?.startMin ?? 9 * 60;
  if (body.startMin !== undefined) startMin = intInRange(body.startMin, 'Start time', 0, 1439);
  let endMin = existing?.endMin ?? 10 * 60;
  if (body.endMin !== undefined) endMin = intInRange(body.endMin, 'End time', 1, 1440);
  if (endMin <= startMin) throw badRequest('End time must be after start time.');

  let actualStartMin = existing?.actualStartMin ?? null;
  let actualEndMin = existing?.actualEndMin ?? null;
  if ('actualStartMin' in body || 'actualEndMin' in body) {
    const rawStart = body.actualStartMin;
    const rawEnd = body.actualEndMin;
    actualStartMin =
      rawStart === undefined || rawStart === null || rawStart === ''
        ? null
        : intInRange(rawStart, 'Actual start time', 0, 1439);
    actualEndMin =
      rawEnd === undefined || rawEnd === null || rawEnd === ''
        ? null
        : intInRange(rawEnd, 'Actual end time', 1, 1440);
  }
  if ((actualStartMin === null) !== (actualEndMin === null)) {
    throw badRequest('Enter both actual start and actual end times, or neither.');
  }
  if (actualStartMin !== null && actualEndMin !== null && actualEndMin <= actualStartMin) {
    throw badRequest('Actual end time must be after actual start time.');
  }

  let completed = existing?.completed ?? false;
  if (body.completed !== undefined) completed = requireBool(body.completed, 'Completed');

  // Finishing a block without logging actual times assumes it ran as planned.
  if (completed && actualStartMin === null) {
    actualStartMin = startMin;
    actualEndMin = endMin;
  }

  return { title, category, startMin, endMin, actualStartMin, actualEndMin, completed };
}

// ---------------------------------------------------------------------------
// Workout items
// ---------------------------------------------------------------------------

interface WorkoutFields {
  exercise: string;
  sets: number;
  reps: number | null;
  durationMin: number | null;
  timeOfDay: string;
}

function parseWorkoutFields(body: Record<string, unknown>, existing?: WorkoutItem): WorkoutFields {
  const exercise =
    body.exercise !== undefined
      ? asString(body.exercise, 'Exercise', { required: true, max: 80 })
      : existing?.exercise ?? '';
  if (!exercise) throw badRequest('Exercise is required.');

  let sets = existing?.sets ?? 3;
  if (body.sets !== undefined) sets = intInRange(body.sets, 'Sets', 1, 50);

  let reps = existing?.reps ?? null;
  let durationMin = existing?.durationMin ?? null;
  if ('reps' in body || 'durationMin' in body) {
    const rawReps = body.reps;
    const rawDuration = body.durationMin;
    const hasReps = rawReps !== undefined && rawReps !== null && rawReps !== '';
    const hasDuration = rawDuration !== undefined && rawDuration !== null && rawDuration !== '';
    if (hasReps && hasDuration) throw badRequest('Enter either reps or a duration in minutes, not both.');
    if (!hasReps && !hasDuration) throw badRequest('Enter either reps or a duration in minutes.');
    reps = hasReps ? intInRange(rawReps, 'Reps', 1, 1000) : null;
    durationMin = hasDuration ? intInRange(rawDuration, 'Duration', 1, 600) : null;
  }
  if ((reps === null) === (durationMin === null)) {
    throw badRequest('Enter either reps or a duration in minutes.');
  }

  let timeOfDay = existing?.timeOfDay ?? '18:00';
  if (body.timeOfDay !== undefined) {
    if (typeof body.timeOfDay !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.timeOfDay)) {
      throw badRequest('Time of day must be a valid time (HH:MM).');
    }
    timeOfDay = body.timeOfDay;
  }

  return { exercise, sets, reps, durationMin, timeOfDay };
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export function boardRouter(db: DatabaseSync): Router {
  const router = Router();

  // ---- Settings -----------------------------------------------------------

  router.get('/settings', (_req, res) => {
    res.json(getBoardSettings(db));
  });

  router.put('/settings', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Partial<BoardSettings> = {};
    if (body.hydrationTarget !== undefined) {
      const { min, max } = BOARD_SETTING_LIMITS.hydrationTarget;
      patch.hydrationTarget = intInRange(body.hydrationTarget, 'Daily water target', min, max);
    }
    if (body.glassSizeMl !== undefined) {
      const { min, max } = BOARD_SETTING_LIMITS.glassSizeMl;
      patch.glassSizeMl = intInRange(body.glassSizeMl, 'Glass size', min, max);
    }
    if (body.screenLimitMin !== undefined) {
      const { min, max } = BOARD_SETTING_LIMITS.screenLimitMin;
      patch.screenLimitMin = intInRange(body.screenLimitMin, 'Screen time limit', min, max);
    }
    if (body.restDays !== undefined) {
      if (!Array.isArray(body.restDays)) {
        throw badRequest('Rest days must be a list of weekdays (1 = Monday … 7 = Sunday).');
      }
      const days: number[] = [];
      for (const value of body.restDays) {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 7) {
          throw badRequest('Rest days must be weekdays from 1 (Monday) to 7 (Sunday).');
        }
        days.push(value);
      }
      patch.restDays = [...new Set(days)].sort((a, b) => a - b);
    }
    res.json(saveBoardSettings(db, patch));
  });

  // ---- Day & history ------------------------------------------------------

  router.get('/day/:date', (req, res) => {
    const date = requireDate(req.params.date);
    res.json(getBoardDay(db, date));
  });

  router.get('/history', (req, res) => {
    const raw = req.query.date;
    const date = raw === undefined || raw === '' ? todayStr() : requireDate(raw);
    res.json(getBoardHistory(db, date));
  });

  // ---- Time blocks --------------------------------------------------------

  router.post('/blocks', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const date = requireDate(body.date);
    const fields = parseBlockFields(body);
    const ts = nowLocalIso();
    const result = db
      .prepare(
        `INSERT INTO time_blocks
          (date, title, category, start_min, end_min, actual_start_min, actual_end_min, completed, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        date,
        fields.title,
        fields.category,
        fields.startMin,
        fields.endMin,
        fields.actualStartMin,
        fields.actualEndMin,
        fields.completed ? 1 : 0,
        ts,
        ts,
      );
    res.status(201).json(getBlock(db, Number(result.lastInsertRowid)));
  });

  router.put('/blocks/:id', (req, res) => {
    const id = parseId(req.params.id);
    const existing = getBlock(db, id);
    if (!existing) throw notFound('Time block not found.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const fields = parseBlockFields(body, existing);
    db.prepare(
      `UPDATE time_blocks
       SET title = ?, category = ?, start_min = ?, end_min = ?, actual_start_min = ?, actual_end_min = ?, completed = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      fields.title,
      fields.category,
      fields.startMin,
      fields.endMin,
      fields.actualStartMin,
      fields.actualEndMin,
      fields.completed ? 1 : 0,
      nowLocalIso(),
      id,
    );
    res.json(getBlock(db, id));
  });

  router.delete('/blocks/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!getBlock(db, id)) throw notFound('Time block not found.');
    db.prepare('DELETE FROM time_blocks WHERE id = ?').run(id);
    res.status(204).end();
  });

  // ---- Workout ------------------------------------------------------------

  router.post('/workout', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const date = requireDate(body.date);
    const fields = parseWorkoutFields(body);
    const completed = optionalBool(body.completed, 'Completed', false);
    const ts = nowLocalIso();
    const result = db
      .prepare(
        `INSERT INTO workout_items
          (date, exercise, sets, reps, duration_min, time_of_day, completed, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        date,
        fields.exercise,
        fields.sets,
        fields.reps,
        fields.durationMin,
        fields.timeOfDay,
        completed ? 1 : 0,
        completed ? ts : null,
        ts,
        ts,
      );
    res.status(201).json(getWorkoutItem(db, Number(result.lastInsertRowid)));
  });

  router.put('/workout/rest/:date', (req, res) => {
    const date = requireDate(req.params.date);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const isRest = requireBool(body.isRest, 'isRest');
    setExplicitRestDay(db, date, isRest);
    const settings = getBoardSettings(db);
    const weekdayRest = settings.restDays.includes(isoWeekday(date));
    res.json({
      date,
      isRest: isRest || weekdayRest,
      explicitRest: isExplicitRestDay(db, date),
      weekdayRest,
    });
  });

  router.put('/workout/:id', (req, res) => {
    const id = parseId(req.params.id);
    const existing = getWorkoutItem(db, id);
    if (!existing) throw notFound('Workout item not found.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const fields = parseWorkoutFields(body, existing);
    const completed = body.completed !== undefined ? requireBool(body.completed, 'Completed') : existing.completed;
    const ts = nowLocalIso();
    let completedAt: string | null;
    if (completed && !existing.completed) completedAt = ts;
    else if (!completed) completedAt = null;
    else completedAt = existing.completedAt;
    db.prepare(
      `UPDATE workout_items
       SET exercise = ?, sets = ?, reps = ?, duration_min = ?, time_of_day = ?, completed = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      fields.exercise,
      fields.sets,
      fields.reps,
      fields.durationMin,
      fields.timeOfDay,
      completed ? 1 : 0,
      completedAt,
      ts,
      id,
    );
    res.json(getWorkoutItem(db, id));
  });

  router.delete('/workout/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!getWorkoutItem(db, id)) throw notFound('Workout item not found.');
    db.prepare('DELETE FROM workout_items WHERE id = ?').run(id);
    res.status(204).end();
  });

  // ---- Hydration ----------------------------------------------------------

  router.post('/hydration/:date', (req, res) => {
    const date = requireDate(req.params.date);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.delta !== 1 && body.delta !== -1) {
      throw badRequest('Delta must be 1 (add a glass) or -1 (undo a glass).');
    }
    const glasses = addHydrationGlass(db, date, body.delta);
    res.json({ date, glasses });
  });

  // ---- Screen time --------------------------------------------------------

  router.post('/screen', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const date = requireDate(body.date);
    if (typeof body.category !== 'string' || !SCREEN_CATEGORIES.includes(body.category as ScreenCategory)) {
      throw badRequest(`Category must be one of: ${SCREEN_CATEGORIES.join(', ')}.`);
    }
    const category = body.category as ScreenCategory;
    const minutes = intInRange(body.minutes, 'Minutes', 1, 1440);
    let source: ScreenSource = 'manual';
    if (body.source !== undefined) {
      if (body.source !== 'manual' && body.source !== 'focus') {
        throw badRequest('Source must be manual or focus.');
      }
      source = body.source;
    }
    const result = db
      .prepare('INSERT INTO screen_logs (date, category, minutes, source, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(date, category, minutes, source, nowLocalIso());
    res.status(201).json(getScreenLog(db, Number(result.lastInsertRowid)));
  });

  router.delete('/screen/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!getScreenLog(db, id)) throw notFound('Screen time entry not found.');
    db.prepare('DELETE FROM screen_logs WHERE id = ?').run(id);
    res.status(204).end();
  });

  return router;
}
