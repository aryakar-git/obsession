/**
 * AI module for Obsession.
 *
 * This is the ONLY file that talks to an AI provider. It currently uses a local
 * Ollama model (configured in .env). To swap in a cloud API later, replace
 * `callOllama` + `checkAiStatus` (and adjust config in `getAiConfig`); the
 * prompt builders, response validation and template fallbacks stay the same.
 *
 * Every AI feature degrades gracefully: when Ollama is disabled, unreachable,
 * slow, or returns something unusable, we fall back to a deterministic template
 * and return a `warning` explaining what happened.
 */
import type { Category, Priority, RepeatOption } from './db.js';
import {
  addDays,
  isValidDateStr,
  lastDayOfMonthStr,
  pad2,
  parseDateStr,
  todayStr,
} from './dates.js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface AiConfig {
  enabled: boolean;
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

export function getAiConfig(): AiConfig {
  const enabledRaw = (process.env.AI_ENABLED ?? 'true').trim().toLowerCase();
  const timeout = Number(process.env.OLLAMA_TIMEOUT_MS);
  return {
    enabled: !['false', '0', 'off', 'no'].includes(enabledRaw),
    baseUrl: (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, ''),
    model: (process.env.OLLAMA_MODEL || 'llama3.2').trim(),
    timeoutMs: Number.isFinite(timeout) && timeout >= 1000 ? Math.floor(timeout) : 45000,
  };
}

function describeAiError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError') return 'the request timed out';
    const cause = (err as Error & { cause?: { code?: string } }).cause;
    if (cause?.code === 'ECONNREFUSED') return 'connection refused';
    if (cause?.code === 'ENOTFOUND') return 'host not found';
    if (cause?.code === 'EHOSTUNREACH') return 'host unreachable';
    return err.message.slice(0, 160);
  }
  return 'unknown error';
}

interface OllamaMessage {
  role: 'system' | 'user';
  content: string;
}

