export type Category = 'Career' | 'Health' | 'Finance' | 'Learning' | 'Relationships' | 'Creativity' | 'Personal';
export type Priority = 'high' | 'medium' | 'low';
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';
export type GoalType = 'annual' | 'monthly';
export type NoteSource = 'ai' | 'template' | 'manual';

export const CATEGORY_IDS: Category[] = ['Career', 'Health', 'Finance', 'Learning', 'Relationships', 'Creativity', 'Personal'];
export const PRIORITY_IDS: Priority[] = ['high', 'medium', 'low'];
export const REPEAT_IDS: Repeat[] = ['none', 'daily', 'weekly', 'monthly'];
export const GOAL_ART_IDS = [
  'flame',
  'crown',
  'mountain',
  'compass',
  'lotus',
  'phoenix',
  'rose',
  'star',
  'key',
  'chalice',
  'castle',
  'eclipse',
] as const;
export type GoalArtId = (typeof GOAL_ART_IDS)[number];

export interface Progress {
  done: number;
  total: number;
  percent: number;
}

export interface Goal {
  id: number;
  title: string;
  description: string;
  category: Category;
  type: GoalType;
  parentId: number | null;
  year: number;
  month: number | null;
  targetDate: string | null;
  image: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalWithProgress extends Goal {
  progress: Progress;
  monthlyCount?: number;
  parentTitle?: string | null;
}

export interface Task {
  id: number;
  title: string;
  goalId: number | null;
  priority: Priority;
  dueDate: string | null;
  repeat: Repeat;
  completed: boolean;
  completedAt: string | null;
  spawnedFrom: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyNote {
  date: string;
  content: string;
  source: NoteSource;
  model: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteSummary {
  date: string;
  title: string;
  snippet: string;
  source: NoteSource;
  model: string | null;
  updatedAt: string;
}

export interface Settings {
  displayName: string;
  activeYear: number;
}

export interface AiConfigInfo {
  provider: 'ollama';
  enabled: boolean;
  model: string;
  baseUrl: string;
  timeoutMs: number;
}

export interface SettingsResponse extends Settings {
  ai: AiConfigInfo;
}

export interface Stats {
  year: number;
  month: number;
  today: string;
  yearProgress: Progress;
  monthProgress: Progress;
  todayStats: {
    date: string;
    completed: number;
    pendingDue: number;
    overdue: number;
    pendingTotal: number;
  };
  streak: {
    current: number;
    longest: number;
    todayCompleted: number;
  };
  week: { date: string; count: number; isToday: boolean }[];
  monthlyCompletion: {
    month: number;
    label: string;
    completed: number;
    dueDone: number;
    dueTotal: number;
    rate: number;
  }[];
  dailyCompletion: { date: string; day: number; completed: number }[];
  categories: { category: string; done: number; total: number; percent: number }[];
  heatmap: { date: string; count: number }[];
  monthsOverview: {
    month: number;
    label: string;
    goals: number;
    done: number;
    total: number;
    percent: number;
    completed: number;
  }[];
}

export interface GeneratedNote {
  date: string;
  content: string;
  source: 'ai' | 'template';
  model: string | null;
  warning: string | null;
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
  repeat: Repeat;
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

export interface GoalInput {
  title: string;
  description?: string;
  category?: Category;
  type?: GoalType;
  parentId?: number;
  year?: number;
  month?: number;
  targetDate?: string | null;
  image?: string;
}

export interface TaskInput {
  title: string;
  goalId: number | null;
  priority: Priority;
  dueDate: string | null;
  repeat: Repeat;
}

export interface ToggleResult {
  task: Task;
  spawned: Task | null;
  removedSpawnedIds: number[];
}

export interface ApplyPlanInput {
  annualGoalId: number;
  milestones: PlanMilestone[];
  tasks: PlanTask[];
}

export interface ApplyPlanResult {
  milestonesCreated: number;
  tasksCreated: number;
  milestones: GoalWithProgress[];
  tasks: Task[];
}

export interface SampleDataResult {
  goalsAdded: number;
  tasksAdded: number;
}

// ---------------------------------------------------------------------------
// Daily Goal Board
// ---------------------------------------------------------------------------

export type BlockCategory = 'focus' | 'study' | 'workout' | 'personal' | 'screen' | 'other';
export type ScreenCategory = 'study' | 'social' | 'entertainment';
export type ScreenSource = 'manual' | 'focus';

export interface BoardSettings {
  hydrationTarget: number;
  glassSizeMl: number;
  screenLimitMin: number;
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  restDays: number[];
}

export interface TimeBlock {
  id: number;
  date: string;
  title: string;
  category: BlockCategory;
  startMin: number;
  endMin: number;
  actualStartMin: number | null;
  actualEndMin: number | null;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutItem {
  id: number;
  date: string;
  exercise: string;
  sets: number;
  reps: number | null;
  durationMin: number | null;
  timeOfDay: string;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScreenLog {
  id: number;
  date: string;
  category: ScreenCategory;
  minutes: number;
  source: ScreenSource;
  createdAt: string;
}

export interface PillarProgress {
  done: number;
  total: number;
  percent: number;
  met: boolean;
}

export interface WorkoutDaySummary {
  date: string;
  weekday: number;
  isToday: boolean;
  explicitRest: boolean;
  weekdayRest: boolean;
  isRest: boolean;
  completedExercises: number;
  totalExercises: number;
  qualified: boolean;
}

export interface BoardDay {
  date: string;
  settings: BoardSettings;
  blocks: TimeBlock[];
  workout: {
    items: WorkoutItem[];
    explicitRest: boolean;
    weekdayRest: boolean;
    isRest: boolean;
    completedCount: number;
    totalCount: number;
    streak: number;
    week: WorkoutDaySummary[];
  };
  hydration: {
    date: string;
    glasses: number;
    target: number;
    glassSizeMl: number;
    totalMl: number;
    targetMl: number;
    percent: number;
    met: boolean;
  };
  screen: {
    date: string;
    logs: ScreenLog[];
    totalMinutes: number;
    limitMinutes: number;
    byCategory: Record<ScreenCategory, number>;
    percentOfLimit: number;
    overLimit: boolean;
    met: boolean;
  };
  progress: {
    schedule: PillarProgress;
    workout: PillarProgress;
    hydration: PillarProgress;
    screen: PillarProgress;
    overall: number;
  };
}

export interface BoardDaySummary {
  date: string;
  workoutsCompleted: number;
  workoutTotal: number;
  restDay: boolean;
  waterGlasses: number;
  screenMinutes: number;
  screenByCategory: Record<ScreenCategory, number>;
}

export interface BoardHistory {
  date: string;
  settings: BoardSettings;
  week: { from: string; to: string; days: BoardDaySummary[] };
  month: { from: string; to: string; days: BoardDaySummary[] };
}

export interface TimeBlockInput {
  date: string;
  title: string;
  category: BlockCategory;
  startMin: number;
  endMin: number;
  actualStartMin: number | null;
  actualEndMin: number | null;
  completed: boolean;
}

export interface WorkoutItemInput {
  date: string;
  exercise: string;
  sets: number;
  reps: number | null;
  durationMin: number | null;
  timeOfDay: string;
  completed?: boolean;
}

export interface ScreenLogInput {
  date: string;
  category: ScreenCategory;
  minutes: number;
  source?: ScreenSource;
}
