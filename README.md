# Obsession

A local-first goal planner for annual and monthly goals, tasks, honest statistics, and AI-written daily notes.

Plan the year, break it into monthly milestones, tick off the work, and let a local Ollama model (or a built-in template when Ollama is not running) turn your task list into a daily note you can edit, save, and export as Markdown or PDF.

Everything lives on your machine: goals, tasks, notes, and the SQLite database. Nothing is sent to a third-party service.

**Theme:** vermilion and gold — vermilion-red primary graded from deep blood reds over warm ink, gold highlights, warm cream body text, Cinzel display type, Inter body type, liquid-fill progress rings and drip accents. No gore, no emoji, no invented numbers.

---

## Quick start

**Requirements:** Node.js 24 or newer (the server uses the built-in `node:sqlite` module) and npm.

```bash
npm install
npm run dev
```

Open **http://localhost:5173**. The API runs on **http://localhost:3001** and Vite proxies `/api` to it.

On Windows you can also double-click **`run.cmd`** in the project folder (or run `.\run.cmd` in a terminal). It installs dependencies if they are missing, starts the dev server, and opens http://localhost:5173 in your browser.

On the very first run the database is created at `data/obsession.db` and seeded with a sample set of goals and tasks so every view has something to show. See [Sample data](#sample-data) for how to remove it.

### Production build

```bash
npm run build
npm start
```

`npm start` serves the built interface and the API together on **http://localhost:3001** (single-page app fallback is included, so `/annual`, `/monthly`, `/tasks`, `/notes` and `/settings` work on a hard refresh).

### Everything at a glance

| Command | What it does |
| --- | --- |
| `npm run dev` | API (port 3001, auto-restart) + Vite dev server (port 5173) |
| `npm run dev:server` | API only |
| `npm run dev:client` | Vite dev server only |
| `npm run build` | Type-check, build the client into `dist/`, compile the server into `dist-server/` |
| `npm start` | Run the compiled server, serving `dist/` + API on port 3001 |
| `npm test` | Run the 11 API tests against an in-memory database |
| `npm run typecheck` | Type-check client and server without emitting files |

---

## Configuration

Settings are read from `.env` (already present; copy `.env.example` if you need a fresh one).

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Port for the API / production server |
| `DATABASE_PATH` | `./data/obsession.db` | SQLite file, relative to the project folder |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Address of your local Ollama server |
| `OLLAMA_MODEL` | `llama3.2` | Model used for notes and goal plans |
| `OLLAMA_TIMEOUT_MS` | `45000` | How long to wait for a model response before falling back |
| `AI_ENABLED` | `true` | Set to `false` to skip Ollama entirely and always use templates |

Restart the server after changing `.env`.

---

## AI setup (optional)

The app works fully without AI. Notes and goal plans are then produced by built-in templates, clearly labelled **Built-in template** / **Built-in template plan** with a short explanation.

To let a local model write them instead:

1. Install [Ollama](https://ollama.com) and make sure it is running.
2. Pull the model the app expects:

   ```bash
   ollama pull llama3.2
   ```

3. Check **Settings → Local AI**. It shows whether Ollama is reachable, which model is configured, and which models are installed. Press **Check again** after starting Ollama or pulling a model.

If Ollama is unreachable, the model is missing, the request times out, or the model returns something unusable, the request falls back to the template automatically and says why. Nothing breaks and nothing is lost.

All AI code lives in **`server/ai.ts`** — prompts, Ollama calls, JSON parsing, the template generators, and the status check. To swap providers, change that file; no other server or client file talks to a model.

What AI is used for:

- **Daily note** — turns the selected day's task list into Markdown with top 3 priorities, pending tasks, completed tasks, a suggested order, and a motivational line. The draft is never saved until you press **Save note**.
- **Goal helper** — breaks an annual goal into a handful of monthly milestones plus first tasks. You untick anything that does not fit; nothing is created until you approve it with **Add to goal**.

---

## Sample data

On the first start against a brand-new database, `openDatabase()` seeds sample data: 15 goals (5 annual goals with 10 monthly milestones) and 57 tasks spread across the current year, including completed history so the charts, streak, and heatmap are not empty. This happens only once — the database records an `initialized` flag after the first start.

You can remove the sample goals and tasks in two ways:

**1. From the app (recommended)**

Go to **Settings → Your data → Erase everything** and confirm. This permanently deletes every goal, milestone, task, and saved daily note. Your display name and working year stay. The action cannot be undone.

**2. From disk**

Stop the server, delete `data/obsession.db` (and any `data/obsession.db-wal` / `data/obsession.db-shm` files next to it), and start again. The database is recreated — and because it is a brand-new database, it is seeded with the sample set again. To start with a completely empty board instead, start once, then use **Erase everything** in Settings.

**Adding samples later:** **Settings → Your data → Add sample data** appends another copy of the sample set (15 goals and 57 tasks) without touching your existing goals, tasks, or notes. Delete individual items from the boards or erase everything when you are done.

---

## What is in the app

### Dashboard (`/`)

- Three liquid-fill rings: progress for the working year, the current month, and today.
- Tiles: done today, due today, overdue, open tasks.
- **Today's focus** — overdue first, then due today, then the soonest; tick tasks directly.
- **Momentum** — current streak, longest streak, and a seven-day strip.
- **Daily follow-through** line chart for the month, **category** radial chart, **monthly** bar chart for the year, and a **year heatmap** of completions.
- **Next up** — the nearest open tasks with due dates after today.

### Annual board (`/annual`)

- Switch the active working year (2024–2030) and browse annual goals for that year.
- Goal cards show category, artwork preset, target date, linked-task progress, and a 12-month overview of milestones and due work.
- Create, edit, and delete annual goals (title, description, category, year, target date, artwork).
- **AI goal helper** on each goal opens a reviewable plan of monthly milestones and tasks.
- A **year glance** panel summarises due tasks, completed tasks, and a completion heatmap for the year.

### Monthly board (`/monthly?year=&month=`)

- Month calendar with today highlighted, task chips and open counts per day, and keyboard-friendly day cells.
- Selecting a day opens the **day view**: what is due that day, tick tasks off, or **Add task for this day** (pre-filled due date).
- Milestones for the month, linked to their parent annual goal; creating one inherits category, year, and artwork from the parent.
- Clicking a day outside the current month jumps to that month.
- A **month at a glance** summary (progress ring, due/done counts, completed this month).

### Tasks (`/tasks`)

- All tasks grouped as Overdue, Today, Upcoming, and Completed.
- Search by title or goal name; filter segments (All / Open / Done / Overdue).
- Create and edit tasks: title, linked goal, priority (high / medium / low), due date, repeat (none / daily / weekly / monthly).
- Ticking a repeating task off records the completion and schedules its next occurrence after today, stepping forward from the due date (or from today if the task has no due date). Reopening the task removes the pending occurrence it spawned.
- Deleting asks for confirmation; tasks linked to a deleted goal are kept with no goal.

### Daily notes (`/notes`)

- Date navigator with previous / next day and a date picker.
- **Generate note** from the day's tasks, **Preview** the rendered Markdown, edit the source, and **Save note**.
- Notes are stored per date and listed in the saved-notes sidebar for browsing.
- Export the saved note as **Markdown** (`.md`) or **PDF** (`obsession-note-YYYY-MM-DD.pdf`).
- Hand-written notes are labelled **Written by hand**; generated ones record whether they came from the AI or the template.

### Settings (`/settings`)

- **Profile and working year** — display name (1–60 characters) and working year (2000–2100).
- **Local AI** — live Ollama status, configured model, address, timeout, installed models, setup steps, and **Check again**.
- **Your data** — live counts, **Add sample data**, and **Erase everything** (both ask for confirmation).
- **How the numbers work** — a plain-language reference for how progress and charts are calculated.

### Interface notes

- Self-hosted fonts (Cinzel and Inter via `@fontsource`), no runtime font requests.
- Goal artwork is a built-in set of twelve icon-on-gradient presets — no external images.
- Responsive from 360 px phones to wide desktops; on small screens the sidebar becomes a slide-in drawer and the monthly board stacks calendar and day view.
- Keyboard support: skip link, focus-visible rings, labelled dialogs with focus trapping, Escape to close, 24 px minimum target size for checkboxes and buttons.
- Reduced-motion support: `prefers-reduced-motion` disables drip, ring, and card animations, and Framer Motion runs with `MotionConfig reducedMotion="user"`.
- Loading errors show a friendly screen with **Try again**; lazy-loaded pages show a small loading card while their chunk arrives.

---

## How the numbers work

Every figure is computed from rows in the database — there are no placeholder metrics.

- **Year / month progress rings** count tasks whose `due_date` falls in that year / month: completed ÷ total due. A task with no due date never moves them. "Completed" here means the task is ticked off, regardless of when it was finished.
- **Today ring** counts tasks due today that are ticked off.
- **Done today**, the **daily line chart**, **monthly bar chart**, **category radial**, **streak**, and **year heatmap** all use the date a task was completed (`completed_at`), not its due date.
- **Today's focus** and the Dashboard tiles (due today, overdue, open tasks) are relative to the real current date.
- **Streak** counts consecutive days ending today (or yesterday, if nothing is finished yet today) with at least one completion; the longest streak is the best run across all recorded completions.
- **Category radial** groups tasks linked to a goal by that goal's category and compares completed vs. total linked tasks. Tasks with no linked goal are left out of this chart.
- **Monthly bar chart** counts tasks completed in each month of the selected year; the heatmap shades each day by how many tasks were completed that day (future days are dimmed).

---

## Project structure

```text
ai-vision-board/
├─ index.html                  HTML shell + inline SVG favicon
├─ package.json
├─ vite.config.ts              React + Tailwind v4 plugins, /api proxy to :3001
├─ tsconfig*.json              App, node, and server TypeScript configs
├─ .env / .env.example         Port, database path, Ollama settings
│
├─ server/                     Express 5 API (TypeScript, run with tsx / compiled to dist-server/)
│  ├─ index.ts                 Loads .env, opens the database, starts the server
│  ├─ app.ts                   App factory: JSON body parser, API routes, static dist/, SPA fallback, error handler
│  ├─ db.ts                    node:sqlite schema, settings, CRUD helpers, sample seed, reset
│  ├─ stats.ts                 Progress, streaks, category totals, daily/monthly series, heatmap
│  ├─ ai.ts                    ALL AI code: Ollama client, prompts, parsing, templates, status check
│  ├─ pdf.ts                   Markdown → PDF rendering for note export (pdfkit)
│  ├─ dates.ts                 Local-date parsing/formatting helpers (no UTC surprises)
│  ├─ validation.ts            HttpError + request validation helpers
│  ├─ routes/
│  │  ├─ tasks.ts              GET/POST /api/tasks, PUT/DELETE /api/tasks/:id, POST /api/tasks/:id/toggle
│  │  ├─ goals.ts              CRUD for annual goals and monthly milestones
│  │  ├─ stats.ts              GET /api/stats?year=&month=
│  │  ├─ notes.ts              Generate, read, save, delete, export Markdown/PDF
│  │  ├─ ai.ts                 GET /api/ai/status, POST /api/ai/goal-plan, POST /api/ai/goal-plan/apply
│  │  └─ settings.ts           GET/PUT /api/settings, POST /api/settings/sample-data, POST /api/settings/reset
│  └─ tests/
│     └─ api.test.ts           11 end-to-end API tests (node:test, in-memory SQLite, mocked Ollama)
│
└─ src/                        React 19 + Vite + TypeScript client
   ├─ main.tsx                 Font imports, BrowserRouter, StrictMode
   ├─ App.tsx                  Lazy-loaded routes, loading/error screens, title + scroll effects, providers
   ├─ index.css                Tailwind v4 @theme tokens, fonts, component classes, reduced-motion rules
   ├─ types.ts                Shared client types
   ├─ pages/
   │  ├─ Dashboard.tsx         Rings, tiles, today's focus, momentum, charts, heatmap, next up
   │  ├─ AnnualBoard.tsx       Year switcher, goal cards, AI goal helper entry, year glance
   │  ├─ MonthlyBoard.tsx      Calendar, day view, milestones, month summary
   │  ├─ Tasks.tsx             Search, filters, grouped task list
   │  ├─ DailyNotes.tsx        Date navigator, generator, editor, preview, exports, saved list
   │  └─ Settings.tsx          Profile, AI status card, data tools, rules reference
   ├─ components/
   │  ├─ AppShell.tsx          Sidebar, mobile drawer, header, year/streak chip, Suspense outlet
   │  ├─ GoalCard.tsx, GoalFormModal.tsx, GoalPlanModal.tsx, GoalImage.tsx
   │  ├─ TaskRow.tsx, TaskFormModal.tsx
   │  ├─ Modal.tsx, Select.tsx, EmptyState.tsx, PageHeader.tsx, DripRule.tsx
   │  ├─ BrandMark.tsx, ProgressRing.tsx, MarkdownView.tsx
   │  └─ charts/
   │     ├─ DailyLineChart.tsx, MonthlyBarChart.tsx, CategoryRadial.tsx, CompletionHeatmap.tsx
   ├─ context/
   │  ├─ AppDataContext.tsx    Goals, tasks, settings, refresh, data version counter
   │  └─ FeedbackContext.tsx   Toasts + confirm dialog provider
   ├─ hooks/
   │  ├─ useStats.ts           Fetches stats for year/month and refetches on data changes
   │  └─ useTaskToggle.ts      Shared tick-off logic (including repeat toast)
   └─ lib/
      ├─ api.ts                Typed fetch wrapper (ApiError, 204 → undefined for absent notes)
      ├─ constants.ts          Categories, priorities, repeats, artwork presets, labels
      └─ dates.ts              Date formatting, due-date wording, calendar helpers
```

---

## Data model

SQLite file at `data/obsession.db` (WAL mode, foreign keys on) with four tables:

**`goals`** — both annual goals and monthly milestones

| Column | Notes |
| --- | --- |
| `id` | Integer primary key |
| `title`, `description` | Title required; description optional |
| `category` | `Career`, `Health`, `Finance`, `Learning`, `Relationships`, `Creativity`, `Personal` |
| `type` | `annual` or `monthly` |
| `parent_id` | Monthly milestone → its annual goal. `ON DELETE CASCADE`; annual goals have `NULL` |
| `year` | Annual goal's year, or inherited from the parent for milestones |
| `month` | `1–12` for monthly milestones, `NULL` for annual goals |
| `target_date` | Optional `YYYY-MM-DD` |
| `image` | Artwork preset id (`flame`, `crown`, `mountain`, `compass`, `lotus`, `phoenix`, `rose`, `star`, `key`, `chalice`, `castle`, `eclipse`). The interface offers these twelve presets; the API also accepts an `https` image URL or a base64 PNG/JPG/WebP/GIF data URI |
| `created_at`, `updated_at` | Local ISO timestamps |

**`tasks`**

| Column | Notes |
| --- | --- |
| `id` | Integer primary key |
| `title` | Required |
| `goal_id` | Optional link to any goal (annual or milestone). `ON DELETE SET NULL` |
| `priority` | `high`, `medium`, `low` |
| `due_date` | Optional `YYYY-MM-DD` |
| `repeat` | `none`, `daily`, `weekly`, `monthly` |
| `completed` | `0` / `1` |
| `completed_at` | Local timestamp when ticked off; `NULL` while open |
| `spawned_from` | Set on the next occurrence created by ticking off a repeating task |
| `created_at`, `updated_at` | Local ISO timestamps |

**`daily_notes`**

| Column | Notes |
| --- | --- |
| `date` | Primary key, `YYYY-MM-DD` (one note per day) |
| `content` | Markdown, non-empty |
| `source` | `ai`, `template`, or `manual` |
| `model` | Model name for `ai` notes, otherwise `NULL` |
| `created_at`, `updated_at` | Local ISO timestamps |

**`settings`** — key/value pairs: `display_name`, `active_year`, `initialized`.

Deleting an annual goal cascades to its monthly milestones; tasks that pointed at any deleted goal stay in your list with `goal_id = NULL`.

---

## API summary

All endpoints are JSON under `/api`. Errors return `{ "error": "message" }` with an appropriate status code (400 validation, 404 missing, 413 body too large, 500 unexpected).

| Method & path | Purpose |
| --- | --- |
| `GET /api/health` | `{ ok: true }` |
| `GET /api/tasks` | List tasks; optional query filters: `status` (`pending`/`completed`), `goalId`, `priority`, `year`, `month`, `from`, `to`, `q` (text search) |
| `POST /api/tasks` | Create a task |
| `PUT /api/tasks/:id` | Edit a task |
| `POST /api/tasks/:id/toggle` | Tick off / reopen; schedules the next occurrence for repeating tasks |
| `DELETE /api/tasks/:id` | Delete a task |
| `GET /api/goals` | List goals; optional `type`, `year`, `month`, `parentId` filters |
| `GET /api/goals/:id` | One goal |
| `POST /api/goals` | Create an annual goal or monthly milestone |
| `PUT /api/goals/:id` | Edit a goal |
| `DELETE /api/goals/:id` | Delete a goal (annual → cascades to milestones) |
| `GET /api/stats?year=&month=` | Rings, tiles, streaks, category totals, daily & monthly series, heatmap |
| `GET /api/notes` | Summaries of saved notes (date, source, model, preview), newest date first |
| `POST /api/notes/generate` | Generate a draft note for `{ date }` (`source: "ai"` or `"template"` + `warning`) |
| `GET /api/notes/:date` | Saved note for the date; `404` if missing, or `204` with `?optional=1` |
| `PUT /api/notes/:date` | Save / overwrite a note (`content` required, non-empty) |
| `DELETE /api/notes/:date` | Delete a saved note |
| `GET /api/notes/:date/export?format=md\|pdf` | Download the saved note as Markdown or PDF |
| `GET /api/ai/status` | Live Ollama check: enabled, reachable, model, model availability, installed models |
| `POST /api/ai/goal-plan` | Draft milestones + tasks for an existing annual goal (never saves) |
| `POST /api/ai/goal-plan/apply` | Create only the approved milestones/tasks (remaps indices) |
| `GET /api/settings` | Profile, active year, and sanitised AI config (no secrets) |
| `PUT /api/settings` | Update `displayName` (1–60 chars) and/or `activeYear` (2000–2100) |
| `POST /api/settings/sample-data` | Append the sample goals and tasks |
| `POST /api/settings/reset` | Erase goals, tasks, notes — requires `{ "confirm": true }` |

Unknown `/api/*` routes return a JSON `404`, never the HTML shell.

---

## Tests

```bash
npm test
```

The suite (`server/tests/api.test.ts`) starts the Express app on an ephemeral port with an in-memory SQLite database and covers 11 areas:

1. Health endpoint.
2. Tasks: create, list, edit, toggle, delete.
3. Repeating tasks (overdue daily repeats scheduled from today), search and filters.
4. Goals: annual and monthly CRUD, validation, cascade and `SET NULL` rules.
5. Stats: year/month progress, streaks, categories, daily/monthly charts, heatmap from real tasks.
6. AI status reporting template mode when AI is disabled.
7. Daily note: template generation, save, list, Markdown + PDF export, delete.
8. Daily note generation with an empty task list.
9. Goal helper: template plan, approval required, apply with remapped indices.
10. AI-powered paths with mocked Ollama responses, including fallback to templates on invalid output.
11. Settings: read/update, add sample data, reset requiring confirmation.

The tests make no network calls: Ollama paths are exercised with a locally mocked HTTP server, and `AI_ENABLED=false` / mock base URLs are used for the rest.

---

## Design notes

- **Tokens only.** Colours and fonts are defined once in `src/index.css` under Tailwind v4's `@theme` (ink `#150503`/`#260A06`, vermilion-graded blood `#9E1B08`/`#C53310`, gold `#FFD700`/`#FFE066`, cream `#FFF3C4`). Components use token utilities or `color-mix()` over those variables; no stray hex values.
- **Motion with care.** Animations use `transform`, `opacity`, and `background-position` (liquid ring fill and drip accents) — never `transition: all`, and never animated width/height/top/left. Everything respects `prefers-reduced-motion`.
- **No external assets at runtime.** Fonts are bundled, artwork presets are inline SVG icons, and the favicon is an inline data URI.
- **AI isolation.** Only `server/ai.ts` knows about Ollama. Routes call its exported functions; the client only sees typed results and status.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Settings says **Not reachable** | Start Ollama (`ollama serve` or the desktop app) and press **Check again**. Notes and goal plans keep working from templates. |
| Settings says **Model missing** | Run `ollama pull llama3.2` (or whatever `OLLAMA_MODEL` is set to), then press **Check again**. |
| Notes keep saying **Built-in template** | Ollama is off, unreachable, slow (see `OLLAMA_TIMEOUT_MS`), or returned unusable output. The notice states which. |
| Port already in use | Change `PORT` in `.env` (and update the Vite proxy target in `vite.config.ts` if you change the API port for development). |
| Want a clean slate | **Settings → Your data → Erase everything**, or stop the server and delete `data/obsession.db*`. |
| Frontend cannot reach the API in dev | Make sure `npm run dev` is running (it starts both processes). Open http://localhost:5173, not the raw API port. |
