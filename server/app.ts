import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError } from './validation.js';
import { tasksRouter } from './routes/tasks.js';
import { goalsRouter } from './routes/goals.js';
import { statsRouter } from './routes/stats.js';
import { notesRouter } from './routes/notes.js';
import { aiRouter } from './routes/ai.js';
import { settingsRouter } from './routes/settings.js';
import { boardRouter } from './routes/board.js';

export interface CreateAppOptions {
  staticDir?: string;
}

export function createApp(db: DatabaseSync, options: CreateAppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/tasks', tasksRouter(db));
  app.use('/api/goals', goalsRouter(db));
  app.use('/api/stats', statsRouter(db));
  app.use('/api/notes', notesRouter(db));
  app.use('/api/ai', aiRouter(db));
  app.use('/api/settings', settingsRouter(db));
  app.use('/api/board', boardRouter(db));

  // Unknown API routes return JSON, never the SPA shell.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Serve the built client when it exists (production or preview).
  if (options.staticDir) {
    const indexHtml = path.join(options.staticDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      app.use(express.static(options.staticDir));
      app.use((req, res, next) => {
        if (req.method === 'GET') {
          res.sendFile(indexHtml);
        } else {
          next();
        }
      });
    }
  }

  // Central error handler.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body is too large (8 MB maximum).' });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Request body is not valid JSON.' });
      return;
    }
    console.error('[server] Unexpected error:', err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return app;
}
