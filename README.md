# Obsession

A local-first goal planner for annual and monthly goals, tasks, a daily goal board, honest statistics, and AI-written daily notes.

Plan the year, break it into monthly milestones, tick off the work, set up each day on the Daily Goal Board (schedule, workout, hydration and screen time), and let a local Ollama model (or a built-in template when Ollama is not running) turn your task list and board numbers into a daily note you can edit, save, and export as Markdown or PDF.

Everything lives on your machine: goals, tasks, board entries, notes, and the SQLite database. Nothing is sent to a third-party service.

**Theme:** vermilion and gold — vermilion-red primary graded from deep blood reds over warm ink, gold highlights, warm cream body text, Cinzel display type, Inter body type, liquid-fill progress rings and drip accents. No gore, no emoji, no invented numbers.

---

## Quick start click on run.cmd in the folder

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

`npm start` serves the built interface and the API together on **http://localhost:3001** (single-page app fallback is included, so `/daily`, `/annual`, `/monthly`, `/tasks`, `/notes` and `/settings` work on a hard refresh).

### Everything at a glance

| Command | What it does |
| --- | --- |
| `npm run dev` | API (port 3001, auto-restart) + Vite dev server (port 5173) |
| `npm run dev:server` | API only |
| `npm run dev:client` | Vite dev server only |
| `npm run build` | Type-check, build the client into `dist/`, compile the server into `dist-server/` |
| `npm start` | Run the compiled server, serving `dist/` + API on port 3001 |
| `npm test` | Run the 20 API tests against an in-memory database |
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

- **Daily note** — turns the selected day's task list and Daily Goal Board summary (time blocks, exercises and rest days, glasses, screen time, overall completion) into Markdown with top 3 priorities, pending tasks, completed tasks, the board section, a suggested order, and a motivational line. The prompt carries the exact board numbers, and a response that drops the `## Daily Goal Board` section is treated as unusable and falls back to the template. The draft is never saved until you press **Save note**.
- **Goal helper** — breaks an annual goal into a handful of monthly milestones plus first tasks. You untick anything that does not fit; nothing is created until you approve it with **Add to goal**.

---

## Sample data

On the first start against a brand-new database, `openDatabase()` seeds sample data: 15 goals (5 annual goals with 10 monthly milestones) and 57 tasks spread across the current year, including completed history so the charts, streak, and heatmap are not empty. This happens only once — the database records an `initialized` flag after the first start.

You can remove the sample goals and tasks in two ways:

**1. From the app (recommended)**

Go to **Settings → Your data → Erase everything** and confirm. This permanently deletes every goal, milestone, task, saved daily note, and Daily Goal Board entry (time blocks, exercises, rest days, glasses and screen-time logs). Your display name, working year, and board targets (hydration target, glass size, screen limit, weekly rest days) stay. The action cannot be undone.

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

### Daily Goal Board (`/daily`)

The Daily Goal Board sets up one day in four moves — **Schedule**, **Workout**, **Hydration** and **Screen time** — and saves everything against the selected date.

**Header**

- Date picker with previous / next day and **Today** (defaults to today).
- **Overall day** ring: the rounded average of the four pillar percentages, plus how many pillars are met on that date.

**Setup cards**

Four cards show the live status of each pillar (pill, summary line, meta line) and open the matching setup panel. Each has a large animated SVG + Framer Motion icon that reacts on hover and tap, labelled with the card's text:

- **Schedule** — a clock whose hour and minute hands sweep in time with the real time.
- **Workout** — a dumbbell that lifts.
- **Hydration** — a droplet whose liquid fill tracks the real glasses progress for that date.
- **Screen time** — a phone with an hourglass that drains.

When a pillar goal is met the icon glows gold; when screen time is over the limit the screen card turns to a red over-limit state. The icons are decorative (`aria-hidden`), every card has a visible text label and an accessible button name, and reduced motion stops all of the icon animations. For hydration, the footer also has one-tap **Add glass** and **Undo** buttons for that date.

**Schedule — 24-hour time chart**

