import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getSettings } from '../db.js';
import { computeStats } from '../stats.js';
import { badRequest } from '../validation.js';

export function statsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const settings = getSettings(db);
    const now = new Date();
    const yearRaw = req.query.year ?? settings.activeYear;
    const monthRaw = req.query.month ?? now.getMonth() + 1;
    const year = Number(yearRaw);
    const month = Number(monthRaw);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw badRequest('Year must be a whole number between 2000 and 2100.');
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw badRequest('Month must be a whole number from 1 to 12.');
    }
    res.json(computeStats(db, year, month, now));
  });

  return router;
}
