import { useCallback, useEffect, useRef, useState } from 'react';

export type FocusTimerStatus = 'idle' | 'running' | 'paused';

export interface FocusTimer {
  status: FocusTimerStatus;
  /** Total session length in seconds. */
  totalSec: number;
  /** Seconds left in the session. */
  remainingSec: number;
  /** Date the session was started on — the completed minutes are logged there. */
  startDate: string | null;
  start: (minutes: number, date: string) => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
}

export const FOCUS_MIN_MINUTES = 1;
export const FOCUS_MAX_MINUTES = 180;

interface TimerModel {
  status: FocusTimerStatus;
  totalSec: number;
  remainingSec: number;
  startDate: string | null;
}

const IDLE: TimerModel = { status: 'idle', totalSec: 0, remainingSec: 0, startDate: null };

/**
 * Countdown timer owned by the Daily Goal Board page so a session keeps running
 * while the Screen time dialog is closed. Timing is anchored to wall-clock
 * timestamps (not tick counts), so throttled background tabs stay accurate.
 * Nothing is persisted: closing or reloading the page discards an active timer.
 */
export function useFocusTimer(onComplete: (minutes: number, date: string) => void): FocusTimer {
  const [state, setState] = useState<TimerModel>(IDLE);
  const modelRef = useRef<TimerModel>(IDLE);
  const endsAtRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const update = useCallback((next: TimerModel) => {
    modelRef.current = next;
    setState(next);
  }, []);

  const finish = useCallback(() => {
    const current = modelRef.current;
    if (completedRef.current || current.startDate === null) return;
    completedRef.current = true;
    endsAtRef.current = null;
    const minutes = Math.max(1, Math.round(current.totalSec / 60));
    const date = current.startDate;
    update(IDLE);
    onCompleteRef.current(minutes, date);
  }, [update]);

  useEffect(() => {
    if (state.status !== 'running') return undefined;
    const tick = () => {
      const endsAt = endsAtRef.current;
      if (endsAt === null) return;
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      if (remaining <= 0) {
        finish();
        return;
      }
      const current = modelRef.current;
      if (current.status === 'running' && current.remainingSec !== remaining) {
        update({ ...current, remainingSec: remaining });
      }
    };
    const id = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(id);
    // Restart the ticker only when the running state flips, not on every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, finish, update]);

  const start = useCallback(
    (minutes: number, date: string) => {
      const safeMinutes = Math.min(FOCUS_MAX_MINUTES, Math.max(FOCUS_MIN_MINUTES, Math.round(minutes)));
      const totalSec = safeMinutes * 60;
      completedRef.current = false;
      endsAtRef.current = Date.now() + totalSec * 1000;
      update({ status: 'running', totalSec, remainingSec: totalSec, startDate: date });
    },
    [update],
  );

  const pause = useCallback(() => {
    const current = modelRef.current;
    if (current.status !== 'running') return;
    const endsAt = endsAtRef.current ?? Date.now();
    const remaining = Math.max(1, Math.ceil((endsAt - Date.now()) / 1000));
    endsAtRef.current = null;
    update({ ...current, status: 'paused', remainingSec: remaining });
  }, [update]);

  const resume = useCallback(() => {
    const current = modelRef.current;
    if (current.status !== 'paused') return;
    endsAtRef.current = Date.now() + current.remainingSec * 1000;
    update({ ...current, status: 'running' });
  }, [update]);

  const reset = useCallback(() => {
    endsAtRef.current = null;
    completedRef.current = false;
    update(IDLE);
  }, [update]);

  return { ...state, start, pause, resume, reset };
}

/** Formats seconds as mm:ss (or h:mm:ss above an hour). */
export function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