- 24-hour chart with a **Planned** lane and an **Actual** lane; colour-coded blocks by category (Focus, Study, Workout, Personal, Screen, Other).
- **Add block** opens the block dialog pre-filled with a suggested one-hour slot (the next full hour after now for today, the hour after the last block on other dates, or 09:00 when the day is empty).
- Drag a block to move it, drag its bottom edge to resize it (15-minute snap, minimum 15 minutes, stays inside the day), or click it to edit. `Escape` cancels an in-progress drag without saving.
- Tick the check on a block to mark it done; the actual lane fills in automatically with the planned times unless you recorded different actual start / finish times. Blocks with actual times show the shift (e.g. `+15m`).
- Overlapping planned blocks are flagged with a warning naming both blocks.
- A gold line marks the current time on today; the chart scrolls to keep the current time (or your first block) in view.
- The Schedule dialog lists the day's blocks with done toggles, edit and delete, and validates title, category, start/end times, and actual times (both or neither, end after start).

**Workout**

- Add exercises with type, sets (1–50), and either reps (1–1000) or duration in minutes (1–600), plus a time of day. Six quick-fill presets (Push-ups, Squats, Plank, Running, Stretching, Cycling) pre-fill the form and stay fully editable.
- Tick each exercise off individually; edit or delete any exercise.
- **Rest days:** mark any date as an explicit rest day, and/or choose weekly rest weekdays (Monday–Sunday). Weekly rest days make any matching date a rest day automatically and are labelled as such.
- **Weekly streak and week strip:** consecutive days counting back from the selected date, where a day counts if it is an explicit rest day, a weekly rest day, or has at least one completed exercise. Today is given grace until something is logged, and the Monday–Sunday strip marks each day as done (trained), rest, open (exercises planned, none completed yet), or empty (nothing logged).

**Hydration**

- User-set daily target (1–30 glasses) and glass size (50–2000 ml, with 200 / 250 / 300 / 500 / 750 ml presets).
- One tap adds a glass for the selected date, with **Undo** for the last glass.
- The ring fills like liquid up to the real progress (it stays full with an "extra" note past the target), the dots show glasses against the target, and the hero shows glasses, millilitres and glasses to go.

**Screen time**

- Manual entry only — Obsession never reads screen-time data from your device. Log hours and minutes per category: **Study**, **Social** and **Entertainment**.
- User-set daily limit (15–1440 minutes). The ring stays gold while the total is inside the limit and turns bright red (with an **Over limit** flag) the moment the total goes over it. It also shows a per-category breakdown and every logged entry (manual or focus) with delete.
- **Focus timer:** start a session from 15 / 25 / 45 / 60-minute presets or a custom 1–180 minutes. Countdown with Pause / Resume / Reset; it keeps running on the card while the dialog is closed. A finished session is logged for the date it started as Study screen time with the **Focus timer** source. The timer is not persisted across a page reload.
- While nothing is logged the card says **Not logged**; once something is logged within the limit it counts as met.

**History — weekly & monthly graphs**

- **Week** (Monday–Sunday containing the selected date) and **Month** (the calendar month of the selected date) toggles.
- Total pills for workouts completed, rest days, water glasses, screen time, and over-limit days.
- Three bar charts from real data: **Workouts** (completed exercises per day), **Hydration** (glasses per day with a dashed target line), and **Screen time** (minutes per day with a dashed limit line; bars over the limit are red).
- Hover / focus tooltips show that day's exact numbers (including the screen-time category split), axes use whole-number ticks, and a range with nothing recorded yet shows an empty-range message instead of blank charts.

**Data rules**

