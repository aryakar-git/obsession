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
