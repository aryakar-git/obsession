import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { createApp } from './app.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT) || 3001;
const dbPath = process.env.DATABASE_PATH
  ? path.resolve(rootDir, process.env.DATABASE_PATH)
  : path.join(rootDir, 'data', 'obsession.db');

const db = openDatabase(dbPath);
const app = createApp(db, { staticDir: path.join(rootDir, 'dist') });

app.listen(port, () => {
  console.log(`Obsession server listening on http://localhost:${port}`);
  console.log(`Database: ${dbPath}`);
});
