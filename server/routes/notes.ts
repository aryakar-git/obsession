import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  listGoals,
  listTasks,
  mapNote,
  type DailyNote,
  type NoteSource,
  type Task,
} from '../db.js';
import { datePart, isValidDateStr, nowLocalIso, todayStr } from '../dates.js';
import { getBoardDay } from '../board.js';
import { generateDailyNote, type NoteBoard, type NoteTask } from '../ai.js';
import { buildNotePdf } from '../pdf.js';
import { badRequest, notFound } from '../validation.js';

function noteDate(value: unknown): string {
  if (value === undefined || value === null || value === '') return todayStr();
  if (!isValidDateStr(value)) throw badRequest('Date must be a valid date (YYYY-MM-DD).');
  return value;
}

function getNote(db: DatabaseSync, date: string): DailyNote | null {
  const row = db.prepare('SELECT * FROM daily_notes WHERE date = ?').get(date) as Record<string, unknown> | undefined;
  return row ? mapNote(row) : null;
}

function buildNoteSnapshot(db: DatabaseSync, date: string): { pending: NoteTask[]; completed: NoteTask[] } {
  const goals = listGoals(db);
  const goalTitle = new Map(goals.map((g) => [g.id, g.title]));
  const tasks = listTasks(db);

  const toNoteTask = (t: Task): NoteTask => ({
    id: t.id,
    title: t.title,
    priority: t.priority,
    dueDate: t.dueDate,
    repeat: t.repeat,
    goalTitle: t.goalId !== null ? goalTitle.get(t.goalId) ?? null : null,
  });

  const completed = tasks
    .filter((t) => t.completed && t.completedAt !== null && datePart(t.completedAt) === date)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
    .map(toNoteTask);

  // Pending as of the end of `date`: still open, or completed later than that day,
  // and created on or before that day.
  const pending = tasks
    .filter((t) => {
      if (datePart(t.createdAt) > date) return false;
      if (!t.completed) return true;
      return t.completedAt !== null && datePart(t.completedAt) > date;
    })
    .map(toNoteTask);

  return { pending, completed };
}

/** Compact snapshot of the Daily Goal Board for the AI daily note. */
function buildBoardNote(db: DatabaseSync, date: string): NoteBoard {
  const day = getBoardDay(db, date);
  let restLabel: string | null = null;
  if (day.workout.explicitRest && day.workout.weekdayRest) restLabel = 'explicit rest day and weekly rest day';
  else if (day.workout.explicitRest) restLabel = 'explicit rest day';
  else if (day.workout.weekdayRest) restLabel = 'weekly rest day';

  return {
    schedule: {
      blocks: day.blocks.map((b) => ({
        title: b.title,
        category: b.category,
        startMin: b.startMin,
        endMin: b.endMin,
        completed: b.completed,
        actualStartMin: b.actualStartMin,
        actualEndMin: b.actualEndMin,
      })),
      done: day.progress.schedule.done,
      total: day.progress.schedule.total,
    },
    workout: {
      items: day.workout.items.map((i) => ({
        exercise: i.exercise,
        sets: i.sets,
        reps: i.reps,
        durationMin: i.durationMin,
        timeOfDay: i.timeOfDay,
        completed: i.completed,
      })),
      isRest: day.workout.isRest,
      restLabel,
      done: day.workout.completedCount,
      total: day.workout.totalCount,
      streak: day.workout.streak,
    },
    hydration: {
      glasses: day.hydration.glasses,
      target: day.hydration.target,
      glassSizeMl: day.hydration.glassSizeMl,
      totalMl: day.hydration.totalMl,
      targetMl: day.hydration.targetMl,
      met: day.hydration.met,
    },
    screen: {
      totalMinutes: day.screen.totalMinutes,
      limitMinutes: day.screen.limitMinutes,
      byCategory: day.screen.byCategory,
      met: day.screen.met,
      overLimit: day.screen.overLimit,
    },
    progress: {
      schedulePercent: day.progress.schedule.percent,
      workoutPercent: day.progress.workout.percent,
      hydrationPercent: day.progress.hydration.percent,
      screenPercent: day.progress.screen.percent,
      overall: day.progress.overall,
    },
  };
}

