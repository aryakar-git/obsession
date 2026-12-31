/** Pure helpers shared by the Daily Goal Board components. */
import type { TimeBlock } from '../types';

export const DAY_MINUTES = 1440;
/** Height in pixels of one hour row in the 24-hour chart. */
export const HOUR_HEIGHT = 48;
/** Drag and resize snap, in minutes. */
export const SNAP_MINUTES = 15;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Minutes after midnight to a 24-hour clock label. 1440 renders as 24:00. */
export function formatClock(minutes: number): string {
  const m = Math.max(0, Math.min(DAY_MINUTES, Math.round(minutes)));
  if (m === DAY_MINUTES) return '24:00';
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

export function formatClockRange(startMin: number, endMin: number): string {
  return `${formatClock(startMin)}–${formatClock(endMin)}`;
}

/** Compact duration, e.g. "45m", "2h", "2h 05m". */
export function formatMinutesShort(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h}h` : `${h}h ${pad2(rest)}m`;
}

/** Spelled-out duration, e.g. "45 min", "2 h", "2 h 05 min" — mirrors the server notes. */
export function formatMinutesLong(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} h` : `${h} h ${pad2(rest)} min`;
}

/** Parses "HH:MM" into minutes; returns null for invalid input. */
export function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function snapMinutes(minutes: number): number {
  return Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Clamps a planned move so the block keeps its length inside the day. */
export function moveBlock(startMin: number, endMin: number, deltaMin: number): { startMin: number; endMin: number } {
  const length = endMin - startMin;
  const nextStart = clamp(startMin + deltaMin, 0, DAY_MINUTES - length);
  return { startMin: nextStart, endMin: nextStart + length };
}

/** Clamps a resize so the block stays at least one snap step long and inside the day. */
export function resizeBlock(startMin: number, endMin: number, deltaMin: number): { startMin: number; endMin: number } {
  const nextEnd = clamp(endMin + deltaMin, startMin + SNAP_MINUTES, DAY_MINUTES);
  return { startMin, endMin: nextEnd };
}

export interface BlockOverlap {
  a: TimeBlock;
  b: TimeBlock;
}

/** All overlapping pairs between planned blocks (touching edges do not overlap). */
export function findOverlaps(blocks: TimeBlock[]): BlockOverlap[] {
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin || a.id - b.id);
  const pairs: BlockOverlap[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      const a = sorted[i];
      const b = sorted[j];
      if (b.startMin >= a.endMin) break;
      if (a.endMin > b.startMin && b.endMin > a.startMin) pairs.push({ a, b });
    }
  }
  return pairs;
}

/** Minutes since local midnight for a Date. */
export function minutesOfDay(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * Default slot for a new block: the next full hour for today (or 09:00),
 * otherwise the hour after the last planned block, clamped to the day.
 */
export function suggestedSlot(date: string, today: string, blocks: TimeBlock[], nowMin: number): { startMin: number; endMin: number } {
  let start: number;
  if (date === today) {
    start = Math.ceil((nowMin + 1) / 60) * 60;
    if (start >= 23 * 60) start = 22 * 60;
  } else if (blocks.length > 0) {
    const lastEnd = Math.max(...blocks.map((b) => b.endMin));
    start = Math.min(22 * 60, Math.ceil(lastEnd / 60) * 60);
  } else {
    start = 9 * 60;
  }
  return { startMin: start, endMin: Math.min(DAY_MINUTES, start + 60) };
}

/** Builds select options covering 00:00 … 24:00 in `step`-minute increments, always including the current value. */
export function clockOptions(min: number, max: number, step: number, include: Array<number | null>): number[] {
  const values = new Set<number>();
  for (let m = min; m <= max; m += step) values.add(m);
  for (const value of include) {
    if (value !== null && value >= min && value <= max) values.add(value);
  }
  return [...values].sort((a, b) => a - b);
}
