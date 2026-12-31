import type {
  AiStatus,
  ApplyPlanInput,
  ApplyPlanResult,
  BoardDay,
  BoardHistory,
  BoardSettings,
  DailyNote,
  GeneratedNote,
  GeneratedPlan,
  GoalInput,
  GoalWithProgress,
  NoteSummary,
  SampleDataResult,
  ScreenLog,
  ScreenLogInput,
  Settings,
  SettingsResponse,
  Stats,
  Task,
  TaskInput,
  TimeBlock,
  TimeBlockInput,
  ToggleResult,
  WorkoutItem,
  WorkoutItemInput,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Could not reach the server. Is the backend running?');
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status}).`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}

export interface SaveNoteInput {
  content: string;
  source?: 'ai' | 'template' | 'manual';
  model?: string | null;
}

export const api = {
  // Goals
  getGoals: (signal?: AbortSignal) => request<GoalWithProgress[]>('/api/goals', { signal }),
  createGoal: (input: GoalInput) => request<GoalWithProgress>('/api/goals', { method: 'POST', body: input }),
  updateGoal: (id: number, input: Partial<GoalInput>) =>
    request<GoalWithProgress>(`/api/goals/${id}`, { method: 'PUT', body: input }),
  deleteGoal: (id: number) => request<void>(`/api/goals/${id}`, { method: 'DELETE' }),

  // Tasks
  getTasks: (signal?: AbortSignal) => request<Task[]>('/api/tasks', { signal }),
  createTask: (input: TaskInput) => request<Task>('/api/tasks', { method: 'POST', body: input }),
  updateTask: (id: number, input: Partial<TaskInput>) =>
    request<Task>(`/api/tasks/${id}`, { method: 'PUT', body: input }),
  toggleTask: (id: number) => request<ToggleResult>(`/api/tasks/${id}/toggle`, { method: 'POST' }),
  deleteTask: (id: number) => request<void>(`/api/tasks/${id}`, { method: 'DELETE' }),

  // Stats
  getStats: (year: number, month: number, signal?: AbortSignal) =>
    request<Stats>(`/api/stats?year=${year}&month=${month}`, { signal }),

  // Notes
  generateNote: (date: string) => request<GeneratedNote>('/api/notes/generate', { method: 'POST', body: { date } }),
  listNotes: (signal?: AbortSignal) => request<NoteSummary[]>('/api/notes', { signal }),
  /** Returns undefined when no note has been saved for the date yet. */
  getNote: (date: string, signal?: AbortSignal) =>
    request<DailyNote | undefined>(`/api/notes/${date}?optional=1`, { signal }),
  saveNote: (date: string, input: SaveNoteInput) =>
    request<DailyNote>(`/api/notes/${date}`, { method: 'PUT', body: input }),
  deleteNote: (date: string) => request<void>(`/api/notes/${date}`, { method: 'DELETE' }),
  downloadNote,

  // AI
  aiStatus: () => request<AiStatus>('/api/ai/status'),
  goalPlan: (goalId: number) => request<GeneratedPlan>('/api/ai/goal-plan', { method: 'POST', body: { goalId } }),
  applyGoalPlan: (input: ApplyPlanInput) =>
    request<ApplyPlanResult>('/api/ai/goal-plan/apply', { method: 'POST', body: input }),

  // Daily Goal Board
  getBoardSettings: (signal?: AbortSignal) => request<BoardSettings>('/api/board/settings', { signal }),
  updateBoardSettings: (patch: Partial<BoardSettings>) =>
    request<BoardSettings>('/api/board/settings', { method: 'PUT', body: patch }),
  getBoardDay: (date: string, signal?: AbortSignal) =>
    request<BoardDay>(`/api/board/day/${date}`, { signal }),
  getBoardHistory: (date: string, signal?: AbortSignal) =>
    request<BoardHistory>(`/api/board/history?date=${date}`, { signal }),
  createBlock: (input: TimeBlockInput) => request<TimeBlock>('/api/board/blocks', { method: 'POST', body: input }),
  updateBlock: (id: number, patch: Partial<Omit<TimeBlockInput, 'date'>>) =>
    request<TimeBlock>(`/api/board/blocks/${id}`, { method: 'PUT', body: patch }),
  deleteBlock: (id: number) => request<void>(`/api/board/blocks/${id}`, { method: 'DELETE' }),
  createWorkoutItem: (input: WorkoutItemInput) =>
    request<WorkoutItem>('/api/board/workout', { method: 'POST', body: input }),
  updateWorkoutItem: (id: number, patch: Partial<Omit<WorkoutItemInput, 'date'>>) =>
    request<WorkoutItem>(`/api/board/workout/${id}`, { method: 'PUT', body: patch }),
  deleteWorkoutItem: (id: number) => request<void>(`/api/board/workout/${id}`, { method: 'DELETE' }),
  setRestDay: (date: string, isRest: boolean) =>
    request<{ date: string; isRest: boolean; explicitRest: boolean; weekdayRest: boolean }>(
      `/api/board/workout/rest/${date}`,
      { method: 'PUT', body: { isRest } },
    ),
  addGlass: (date: string, delta: 1 | -1) =>
    request<{ date: string; glasses: number }>(`/api/board/hydration/${date}`, { method: 'POST', body: { delta } }),
  logScreen: (input: ScreenLogInput) => request<ScreenLog>('/api/board/screen', { method: 'POST', body: input }),
  deleteScreenLog: (id: number) => request<void>(`/api/board/screen/${id}`, { method: 'DELETE' }),

  // Settings
  getSettings: (signal?: AbortSignal) => request<SettingsResponse>('/api/settings', { signal }),
  updateSettings: (patch: Partial<Settings>) =>
    request<SettingsResponse>('/api/settings', { method: 'PUT', body: patch }),
  addSampleData: () => request<SampleDataResult>('/api/settings/sample-data', { method: 'POST' }),
  resetData: () => request<{ ok: boolean }>('/api/settings/reset', { method: 'POST', body: { confirm: true } }),
};

async function downloadNote(date: string, format: 'md' | 'pdf'): Promise<void> {
  const res = await fetch(`/api/notes/${date}/export?format=${format}`);
  if (!res.ok) {
    let message = `Export failed (${res.status}).`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // Keep the generic message.
    }
    throw new ApiError(res.status, message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `obsession-note-${date}.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