function noteSummary(note: DailyNote): {
  date: string;
  title: string;
  snippet: string;
  source: NoteSource;
  model: string | null;
  updatedAt: string;
} {
  const lines = note.content.split(/\r?\n/);
  const firstHeading = lines.find((l) => l.trim().startsWith('#'));
  const title = (firstHeading ? firstHeading.replace(/^#+\s*/, '') : note.date).trim();
  const snippet = note.content
    .replace(/^#+\s*/gm, '')
    .replace(/[*_>`[\]-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150);
  return { date: note.date, title, snippet, source: note.source, model: note.model, updatedAt: note.updatedAt };
}

export function notesRouter(db: DatabaseSync): Router {
  const router = Router();

  // Saved note summaries, newest first.
  router.get('/', (_req, res) => {
    const rows = db.prepare('SELECT * FROM daily_notes ORDER BY date DESC').all() as Record<string, unknown>[];
    res.json(rows.map(mapNote).map(noteSummary));
  });

  // Generate a note (NOT saved) from the task list as of `date`.
  router.post('/generate', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const date = noteDate(body.date);
    const { pending, completed } = buildNoteSnapshot(db, date);
    const board = buildBoardNote(db, date);
    const result = await generateDailyNote({ date, pending, completed, board });
    res.json(result);
  });

  // Export a saved note as Markdown or PDF.
  router.get('/:date/export', async (req, res, next) => {
    try {
      const date = req.params.date;
      if (!isValidDateStr(date)) throw badRequest('Date must be a valid date (YYYY-MM-DD).');
      const format = String(req.query.format ?? 'md').toLowerCase();
      if (format !== 'md' && format !== 'pdf') throw badRequest('Format must be md or pdf.');
      const note = getNote(db, date);
      if (!note) throw notFound('No saved note exists for that date. Save the note before exporting.');
      if (format === 'md') {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="obsession-note-${date}.md"`);
        res.send(note.content.endsWith('\n') ? note.content : `${note.content}\n`);
        return;
      }
      const pdf = await buildNotePdf(note);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="obsession-note-${date}.pdf"`);
      res.setHeader('Content-Length', String(pdf.length));
      res.send(pdf);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:date', (req, res) => {
    const date = req.params.date;
    if (!isValidDateStr(date)) throw badRequest('Date must be a valid date (YYYY-MM-DD).');
    const note = getNote(db, date);
    if (!note) {
      // The editor asks with ?optional=1 so a day with no saved note is an empty answer, not an error.
      if (req.query.optional === '1' || req.query.optional === 'true') {
        res.status(204).end();
        return;
      }
      throw notFound('No saved note exists for that date.');
    }
    res.json(note);
  });

  // Create or update (save) a note for a date.
  router.put('/:date', (req, res) => {
    const date = req.params.date;
    if (!isValidDateStr(date)) throw badRequest('Date must be a valid date (YYYY-MM-DD).');
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.content !== 'string' || body.content.trim().length === 0) {
      throw badRequest('Note content cannot be empty.');
    }
    const content = body.content.replace(/\r\n/g, '\n').trim();
    if (content.length > 60000) throw badRequest('Note content must be 60,000 characters or fewer.');

    const existing = getNote(db, date);
    let source: NoteSource = existing?.source ?? 'manual';
    if (body.source !== undefined) {
      if (body.source !== 'ai' && body.source !== 'template' && body.source !== 'manual') {
        throw badRequest('Source must be ai, template or manual.');
      }
      source = body.source;
    }
    let model: string | null = existing?.model ?? null;
    if (body.model !== undefined) {
      if (body.model === null) model = null;
      else if (typeof body.model === 'string') model = body.model.trim().slice(0, 100) || null;
      else throw badRequest('Model must be text or null.');
    }

    const ts = nowLocalIso();
    db.prepare(
      `INSERT INTO daily_notes (date, content, source, model, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET
         content = excluded.content,
         source = excluded.source,
         model = excluded.model,
         updated_at = excluded.updated_at`,
    ).run(date, content, source, model, ts, ts);

    res.json(getNote(db, date));
  });

  router.delete('/:date', (req, res) => {
    const date = req.params.date;
    if (!isValidDateStr(date)) throw badRequest('Date must be a valid date (YYYY-MM-DD).');
    const existing = getNote(db, date);
    if (!existing) throw notFound('No saved note exists for that date.');
    db.prepare('DELETE FROM daily_notes WHERE date = ?').run(date);
    res.status(204).end();
  });

  return router;
}
