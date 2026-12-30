import {
  Bird,
  Briefcase,
  Castle,
  Compass,
  Crown,
  Eclipse,
  Flame,
  Flower,
  Flower2,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  KeyRound,
  Mountain,
  Palette,
  Star,
  UserRound,
  Wallet,
  Wine,
  type LucideIcon,
} from 'lucide-react';
import type { Category, GoalArtId, Priority, Repeat } from '../types';

export interface ArtPreset {
  id: GoalArtId;
  label: string;
  icon: LucideIcon;
  art: string;
}

/** Built-in goal artwork — each is an icon on a gradient tile, no external images required. */
export const GOAL_ART: ArtPreset[] = [
  { id: 'flame', label: 'Flame', icon: Flame, art: 'art-blood' },
  { id: 'crown', label: 'Crown', icon: Crown, art: 'art-gold' },
  { id: 'mountain', label: 'Mountain', icon: Mountain, art: 'art-midnight' },
  { id: 'compass', label: 'Compass', icon: Compass, art: 'art-ember' },
  { id: 'lotus', label: 'Lotus', icon: Flower, art: 'art-rose' },
  { id: 'phoenix', label: 'Phoenix', icon: Bird, art: 'art-ember' },
  { id: 'rose', label: 'Rose', icon: Flower2, art: 'art-rose' },
  { id: 'star', label: 'Star', icon: Star, art: 'art-gold' },
  { id: 'key', label: 'Key', icon: KeyRound, art: 'art-gold' },
  { id: 'chalice', label: 'Chalice', icon: Wine, art: 'art-blood' },
  { id: 'castle', label: 'Castle', icon: Castle, art: 'art-midnight' },
  { id: 'eclipse', label: 'Eclipse', icon: Eclipse, art: 'art-midnight' },
];

export const GOAL_ART_MAP: Record<string, ArtPreset> = Object.fromEntries(GOAL_ART.map((p) => [p.id, p]));

export function artPresetFor(image: string): ArtPreset {
  return GOAL_ART_MAP[image] ?? GOAL_ART[0];
}

export interface CategoryMeta {
  id: Category;
  icon: LucideIcon;
  blurb: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { id: 'Career', icon: Briefcase, blurb: 'Craft, impact and income' },
  { id: 'Health', icon: HeartPulse, blurb: 'Body, energy and sleep' },
  { id: 'Finance', icon: Wallet, blurb: 'Security and freedom' },
  { id: 'Learning', icon: GraduationCap, blurb: 'Skills and knowledge' },
  { id: 'Relationships', icon: HeartHandshake, blurb: 'People who matter' },
  { id: 'Creativity', icon: Palette, blurb: 'Making things that last' },
  { id: 'Personal', icon: UserRound, blurb: 'Habits and inner life' },
];

export const CATEGORY_MAP: Record<Category, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<Category, CategoryMeta>;

export interface PriorityMeta {
  id: Priority;
  label: string;
  pill: string;
  rank: number;
}

export const PRIORITIES: PriorityMeta[] = [
  { id: 'high', label: 'High', pill: 'pill-blood', rank: 0 },
  { id: 'medium', label: 'Medium', pill: 'pill-yellow', rank: 1 },
  { id: 'low', label: 'Low', pill: 'pill-cream', rank: 2 },
];

export const PRIORITY_MAP: Record<Priority, PriorityMeta> = Object.fromEntries(
  PRIORITIES.map((p) => [p.id, p]),
) as Record<Priority, PriorityMeta>;

export const REPEATS: { id: Repeat; label: string; short: string }[] = [
  { id: 'none', label: 'Does not repeat', short: 'One time' },
  { id: 'daily', label: 'Every day', short: 'Daily' },
  { id: 'weekly', label: 'Every week', short: 'Weekly' },
  { id: 'monthly', label: 'Every month', short: 'Monthly' },
];

export const REPEAT_MAP: Record<Repeat, { label: string; short: string }> = {
  none: { label: 'Does not repeat', short: 'One time' },
  daily: { label: 'Every day', short: 'Daily' },
  weekly: { label: 'Every week', short: 'Weekly' },
  monthly: { label: 'Every month', short: 'Monthly' },
};

export const TASK_DUE_WORDS: Record<Exclude<Repeat, 'none'>, string> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
};

/** Chart palette — pages of gold and blood, used for category arcs and legends. */
export const CATEGORY_COLORS = [
  'var(--color-gold-300)',
  'var(--color-blood-500)',
  'var(--color-gold-200)',
  'var(--color-ember-400)',
  'var(--color-blood-300)',
  'var(--color-gold-500)',
  'var(--color-cream-200)',
];

export const NOTE_SOURCE_LABEL: Record<'ai' | 'template' | 'manual', string> = {
  ai: 'AI note',
  template: 'Template note',
  manual: 'Written by hand',
};

export const QUOTES = [
  'Discipline is the quiet fire that turns intention into legacy.',
  'Small steps, taken daily, carve mountains.',
  'Do the next right thing, and let momentum do the rest.',
];