- Everything is stored per local date (`YYYY-MM-DD`); targets, glass size, screen limit and weekly rest days are shared across dates.
- Board preferences survive **Erase everything**; board entries are wiped by it (see [Sample data](#sample-data)).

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
- **Generate note** from the day's tasks and Daily Goal Board, **Preview** the rendered Markdown, edit the source, and **Save note**. The generated note includes a **Daily Goal Board** section with real numbers for schedule blocks, exercises, rest days, glasses, screen time, and overall day completion.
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
- Reduced-motion support: `prefers-reduced-motion` disables drip, ring, card, liquid-wave, hourglass-sand and gold-glow animations, and Framer Motion runs with `MotionConfig reducedMotion="user"` so the Daily Goal Board icons snap between states instead of springing.
- **Animated board icons:** the four Daily Goal Board setup icons are hand-built inline SVG + Framer Motion components. Each has a `whileHover` / `whileTap` spring, and its inner SVG reflects live data (clock hands track the real time, the dumbbell lifts, the droplet fills to the day's hydration progress, the hourglass drains with screen time). Icons are `aria-hidden`; the card title and button label carry the text. A met goal adds a gold `drop-shadow` glow.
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

### Daily Goal Board rules

- **Schedule** — met when the date has at least one time block and every block is ticked done. Percent is done ÷ planned blocks. Finishing a block without entering actual times copies the planned times into the Actual lane.
- **Workout** — a rest day (explicit or a weekly rest weekday) scores 100% and counts as met. Otherwise met when at least one exercise exists and all of them are ticked done; percent is completed ÷ planned exercises. An empty workout day is 0%.
- **Hydration** — met when glasses ≥ the daily target. Percent is capped at 100% for the pillar, and the ring stays full with an "extra" note above the target.
- **Screen time** — a "stay under" goal: met only when at least one entry is logged and the total is ≤ the daily limit (100%); anything over the limit scores 0% and turns the ring red. Nothing logged is 0%.
- **Overall day completion** is the rounded average of the four pillar percentages.
- **Weekly workout streak** counts consecutive days backwards from the selected date. A day qualifies if it is an explicit rest day, a weekly rest weekday, or has at least one completed exercise. For the real current date only, an empty today is skipped so the streak is not broken before the day is over.
- **History** sums/counts the actual rows for the displayed Monday–Sunday week or calendar month: completed exercises, rest days, glasses, screen minutes, days over the limit, and each day's totals for the three charts. Days with nothing logged count as zero.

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
│  ├─ board.ts                 Daily Goal Board queries: settings, blocks, workouts, rest days, hydration, screen logs, pillar scores, history
│  ├─ ai.ts                    ALL AI code: Ollama client, prompts, parsing, templates (incl. Daily Goal Board section), status check
│  ├─ pdf.ts                   Markdown → PDF rendering for note export (pdfkit)
│  ├─ dates.ts                 Local-date parsing/formatting helpers (no UTC surprises)
│  ├─ validation.ts            HttpError + request validation helpers
│  ├─ routes/
│  │  ├─ tasks.ts              GET/POST /api/tasks, PUT/DELETE /api/tasks/:id, POST /api/tasks/:id/toggle
│  │  ├─ goals.ts              CRUD for annual goals and monthly milestones
│  │  ├─ stats.ts              GET /api/stats?year=&month=
│  │  ├─ board.ts              Daily Goal Board API (settings, day, history, blocks, workout, hydration, screen)
│  │  ├─ notes.ts              Generate, read, save, delete, export Markdown/PDF
│  │  ├─ ai.ts                 GET /api/ai/status, POST /api/ai/goal-plan, POST /api/ai/goal-plan/apply
│  │  └─ settings.ts           GET/PUT /api/settings, POST /api/settings/sample-data, POST /api/settings/reset
│  └─ tests/
│     └─ api.test.ts           20 end-to-end API tests (node:test, in-memory SQLite, mocked Ollama)
│
└─ src/                        React 19 + Vite + TypeScript client
   ├─ main.tsx                 Font imports, BrowserRouter, StrictMode
   ├─ App.tsx                  Lazy-loaded routes, loading/error screens, title + scroll effects, providers, MotionConfig
   ├─ index.css                Tailwind v4 @theme tokens, fonts, component classes, board styles, reduced-motion rules
   ├─ types.ts                Shared client types
   ├─ pages/
   │  ├─ Dashboard.tsx         Rings, tiles, today's focus, momentum, charts, heatmap, next up
   │  ├─ DailyGoalBoard.tsx    Date picker, overall ring, setup cards, modal orchestration, focus timer, hydration quick-add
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
   │  ├─ board/
   │  │  ├─ SetupIcon.tsx      Animated SVG + Framer Motion icons (clock, dumbbell, droplet, phone + hourglass)
   │  │  ├─ TimeChart.tsx      24-hour planned/actual chart with drag, resize, overlap warning and now line
   │  │  ├─ SchedulePanel.tsx  Block add/edit form, day list, done toggles, delete
   │  │  ├─ WorkoutPanel.tsx   Exercise form and presets, tick off, rest days, weekly streak and week strip
   │  │  ├─ HydrationRing.tsx  Liquid-fill progress ring
   │  │  ├─ HydrationPanel.tsx Target, glass size, one-tap add/undo, dots
   │  │  ├─ ScreenRing.tsx     Gold → red over-limit ring with flag
   │  │  ├─ ScreenTimePanel.tsx Category log form, daily limit, entries, focus timer
   │  │  └─ BoardHistory.tsx   Week/month toggle, totals pills, three Recharts bar charts
   │  └─ charts/
   │     ├─ DailyLineChart.tsx, MonthlyBarChart.tsx, CategoryRadial.tsx, CompletionHeatmap.tsx
   ├─ context/
   │  ├─ AppDataContext.tsx    Goals, tasks, settings, refresh, data version counter
   │  └─ FeedbackContext.tsx   Toasts + confirm dialog provider
   ├─ hooks/
   │  ├─ useStats.ts           Fetches stats for year/month and refetches on data changes
   │  ├─ useTaskToggle.ts      Shared tick-off logic (including repeat toast)
   │  └─ useFocusTimer.ts      Wall-clock focus timer (start/pause/resume/reset, auto-log completion)
   └─ lib/
      ├─ api.ts                Typed fetch wrapper (ApiError, 204 → undefined for absent notes)
      ├─ board.ts              Pure board helpers (clock formatting, overlap check, suggested slot, tick helpers)
      ├─ constants.ts          Categories, priorities, repeats, artwork presets, labels, board presets
      └─ dates.ts              Date formatting, due-date wording, calendar helpers
```

---

## Data model

SQLite file at `data/obsession.db` (WAL mode, foreign keys on) with nine tables — four for goals, tasks, notes and settings, and five for the Daily Goal Board:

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

**`time_blocks`** — Daily Goal Board schedule, one row per planned block on a date

| Column | Notes |
| --- | --- |
| `id` | Integer primary key |
| `date` | `YYYY-MM-DD` (local) |
| `title` | Required, up to 80 characters |
| `category` | `focus`, `study`, `workout`, `personal`, `screen`, `other` |
| `start_min`, `end_min` | Minutes after midnight (`end_min` 1–1440, must be after `start_min`) |
| `actual_start_min`, `actual_end_min` | Optional real times; both `NULL` or both set, end after start. Ticking a block done copies the planned times when these are empty |
| `completed` | `0` / `1` |
| `created_at`, `updated_at` | Local ISO timestamps |

**`workout_items`** — exercises planned for a date

| Column | Notes |
| --- | --- |
| `id` | Integer primary key |
| `date` | `YYYY-MM-DD` |
| `exercise` | Required, up to 80 characters |
| `sets` | `1–50` |
| `reps` | `1–1000`, or `NULL` when the exercise is timed |
| `duration_min` | `1–600`, or `NULL` when the exercise is rep-based. A table check enforces exactly one of `reps` / `duration_min` |
| `time_of_day` | `HH:MM`, default `18:00` |
| `completed`, `completed_at` | Tick state and local timestamp |
| `created_at`, `updated_at` | Local ISO timestamps |

**`workout_days`** — explicit rest days: `date` (primary key), `is_rest` (`0`/`1`), `updated_at`. Removing an explicit rest day deletes its row. Weekly rest weekdays live in settings instead.

**`hydration_days`** — glasses per date: `date` (primary key), `glasses` (`≥ 0`), `updated_at`. The API accepts `delta: 1` (add) or `delta: -1` (undo); undo at zero stays at zero.

**`screen_logs`** — manually logged screen time and finished focus sessions

| Column | Notes |
| --- | --- |
| `id` | Integer primary key |
| `date` | `YYYY-MM-DD` |
| `category` | `study`, `social`, or `entertainment` |
| `minutes` | `1–1440` |
| `source` | `manual` or `focus` (a completed focus timer logs as `study`) |
| `created_at` | Local ISO timestamp |

**`settings`** — key/value pairs. Core keys: `display_name`, `active_year`, `initialized`. Daily Goal Board keys:

| Key | Default | Range / format |
| --- | --- | --- |
| `board_hydration_target` | `8` | whole number `1–30` glasses |
| `board_glass_size_ml` | `250` | whole number `50–2000` ml |
| `board_screen_limit_min` | `180` | whole number `15–1440` minutes |
| `board_rest_days` | `[]` | JSON array of ISO weekdays (`1` = Monday … `7` = Sunday) |

Deleting an annual goal cascades to its monthly milestones; tasks that pointed at any deleted goal stay in your list with `goal_id = NULL`. **Erase everything** clears the five board tables along with goals, tasks and notes, but leaves `settings` (including the four board keys) intact.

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
| `POST /api/notes/generate` | Generate a draft note for `{ date }` from tasks and that day's board data (`source: "ai"` or `"template"` + `warning`) |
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
| `POST /api/settings/reset` | Erase goals, tasks, notes and board entries (board settings stay) — requires `{ "confirm": true }` |
| `GET /api/board/settings` | Hydration target, glass size, screen limit and weekly rest weekdays |
| `PUT /api/board/settings` | Update any of `hydrationTarget` (1–30), `glassSizeMl` (50–2000), `screenLimitMin` (15–1440), `restDays` (array of ISO weekdays 1–7) |
| `GET /api/board/day/:date` | Everything for one date: blocks, exercises, rest state, glasses, screen logs and the four pillar scores |
| `GET /api/board/history?date=` | Monday–Sunday week and calendar month summaries for the date's range (defaults to today) |
| `POST /api/board/blocks` | Create a time block (`date`, `title`, `category`, `startMin`, `endMin`, optional `actualStartMin`/`actualEndMin`, `completed`) |
| `PUT /api/board/blocks/:id` | Edit a block or tick it done (done without actual times copies planned times) |
| `DELETE /api/board/blocks/:id` | Delete a block |
| `POST /api/board/workout` | Add an exercise (`date`, `exercise`, `sets`, `reps` or `durationMin`, `timeOfDay`, optional `completed`) |
| `PUT /api/board/workout/rest/:date` | Set or clear an explicit rest day with `{ "isRest": true \| false }` |
| `PUT /api/board/workout/:id` | Edit or tick an exercise |
| `DELETE /api/board/workout/:id` | Delete an exercise |
| `POST /api/board/hydration/:date` | Add or undo a glass with `{ "delta": 1 \| -1 }`; returns `{ date, glasses }` |
| `POST /api/board/screen` | Log screen time (`date`, `category`, `minutes`, optional `source: "manual" \| "focus"`) |
| `DELETE /api/board/screen/:id` | Delete a screen-time entry |

Unknown `/api/*` routes return a JSON `404`, never the HTML shell.

---

## Tests

```bash
npm test
```

The suite (`server/tests/api.test.ts`) starts the Express app on an ephemeral port with an in-memory SQLite database and covers 20 areas:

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
12. Board settings: defaults, validation and partial updates.
13. Board schedule: time block CRUD, validation, planned vs actual and completion.
14. Board workout: items, ticking, rest days, weekly streak and week strip.
15. Board hydration: add, undo, clamping, goal and day isolation.
16. Board screen time: manual logs, categories, totals, over-limit and focus source.
17. Board history: weekly and monthly zero-filled summaries from real data.
18. Board data is cleared by reset while board settings survive.
19. Daily note: template includes real board data and rest days.
20. Daily note: AI prompt carries board data, and responses without the board section fall back to the template.

The tests make no network calls: Ollama paths are exercised with a locally mocked HTTP server, and `AI_ENABLED=false` / mock base URLs are used for the rest.

---

## Design notes

- **Tokens only.** Colours and fonts are defined once in `src/index.css` under Tailwind v4's `@theme` (ink `#150503`/`#260A06`, vermilion-graded blood `#9E1B08`/`#C53310`, gold `#FFD700`/`#FFE066`, cream `#FFF3C4`). Components use token utilities or `color-mix()` over those variables; no stray hex values.
- **Motion with care.** Animations use `transform`, `opacity`, and `background-position` (liquid ring fill and drip accents) — never `transition: all`, and never animated width/height/top/left. The Daily Goal Board time chart moves blocks with GPU `transform` and a per-block CSS variable rather than animating layout offsets; its icons combine Framer Motion springs (`whileHover` / `whileTap`) with CSS keyframes for the clock sweep, dumbbell float, droplet wave, hourglass sand and gold-glow pulse. Under `prefers-reduced-motion: reduce` those keyframes are switched off, transitions are set to `none`, and `MotionConfig reducedMotion="user"` makes the icons snap between hover/press states instead of springing.
- **Board-specific visuals.** The 24-hour chart, setup cards, liquid hydration ring, screen-time ring (gold inside the limit, blood-red with an alarm glow over it), history charts and modal panels all live under the `/* Daily Goal Board */` sections of `src/index.css`. Recharts axes and tooltips are styled with the same ink/gold/blood/cream tokens.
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
