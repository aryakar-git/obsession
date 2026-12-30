import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  countRows,
  getSettings,
  resetAllData,
  saveSettings,
  seedSampleData,
  type Settings,
} from '../db.js';
import { getAiConfig } from '../ai.js';
import { asString, badRequest } from '../validation.js';

function settingsResponse(db: DatabaseSync): Settings & {
  ai: { provider: 'ollama'; enabled: boolean; model: string; baseUrl: string; timeoutMs: number };
} {
  const settings = getSettings(db);
  const ai = getAiConfig();
  return {
    ...settings,
    ai: {
      provider: 'ollama',
      enabled: ai.enabled,
      model: ai.model,
      baseUrl: ai.baseUrl,
      timeoutMs: ai.timeoutMs,
    },
  };
}

export function settingsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json(settingsResponse(db));
  });

  router.put('/', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Partial<Settings> = {};
    if (body.displayName !== undefined) {
      patch.displayName = asString(body.displayName, 'Display name', { required: true, max: 60 });
    }
    if (body.activeYear !== undefined) {
      const year = Number(body.activeYear);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) {
        throw badRequest('Active year must be a whole number between 2000 and 2100.');
      }
      patch.activeYear = year;
    }
    saveSettings(db, patch);
    res.json(settingsResponse(db));
  });

  // Add a set of sample goals, milestones and tasks (used on first run and from Settings).
  router.post('/sample-data', (_req, res) => {
    const goalsBefore = countRows(db, 'goals');
    const tasksBefore = countRows(db, 'tasks');
    seedSampleData(db);
    res.status(201).json({
      goalsAdded: countRows(db, 'goals') - goalsBefore,
      tasksAdded: countRows(db, 'tasks') - tasksBefore,
    });
  });

  // Delete every goal, task and note. Settings are kept.
  router.post('/reset', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.confirm !== true) throw badRequest('Send { "confirm": true } to erase all data.');
    resetAllData(db);
    res.json({ ok: true });
  });

  return router;
}