async function callOllama(
  messages: OllamaMessage[],
  opts: { json?: boolean; timeoutMs?: number } = {},
): Promise<string> {
  const config = getAiConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? config.timeoutMs);
  try {
    const res = await fetch(`${config.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        messages,
        stream: false,
        ...(opts.json ? { format: 'json' } : {}),
        options: { temperature: opts.json ? 0.4 : 0.7 },
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      if (res.status === 404) throw new Error(`model "${config.model}" is not installed in Ollama`);
      throw new Error(`Ollama responded with ${res.status}${detail ? `: ${detail.slice(0, 120)}` : ''}`);
    }
    const data = (await res.json()) as { message?: { content?: string }; response?: string };
    const text = (data.message?.content ?? data.response ?? '').trim();
    if (!text) throw new Error('Ollama returned an empty response');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export interface AiStatus {
  enabled: boolean;
  reachable: boolean;
  model: string;
  baseUrl: string;
  modelAvailable: boolean;
  models: string[];
  error: string | null;
}

/** Live check of the Ollama server (used by Settings). Never throws. */
export async function checkAiStatus(): Promise<AiStatus> {
  const config = getAiConfig();
  const base: AiStatus = {
    enabled: config.enabled,
    reachable: false,
    model: config.model,
    baseUrl: config.baseUrl,
    modelAvailable: false,
    models: [],
    error: null,
  };
  if (!config.enabled) {
    return { ...base, error: 'AI is turned off (AI_ENABLED=false in .env).' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(config.timeoutMs, 5000));
  try {
    const res = await fetch(`${config.baseUrl}/api/tags`, { signal: controller.signal });
    if (!res.ok) throw new Error(`Ollama responded with ${res.status}`);
    const data = (await res.json()) as { models?: { name?: string }[] };
    const models = (data.models ?? []).map((m) => String(m.name ?? '')).filter(Boolean);
    const modelAvailable = models.some((m) => m === config.model || m.startsWith(`${config.model}:`) || m.split(':')[0] === config.model);
    return { ...base, reachable: true, models, modelAvailable };
  } catch (err) {
    return { ...base, error: describeAiError(err) };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

export interface NoteTask {
  id: number;
  title: string;
  priority: Priority;
  dueDate: string | null;
  repeat: RepeatOption;
  goalTitle: string | null;
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
const PRIORITY_LABEL: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' };

function prettyDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function shortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function duePhrase(task: NoteTask, date: string): string | null {
  if (!task.dueDate) return null;
  if (task.dueDate < date) return `overdue since ${shortDate(task.dueDate)}`;
  if (task.dueDate === date) return 'due today';
  return `due ${shortDate(task.dueDate)}`;
}

/** Orders pending tasks for the day: overdue/due-today first, then priority, then due date. */
export function orderTasksForDay<T extends Pick<NoteTask, 'priority' | 'dueDate' | 'id'>>(tasks: T[], date: string): T[] {
  return [...tasks].sort((a, b) => {
    const aDue = a.dueDate !== null && a.dueDate <= date ? 0 : 1;
    const bDue = b.dueDate !== null && b.dueDate <= date ? 0 : 1;
    if (aDue !== bDue) return aDue - bDue;
    const pr = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pr !== 0) return pr;
    if (a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1;
      if (b.dueDate === null) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    return a.id - b.id;
  });
}

function stripCodeFences(text: string): string {
  let t = text.trim();
  const fence = /^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n```\s*$/;
  const m = t.match(fence);
  if (m) t = m[1].trim();
  return t.replace(/^```[a-zA-Z0-9_-]*\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
}

// ---------------------------------------------------------------------------
// Daily note
// ---------------------------------------------------------------------------

export interface NoteBoardBlock {
  title: string;
  category: string;
  startMin: number;
  endMin: number;
  completed: boolean;
  actualStartMin: number | null;
  actualEndMin: number | null;
}

export interface NoteBoardWorkoutItem {
  exercise: string;
  sets: number;
  reps: number | null;
  durationMin: number | null;
  timeOfDay: string;
  completed: boolean;
}

export interface NoteBoard {
  schedule: { blocks: NoteBoardBlock[]; done: number; total: number };
  workout: {
    items: NoteBoardWorkoutItem[];
    isRest: boolean;
    restLabel: string | null;
    done: number;
    total: number;
    streak: number;
  };
  hydration: {
    glasses: number;
    target: number;
    glassSizeMl: number;
    totalMl: number;
    targetMl: number;
    met: boolean;
  };
  screen: {
    totalMinutes: number;
    limitMinutes: number;
    byCategory: { study: number; social: number; entertainment: number };
    met: boolean;
    overLimit: boolean;
  };
  progress: {
    schedulePercent: number;
    workoutPercent: number;
    hydrationPercent: number;
    screenPercent: number;
    overall: number;
  };
}

export interface DailyNoteInput {
  date: string;
  pending: NoteTask[];
  completed: NoteTask[];
  board?: NoteBoard;
}

export interface GeneratedNote {
  date: string;
  content: string;
  source: 'ai' | 'template';
  model: string | null;
  warning: string | null;
}

const MOTIVATIONS = [
  'Discipline is the quiet fire that turns intention into legacy.',
  'Small steps, taken daily, carve mountains.',
  'Do the next right thing, and let momentum do the rest.',
  'Your future is built in the hours nobody applauds.',
  'Start where you are; the path reveals itself to those who move.',
  'Courage is not loud. It is the task you begin anyway.',
  'Gold is refined by fire; greatness by repetition.',
  'One honest hour of focus outweighs a day of worry.',
  'Protect your attention; it is the throne of your ambition.',
  'Finish today well, and tomorrow will greet you stronger.',
];

function motivationForDate(date: string): string {
  let hash = 0;
  for (let i = 0; i < date.length; i += 1) hash = (hash * 31 + date.charCodeAt(i)) % 100000;
  return MOTIVATIONS[hash % MOTIVATIONS.length];
}

function templateTaskLine(task: NoteTask, date: string): string {
  const parts = [`${PRIORITY_LABEL[task.priority]} priority`];
  const due = duePhrase(task, date);
  if (due) parts.push(due);
  if (task.goalTitle) parts.push(task.goalTitle);
  return parts.join(', ');
}

function clockLabel(minutes: number): string {
  if (minutes >= 1440) return '24:00';
  const m = Math.max(0, Math.round(minutes));
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

function workoutMeasure(item: NoteBoardWorkoutItem): string {
  if (item.reps !== null) return `${item.sets} × ${item.reps} reps`;
  return `${item.sets} × ${durationLabel(item.durationMin ?? 0)}`;
}

/** Bullet lines describing the Daily Goal Board for the template note. */
function buildBoardTemplateLines(board: NoteBoard | undefined): string[] {
  const lines: string[] = ['## Daily Goal Board'];
  if (!board) {
    lines.push('_No board data was recorded for this day._', '');
    return lines;
  }
  const { schedule, workout, hydration, screen, progress } = board;

  if (schedule.total === 0) {
    lines.push('- **Schedule:** no time blocks planned (0%).');
  } else {
    lines.push(`- **Schedule:** ${schedule.done} of ${schedule.total} time blocks done (${progress.schedulePercent}%).`);
    for (const b of schedule.blocks) {
      const status = b.completed ? 'done' : 'not done';
      const actual =
        b.actualStartMin !== null && b.actualEndMin !== null
          ? `; actual ${clockLabel(b.actualStartMin)}–${clockLabel(b.actualEndMin)}`
          : '';
      lines.push(`  - ${clockLabel(b.startMin)}–${clockLabel(b.endMin)} ${b.title} (${b.category}) — ${status}${actual}`);
    }
  }

  if (workout.isRest) {
    const reason = workout.restLabel ? ` (${workout.restLabel})` : '';
    lines.push(`- **Workout:** Rest day${reason} — ${workout.streak}-day streak.`);
  } else if (workout.total === 0) {
    lines.push(`- **Workout:** no exercises planned — ${workout.streak}-day streak.`);
  } else {
    lines.push(`- **Workout:** ${workout.done} of ${workout.total} exercises done (${progress.workoutPercent}%) — ${workout.streak}-day streak.`);
    for (const item of workout.items) {
      lines.push(`  - ${item.exercise} — ${workoutMeasure(item)} at ${item.timeOfDay} — ${item.completed ? 'done' : 'not done'}`);
    }
  }

  lines.push(
    `- **Hydration:** ${hydration.glasses} of ${hydration.target} glasses (${hydration.totalMl} of ${hydration.targetMl} ml) — ${hydration.met ? 'goal met' : 'goal not met'}.`,
  );

  const screenParts = (['study', 'social', 'entertainment'] as const)
    .map((c) => `${c} ${screen.byCategory[c]} min`)
    .join(', ');
  if (screen.totalMinutes === 0) {
    lines.push(`- **Screen time:** no screen time logged (limit ${screen.limitMinutes} min; ${screenParts}).`);
  } else {
    const verdict = screen.overLimit
      ? `over the limit by ${screen.totalMinutes - screen.limitMinutes} min`
      : 'within the limit';
    lines.push(`- **Screen time:** ${screen.totalMinutes} of ${screen.limitMinutes} min (${verdict}; ${screenParts}).`);
  }

  lines.push(
    `- **Overall day completion:** ${progress.overall}% (schedule ${progress.schedulePercent}%, workout ${progress.workoutPercent}%, hydration ${progress.hydrationPercent}%, screen time ${progress.screenPercent}%).`,
  );
  lines.push('');
  return lines;
}

function boardPromptData(board: NoteBoard | undefined): string {
  if (!board) return '(no board data recorded for this date)';
  return buildBoardTemplateLines(board).slice(1).join('\n').trim();
}

export function buildTemplateNote(input: DailyNoteInput): string {
  const { date } = input;
  const ordered = orderTasksForDay(input.pending, date);
  const top3 = ordered.slice(0, 3);
  const lines: string[] = [`# Daily Vision — ${prettyDate(date)}`, ''];

  lines.push('## Top 3 priorities');
  if (top3.length === 0) {
    lines.push('_No pending tasks. Use today to rest, reflect, or get ahead._');
  } else {
    top3.forEach((t, i) => lines.push(`${i + 1}. **${t.title}** — ${templateTaskLine(t, date)}`));
  }
  lines.push('');

  lines.push('## Pending tasks');
  if (ordered.length === 0) {
    lines.push('_No pending tasks — a rare and golden moment._');
  } else {
    for (const t of ordered) lines.push(`- [ ] **${t.title}** — ${templateTaskLine(t, date)}`);
  }
  lines.push('');

  lines.push('## Completed');
  if (input.completed.length === 0) {
    lines.push('_Nothing completed yet on this day. The page is still blank._');
  } else {
    for (const t of input.completed) {
      const goal = t.goalTitle ? ` — ${t.goalTitle}` : '';
      lines.push(`- [x] ${t.title}${goal}`);
    }
  }
  lines.push('');

  lines.push(...buildBoardTemplateLines(input.board));

  lines.push('## Suggested order');
  if (ordered.length === 0) {
    lines.push('_Nothing to order. Enjoy the space._');
  } else {
    ordered.forEach((t, i) => lines.push(`${i + 1}. **${t.title}** — ${templateTaskLine(t, date)}`));
  }
  lines.push('');

  lines.push('## Motivation');
  lines.push(`> ${motivationForDate(date)}`);
  lines.push('');

  return lines.join('\n');
}

function buildNotePrompt(input: DailyNoteInput): OllamaMessage[] {
  const ordered = orderTasksForDay(input.pending, input.date);
  const pendingBlock =
    ordered.length === 0
      ? '(no pending tasks)'
      : ordered
          .map((t) => {
            const bits = [`priority: ${t.priority}`];
            if (t.dueDate) bits.push(`due: ${t.dueDate}${t.dueDate < input.date ? ' (overdue)' : t.dueDate === input.date ? ' (due today)' : ''}`);
            if (t.goalTitle) bits.push(`goal: ${t.goalTitle}`);
            return `- ${t.title} [${bits.join(' | ')}]`;
          })
          .join('\n');
  const completedBlock =
    input.completed.length === 0
      ? '(nothing completed on this date)'
      : input.completed.map((t) => `- ${t.title}${t.goalTitle ? ` [goal: ${t.goalTitle}]` : ''}`).join('\n');

  const system = [
    'You are the note-keeper for Obsession, a goal-planning app with a dramatic vermilion-and-gold aesthetic.',
    'Write a concise, focused daily note in Markdown for the date provided.',
    'Ground every task and board detail strictly in the data given: never invent tasks, goals, exercises, blocks, dates or numbers.',
    'Output Markdown only — no code fences, no commentary before or after the note.',
  ].join(' ');

  const user = [
    `Date: ${prettyDate(input.date)} (${input.date})`,
    '',
    'Pending tasks, already ordered by urgency and priority:',
    pendingBlock,
    '',
    'Tasks completed on this date:',
    completedBlock,
    '',
    'Daily Goal Board data for this date (schedule blocks, workout, hydration, screen time, overall completion):',
    boardPromptData(input.board),
    '',
    'Write the note with exactly these sections, in this order:',
    `# Daily Vision — ${prettyDate(input.date)}`,
    '## Top 3 priorities — choose the three most important pending tasks from the list (or fewer if fewer exist; if none, say so briefly).',
    '## Pending tasks — every pending task as a Markdown checkbox item "- [ ] ..." with priority, due status and goal when known.',
    '## Completed — every task completed on this date as "- [x] ..." (if none, one short sentence).',
    '## Daily Goal Board — one bullet for each pillar (Schedule, Workout, Hydration, Screen time) using the exact numbers above, plus overall day completion; if a pillar has nothing recorded, say so briefly. Do not invent data.',
    '## Suggested order — a numbered practical order for working through the pending tasks, best first, each with a short reason such as overdue, due today or high priority.',
    '## Motivation — one short, original, encouraging line (at most 20 words).',
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function isValidNoteMarkdown(content: string): boolean {
  if (content.trim().length < 20) return false;
  return (
    /^##\s+Top 3 priorities\s*$/im.test(content) &&
    /^##\s+Pending tasks\s*$/im.test(content) &&
    /^##\s+Completed\b/im.test(content) &&
    /^##\s+Daily Goal Board\b/im.test(content) &&
    /^##\s+Suggested order\s*$/im.test(content) &&
    /^##\s+Motivation\b/im.test(content)
  );
}

export async function generateDailyNote(input: DailyNoteInput): Promise<GeneratedNote> {
  const config = getAiConfig();
  const template = (warning: string): GeneratedNote => ({
    date: input.date,
    content: buildTemplateNote(input),
    source: 'template',
    model: null,
    warning,
  });

  if (!config.enabled) {
    return template('AI is turned off in .env (AI_ENABLED=false), so this note was built from the built-in template.');
  }

  try {
    const raw = await callOllama(buildNotePrompt(input));
    const content = stripCodeFences(raw);
    if (!isValidNoteMarkdown(content)) {
      return template('The AI response came back incomplete, so this note was built from the built-in template.');
    }
    return { date: input.date, content, source: 'ai', model: config.model, warning: null };
  } catch (err) {
    return template(
      `Ollama wasn't available at ${config.baseUrl} (${describeAiError(err)}), so this note was built from the built-in template.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Goal helper — annual goal -> monthly milestones + daily tasks
// ---------------------------------------------------------------------------

export interface PlanGoalInput {
  id?: number;
  title: string;
  description: string;
  category: Category;
  year: number;
  targetDate: string | null;
}

export interface PlanMilestone {
  title: string;
  description: string;
  month: number;
  targetDate: string;
}

export interface PlanTask {
  title: string;
  priority: Priority;
  dueDate: string | null;
  repeat: RepeatOption;
  milestoneIndex: number | null;
}

export interface GoalPlan {
  milestones: PlanMilestone[];
  tasks: PlanTask[];
}

export interface GeneratedPlan extends GoalPlan {
  source: 'ai' | 'template';
  model: string | null;
  warning: string | null;
}

interface PlaybookPhase {
  title: string;
  description: string;
}

interface PlaybookTask {
  title: string;
  priority: Priority;
  repeat: RepeatOption;
}

const PLAYBOOKS: Record<Category, { phases: PlaybookPhase[]; tasks: PlaybookTask[] }> = {
  Career: {
    phases: [
      { title: 'Define the win', description: 'Write down what finished looks like and the one number that proves it.' },
      { title: 'Ship the first version', description: 'Move from planning to a rough, real deliverable.' },
      { title: 'Get feedback and refine', description: 'Put the work in front of people and sharpen the weakest part.' },
      { title: 'Launch and share', description: 'Publish, present or ship the result and tell the people who matter.' },
    ],
    tasks: [
      { title: 'Write a one-page definition of done', priority: 'high', repeat: 'none' },
      { title: 'List the first five concrete deliverables', priority: 'high', repeat: 'none' },
      { title: 'Block two deep-work sessions on the calendar', priority: 'medium', repeat: 'weekly' },
      { title: 'Draft the first rough version', priority: 'high', repeat: 'none' },
      { title: 'Ask two trusted people for feedback', priority: 'medium', repeat: 'none' },
      { title: 'Polish the weakest section', priority: 'medium', repeat: 'none' },
      { title: 'Publish or present the finished work', priority: 'high', repeat: 'none' },
    ],
  },
  Health: {
    phases: [
      { title: 'Baseline and set the plan', description: 'Measure where you are and choose a weekly rhythm that fits real life.' },
      { title: 'Build the weekly rhythm', description: 'Stack consistent sessions and protect sleep and recovery.' },
      { title: 'Raise the intensity', description: 'Add one meaningful challenge each week and track how you respond.' },
      { title: 'Peak and sustain', description: 'Hit the target, then lock in the habits that keep it.' },
    ],
    tasks: [
      { title: 'Book a baseline check-up or fitness test', priority: 'high', repeat: 'none' },
      { title: 'Schedule three training sessions this week', priority: 'high', repeat: 'weekly' },
      { title: 'Track meals and sleep for seven days', priority: 'medium', repeat: 'none' },
      { title: 'Add one longer session to the week', priority: 'medium', repeat: 'weekly' },
      { title: 'Plan recovery and mobility work', priority: 'low', repeat: 'weekly' },
      { title: 'Review energy levels and adjust the plan', priority: 'medium', repeat: 'none' },
      { title: 'Celebrate progress with a favorite healthy meal', priority: 'low', repeat: 'none' },
    ],
  },
  Finance: {
    phases: [
      { title: 'Know your numbers', description: 'List income, spending, debts and what you want to protect.' },
      { title: 'Automate the basics', description: 'Make saving and bill paying automatic.' },
      { title: 'Close the gap', description: 'Find the leaks and move extra money toward the target.' },
      { title: 'Review and protect', description: 'Check progress and lock in the habits that keep it.' },
    ],
    tasks: [
      { title: 'List income, spending and debts in one place', priority: 'high', repeat: 'none' },
      { title: 'Set a monthly savings target', priority: 'high', repeat: 'none' },
      { title: 'Automate a transfer for payday', priority: 'medium', repeat: 'monthly' },
      { title: 'Cancel one unused subscription', priority: 'medium', repeat: 'none' },
      { title: 'Review spending after two weeks', priority: 'medium', repeat: 'none' },
      { title: 'Move any surplus into savings', priority: 'high', repeat: 'none' },
      { title: 'Schedule a monthly money check-in', priority: 'low', repeat: 'monthly' },
    ],
  },
  Learning: {
    phases: [
      { title: 'Choose the path', description: 'Pick the one skill or subject that matters most and gather your core resources.' },
      { title: 'Study the fundamentals', description: 'Build a steady study habit and cover the basics.' },
      { title: 'Practice out loud', description: 'Apply what you learn through exercises and explaining it.' },
      { title: 'Teach or apply it', description: 'Produce something real that proves the learning.' },
    ],
    tasks: [
      { title: 'Pick one primary resource and finish the first chapter', priority: 'high', repeat: 'none' },
      { title: 'Schedule twenty minutes of study daily', priority: 'high', repeat: 'daily' },
      { title: 'Make flashcards for the key ideas', priority: 'medium', repeat: 'none' },
      { title: 'Complete one practice exercise', priority: 'high', repeat: 'none' },
      { title: 'Explain the topic to someone else', priority: 'medium', repeat: 'none' },
      { title: 'Build a small project that uses it', priority: 'high', repeat: 'none' },
      { title: 'Write a short summary of what you learned', priority: 'low', repeat: 'none' },
    ],
  },
  Relationships: {
    phases: [
      { title: 'Open the calendar', description: 'Make time for the people who matter before the week fills itself.' },
      { title: 'Create the ritual', description: 'Turn good intentions into a recurring moment.' },
      { title: 'Deepen the connection', description: 'Ask better questions and share something real.' },
      { title: 'Reflect and celebrate', description: 'Notice what changed and plan the next season together.' },
    ],
    tasks: [
      { title: 'Pick a recurring day for quality time', priority: 'high', repeat: 'weekly' },
      { title: 'Plan a screen-free evening', priority: 'medium', repeat: 'none' },
      { title: 'Send a thoughtful message to someone I appreciate', priority: 'low', repeat: 'none' },
      { title: 'Ask one deeper question than usual', priority: 'medium', repeat: 'none' },
      { title: 'Schedule a shared outing', priority: 'medium', repeat: 'none' },
      { title: 'Write a short thank-you note', priority: 'low', repeat: 'none' },
      { title: 'Plan next month’s time together', priority: 'medium', repeat: 'none' },
    ],
  },
  Creativity: {
    phases: [
      { title: 'Gather sparks', description: 'Collect references and give the idea somewhere to land.' },
      { title: 'Start the piece', description: 'Make the first imperfect version before the inner critic wakes up.' },
      { title: 'Shape the middle', description: 'Refine the details that carry the work.' },
      { title: 'Finish and share', description: 'Complete it, sign it and let people see it.' },
    ],
    tasks: [
      { title: 'Collect five references for inspiration', priority: 'medium', repeat: 'none' },
      { title: 'Sketch a rough first draft', priority: 'high', repeat: 'none' },
      { title: 'Book a 25-minute creative session', priority: 'high', repeat: 'daily' },
      { title: 'Make the ugliest possible first version', priority: 'medium', repeat: 'none' },
      { title: 'Share a work-in-progress with a friend', priority: 'medium', repeat: 'none' },
      { title: 'Refine the details that matter most', priority: 'high', repeat: 'none' },
      { title: 'Finish, sign and share the work', priority: 'high', repeat: 'none' },
    ],
  },
  Personal: {
    phases: [
      { title: 'Name the intention', description: 'Get clear on why this matters and what it looks like.' },
      { title: 'Design the routine', description: 'Choose small actions that make the goal inevitable.' },
      { title: 'Keep the promise', description: 'Show up consistently and remove friction.' },
      { title: 'Reflect and celebrate', description: 'Review the wins, learn from the slips and set the next step.' },
    ],
    tasks: [
      { title: 'Write why this goal matters to me', priority: 'medium', repeat: 'none' },
      { title: 'Choose three weekly actions', priority: 'high', repeat: 'none' },
      { title: 'Put those actions on the calendar', priority: 'medium', repeat: 'weekly' },
      { title: 'Clear one obstacle from my space', priority: 'low', repeat: 'none' },
      { title: 'Track my streak for one week', priority: 'medium', repeat: 'none' },
      { title: 'Review what worked and what slipped', priority: 'medium', repeat: 'none' },
      { title: 'Plan next week before it starts', priority: 'low', repeat: 'weekly' },
    ],
  },
};

export interface PlanWindow {
  startMonth: number;
  endMonth: number;
  months: number[];
  rangeStart: string;
  rangeEnd: string;
}

/** Works out the planning window (months + date range) for a goal. */
export function planWindow(goal: PlanGoalInput, now: Date = new Date()): PlanWindow {
  const today = todayStr(now);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  let startMonth = goal.year === currentYear ? currentMonth : 1;
  let endMonth = 12;
  if (goal.targetDate && isValidDateStr(goal.targetDate)) {
    const [ty, tm] = goal.targetDate.split('-').map(Number);
    if (ty === goal.year) endMonth = tm;
  }
  if (goal.year < currentYear) {
    startMonth = 1;
  }
  if (endMonth < startMonth) endMonth = startMonth;

  const span = endMonth - startMonth + 1;
  const count = span >= 4 ? 4 : 3;
  const months = Array.from({ length: count }, (_, i) =>
    Math.round(startMonth + ((endMonth - startMonth) * i) / (count - 1)),
  );

  let rangeStart = today;
  let rangeEnd = addDays(today, 14);
  if (goal.year > currentYear) {
    rangeStart = `${goal.year}-${pad2(startMonth)}-10`;
    rangeEnd = goal.targetDate && goal.targetDate >= rangeStart ? goal.targetDate : lastDayOfMonthStr(goal.year, endMonth);
  } else if (goal.year === currentYear) {
    const monthEnd = lastDayOfMonthStr(goal.year, endMonth);
    const validTarget = goal.targetDate && goal.targetDate >= today ? goal.targetDate : null;
    rangeEnd = validTarget ?? (monthEnd >= today ? monthEnd : addDays(today, 14));
  }
  if (rangeEnd < rangeStart) rangeEnd = rangeStart;

  return { startMonth, endMonth, months, rangeStart, rangeEnd };
}

function phaseIndexes(count: number): number[] {
  return count >= 4 ? [0, 1, 2, 3] : [0, 1, 3];
}

export function buildTemplatePlan(goal: PlanGoalInput, now: Date = new Date()): GoalPlan {
  const playbook = PLAYBOOKS[goal.category] ?? PLAYBOOKS.Personal;
  const win = planWindow(goal, now);
  const count = win.months.length;
  const phases = phaseIndexes(count).map((i) => playbook.phases[i]);

  const milestones: PlanMilestone[] = win.months.map((month, i) => {
    const phase = phases[i];
    const rawTitle = `${phase.title} — ${goal.title}`;
    const title = rawTitle.length > 140 ? `${rawTitle.slice(0, 137).trimEnd()}…` : rawTitle;
    const monthKey = `${goal.year}-${pad2(month)}`;
    const targetDate =
      goal.targetDate && goal.targetDate.slice(0, 7) === monthKey
        ? goal.targetDate
        : lastDayOfMonthStr(goal.year, month);
    return { title, description: phase.description, month, targetDate };
  });

  const totalDays = Math.max(
    1,
    Math.round((parseDateStr(win.rangeEnd).getTime() - parseDateStr(win.rangeStart).getTime()) / 86400000),
  );
  const tasks: PlanTask[] = playbook.tasks.map((t, i) => {
    const offset = Math.round((totalDays * (i + 1)) / playbook.tasks.length);
    const dueDate = addDays(win.rangeStart, Math.min(totalDays, offset));
    const milestoneIndex = Math.min(count - 1, Math.floor((i * count) / playbook.tasks.length));
    return { title: t.title, priority: t.priority, dueDate, repeat: t.repeat, milestoneIndex };
  });

  return { milestones, tasks };
}

function buildPlanPrompt(goal: PlanGoalInput, now: Date): OllamaMessage[] {
  const win = planWindow(goal, now);
  const today = todayStr(now);
  const system = [
    'You are a goal-planning strategist for Obsession, a goal-planning app.',
    'You break a single annual goal into concrete monthly milestones and actionable tasks.',
    'Use only the goal provided. Return ONLY valid JSON matching the requested shape — no markdown, no commentary.',
  ].join(' ');
  const user = [
    `Today: ${today}`,
    `Annual goal: ${goal.title}`,
    `Category: ${goal.category}`,
    `Why it matters: ${goal.description || '(not given)'}`,
    `Target date: ${goal.targetDate ?? `${goal.year}-12-31`}`,
    `Planning year: ${goal.year}`,
    `Planning months: ${win.startMonth} through ${win.endMonth} (months 1-12)`,
    `Suggested due-date range for tasks: ${win.rangeStart} to ${win.rangeEnd}`,
    '',
    'Return a JSON object with exactly this shape:',
    '{"milestones":[{"month":3,"title":"...","description":"..."}],"tasks":[{"title":"...","priority":"high","dueDate":"YYYY-MM-DD","repeat":"none","milestoneIndex":0}]}',
    '',
    'Rules:',
    '- 3 to 5 milestones, each with a month between the planning months, a short title (max 90 chars) and one-sentence description.',
    '- 6 to 10 concrete, specific tasks. priority is high, medium or low. repeat is none, daily, weekly or monthly.',
    '- dueDate is a valid YYYY-MM-DD date within the suggested range.',
    '- milestoneIndex is the 0-based index of the milestone the task belongs to (or null).',
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

const PRIORITY_SET: readonly string[] = ['high', 'medium', 'low'];
const REPEAT_SET: readonly string[] = ['none', 'daily', 'weekly', 'monthly'];

function toRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Validates and normalises an AI plan response. Throws when the shape is unusable. */
export function normalizeAiPlan(rawText: string, goal: PlanGoalInput, now: Date = new Date()): GoalPlan {
  const cleaned = stripCodeFences(rawText);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('AI plan was not JSON');
  const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
  const root = toRecord(parsed);
  if (!root) throw new Error('AI plan was not a JSON object');
  const rawMilestones = Array.isArray(root.milestones) ? root.milestones : [];
  const rawTasks = Array.isArray(root.tasks) ? root.tasks : [];
  const win = planWindow(goal, now);

  const milestones: PlanMilestone[] = [];
  const indexMap = new Map<number, number>();
  rawMilestones.slice(0, 10).forEach((item, rawIdx) => {
    const rec = toRecord(item);
    if (!rec) return;
    const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 140) : '';
    if (!title) return;
    const td = typeof rec.targetDate === 'string' && isValidDateStr(rec.targetDate) ? rec.targetDate : null;
    let month = typeof rec.month === 'number' ? Math.round(rec.month) : Number.NaN;
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      month = td ? Number(td.slice(5, 7)) : win.startMonth;
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) month = win.startMonth;
    const monthKey = `${goal.year}-${pad2(month)}`;
    const targetDate = td && td.slice(0, 7) === monthKey ? td : lastDayOfMonthStr(goal.year, month);
    const description = typeof rec.description === 'string' ? rec.description.trim().slice(0, 500) : '';
    indexMap.set(rawIdx, milestones.length);
    milestones.push({ title, description, month, targetDate });
  });
  if (milestones.length === 0) throw new Error('AI plan had no usable milestones');

  const tasks: PlanTask[] = [];
  rawTasks.slice(0, 30).forEach((item) => {
    const rec = toRecord(item);
    if (!rec) return;
    const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 180) : '';
    if (!title) return;
    const priority: Priority = typeof rec.priority === 'string' && PRIORITY_SET.includes(rec.priority) ? (rec.priority as Priority) : 'medium';
    const repeat: RepeatOption = typeof rec.repeat === 'string' && REPEAT_SET.includes(rec.repeat) ? (rec.repeat as RepeatOption) : 'none';
    const dueDate = typeof rec.dueDate === 'string' && isValidDateStr(rec.dueDate) ? rec.dueDate : null;
    let milestoneIndex: number | null = null;
    if (typeof rec.milestoneIndex === 'number' && Number.isInteger(rec.milestoneIndex)) {
      const mapped = indexMap.get(rec.milestoneIndex);
      milestoneIndex = mapped === undefined ? null : mapped;
    }
    tasks.push({ title, priority, dueDate, repeat, milestoneIndex });
  });
  if (tasks.length === 0) throw new Error('AI plan had no usable tasks');

  return { milestones, tasks };
}

export async function suggestGoalPlan(goal: PlanGoalInput, now: Date = new Date()): Promise<GeneratedPlan> {
  const config = getAiConfig();
  const template = (warning: string): GeneratedPlan => ({
    ...buildTemplatePlan(goal, now),
    source: 'template',
    model: null,
    warning,
  });

  if (!config.enabled) {
    return template('AI is turned off in .env (AI_ENABLED=false), so this plan was built from the built-in template.');
  }

  try {
    const raw = await callOllama(buildPlanPrompt(goal, now), { json: true });
    const plan = normalizeAiPlan(raw, goal, now);
    return { ...plan, source: 'ai', model: config.model, warning: null };
  } catch (err) {
    return template(
      `Ollama wasn't available at ${config.baseUrl} (${describeAiError(err)}), so this plan was built from the built-in template.`,
    );
  }
}
