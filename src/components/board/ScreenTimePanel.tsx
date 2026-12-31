import { useState, type FormEvent } from 'react';
import { Check, Pause, Play, RotateCcw, Timer, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { FOCUS_PRESETS_MIN, SCREEN_CATEGORIES, SCREEN_CATEGORY_MAP } from '../../lib/constants';
import { formatMediumDate, formatTimestamp } from '../../lib/dates';
import { formatMinutesShort } from '../../lib/board';
import { FOCUS_MAX_MINUTES, FOCUS_MIN_MINUTES, formatTimer, type FocusTimer } from '../../hooks/useFocusTimer';
import { useFeedback } from '../../context/FeedbackContext';
import { ScreenRing } from './ScreenRing';
import type { BoardDay, ScreenCategory, ScreenLog } from '../../types';

interface ScreenTimePanelProps {
  date: string;
  board: BoardDay;
  timer: FocusTimer;
  onRefresh: () => void;
}

function parseWhole(value: string, label: string, min: number, max: number): number {
  const trimmed = value.trim();
  const n = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || !Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return n;
}

export function ScreenTimePanel({ date, board, timer, onRefresh }: ScreenTimePanelProps) {
  const { toast } = useFeedback();
  const { screen } = board;

  // Log form
  const [category, setCategory] = useState<ScreenCategory>('study');
  const [hoursStr, setHoursStr] = useState('0');
  const [minutesStr, setMinutesStr] = useState('30');
  const [logError, setLogError] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Limit form
  const [limitStr, setLimitStr] = useState(String(screen.limitMinutes));
  const [limitError, setLimitError] = useState<string | null>(null);
  const [limitSaving, setLimitSaving] = useState(false);

  // Focus timer custom length
  const [customMin, setCustomMin] = useState('20');
  const [timerError, setTimerError] = useState<string | null>(null);

  const overBy = Math.max(0, screen.totalMinutes - screen.limitMinutes);
  const spare = Math.max(0, screen.limitMinutes - screen.totalMinutes);
  const timerActive = timer.status !== 'idle';
  const timerForOtherDay = timer.startDate !== null && timer.startDate !== date;
  const elapsedPct = timer.totalSec > 0 ? Math.round(((timer.totalSec - timer.remainingSec) / timer.totalSec) * 100) : 0;
  const activeMinutes = Math.max(0, Math.round(timer.totalSec / 60));

  const logScreen = async (event: FormEvent) => {
    event.preventDefault();
    if (logging) return;
    let total: number;
    try {
      const hours = hoursStr.trim() === '' ? 0 : parseWhole(hoursStr, 'Hours', 0, 24);
      const mins = minutesStr.trim() === '' ? 0 : parseWhole(minutesStr, 'Minutes', 0, 59);
      total = hours * 60 + mins;
      if (total < 1) throw new Error('Enter at least 1 minute of screen time.');
      if (total > 1440) throw new Error('A single entry cannot exceed 24 hours (1440 minutes).');
    } catch (err) {
      setLogError(errorMessage(err));
      return;
    }
    setLogging(true);
    setLogError(null);
    try {
      await api.logScreen({ date, category, minutes: total });
      const label = SCREEN_CATEGORY_MAP[category].label;
      toast(`Logged ${formatMinutesShort(total)} of ${label.toLowerCase()} screen time.`, 'success');
      setHoursStr('0');
      setMinutesStr('0');
      onRefresh();
    } catch (err) {
      setLogError(errorMessage(err));
    } finally {
      setLogging(false);
    }
  };

  const removeLog = async (log: ScreenLog) => {
    if (deletingId !== null) return;
    setDeletingId(log.id);
    try {
      await api.deleteScreenLog(log.id);
      onRefresh();
      toast('Screen time entry removed.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const saveLimit = async (event: FormEvent) => {
    event.preventDefault();
    if (limitSaving) return;
    let limit: number;
    try {
      limit = parseWhole(limitStr, 'Screen time limit', 15, 1440);
    } catch (err) {
      setLimitError(errorMessage(err));
      return;
    }
    setLimitSaving(true);
    setLimitError(null);
    try {
      await api.updateBoardSettings({ screenLimitMin: limit });
      toast('Daily screen time limit saved.', 'success');
      onRefresh();
    } catch (err) {
      setLimitError(errorMessage(err));
    } finally {
      setLimitSaving(false);
    }
  };

  const startCustomTimer = () => {
    try {
      const minutes = parseWhole(customMin, 'Focus length', FOCUS_MIN_MINUTES, FOCUS_MAX_MINUTES);
      setTimerError(null);
      timer.start(minutes, date);
    } catch (err) {
      setTimerError(errorMessage(err));
    }
  };

  const startPreset = (minutes: number) => {
    setTimerError(null);
    timer.start(minutes, date);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Ring + status */}
      <section className="screen-hero" data-over={screen.overLimit} aria-label="Today's screen time">
        <ScreenRing
          totalMinutes={screen.totalMinutes}
          limitMinutes={screen.limitMinutes}
          overLimit={screen.overLimit}
          size={172}
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-2xl font-bold leading-tight text-gold-300">
            {formatMinutesShort(screen.totalMinutes)} logged
          </p>
          <p className="mt-1 text-sm text-cream-200">
            Daily limit: {formatMinutesShort(screen.limitMinutes)} ({screen.limitMinutes} min)
          </p>
          <p className="mt-3" role="status">
            {screen.overLimit ? (
              <span className="pill pill-blood">Over limit by {formatMinutesShort(overBy)}</span>
            ) : screen.met ? (
              <span className="pill pill-gold">
                <Check size={13} strokeWidth={3} aria-hidden="true" />
                Within limit · {formatMinutesShort(spare)} to spare
              </span>
            ) : (
              <span className="pill pill-ink">Nothing logged yet</span>
            )}
          </p>
          <p className="mt-3 text-xs leading-relaxed text-cream-300">
            The ring is gold while you stay inside the limit and turns bright red the moment you go over. Entries are
            manual only — Obsession never reads screen-time data from your device.
          </p>
        </div>
      </section>

      {/* Focus timer */}
      <section className="board-subpanel" aria-labelledby="focus-timer-title">
        <div className="flex items-center gap-2">
          <Timer size={17} className="text-gold-300" aria-hidden="true" />
          <h3 id="focus-timer-title" className="font-display text-base font-semibold text-gold-200">
            Focus timer
          </h3>
        </div>

        {timerActive ? (
          <div className="mt-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="focus-clock" aria-live="polite" aria-label={`${formatTimer(timer.remainingSec)} remaining`}>
                  {formatTimer(timer.remainingSec)}
                </p>
                <p className="mt-1 text-xs text-cream-200">
                  {activeMinutes}-minute session · {timer.status === 'running' ? 'focusing' : 'paused'}
                  {timer.startDate ? ` · logs to ${formatMediumDate(timer.startDate)}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {timer.status === 'running' ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={timer.pause}>
                    <Pause size={15} aria-hidden="true" />
                    Pause
                  </button>
                ) : (
                  <button type="button" className="btn btn-gold btn-sm" onClick={timer.resume}>
                    <Play size={15} aria-hidden="true" />
                    Resume
                  </button>
                )}
                <button type="button" className="btn btn-quiet btn-sm" onClick={timer.reset}>
                  <RotateCcw size={15} aria-hidden="true" />
                  Reset
                </button>
              </div>
            </div>
            <div
              className="timer-track mt-3"
              role="progressbar"
              aria-label="Focus session progress"
              aria-valuemin={0}
              aria-valuemax={timer.totalSec}
              aria-valuenow={timer.totalSec - timer.remainingSec}
            >
              <span style={{ transform: `scaleX(${elapsedPct / 100})` }} />
            </div>
            {timerForOtherDay ? (
              <p className="mt-2 text-xs leading-relaxed text-gold-200">
                This session was started on {formatMediumDate(timer.startDate as string)}. When it finishes, the minutes
                will be logged on that date, not the date shown above.
              </p>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-cream-300">
                Keep this tab open while you focus. When the countdown ends, the session is logged as Study screen time
                from the focus timer. The timer keeps running if you close this dialog.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-xs leading-relaxed text-cream-200">
              Start a countdown, put the phone down, and the finished session is logged as Study screen time. It keeps
              running if you close this dialog.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {FOCUS_PRESETS_MIN.map((minutes) => (
                <button key={minutes} type="button" className="chip-btn focus-preset" onClick={() => startPreset(minutes)}>
                  {minutes} min
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div className="field w-36">
                <label className="field-label" htmlFor="focus-custom">
                  Custom minutes
                </label>
                <input
                  id="focus-custom"
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={FOCUS_MIN_MINUTES}
                  max={FOCUS_MAX_MINUTES}
                  step={1}
                  value={customMin}
                  onChange={(event) => {
                    setCustomMin(event.target.value);
                    if (timerError) setTimerError(null);
                  }}
                />
              </div>
              <button type="button" className="btn btn-gold" onClick={startCustomTimer}>
                <Play size={16} aria-hidden="true" />
                Start custom timer
              </button>
            </div>
            <p className="mt-1.5 text-xs text-cream-300">1 to {FOCUS_MAX_MINUTES} minutes.</p>
            {timerError ? (
              <p className="field-error mt-2" role="alert">
                {timerError}
              </p>
            ) : null}
          </div>
        )}
      </section>

      {/* Manual log form */}
      <form className="board-form" onSubmit={(event) => void logScreen(event)} noValidate>
        <h3 className="font-display text-base font-semibold text-gold-200">Log screen time</h3>
        <div className="grid gap-3 sm:grid-cols-[1.2fr_0.8fr_0.8fr]">
          <div className="field">
            <label className="field-label" htmlFor="screen-category">
              Category
            </label>
            <span className="select-wrap">
              <select
                id="screen-category"
                className="select"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as ScreenCategory);
                  if (logError) setLogError(null);
                }}
              >
                {SCREEN_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <span className="select-chevron" aria-hidden="true">
                ▾
              </span>
            </span>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="screen-hours">
              Hours
            </label>
            <input
              id="screen-hours"
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={24}
              step={1}
              value={hoursStr}
              onChange={(event) => {
                setHoursStr(event.target.value);
                if (logError) setLogError(null);
              }}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="screen-minutes">
              Minutes
            </label>
            <input
              id="screen-minutes"
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={59}
              step={1}
              value={minutesStr}
              onChange={(event) => {
                setMinutesStr(event.target.value);
                if (logError) setLogError(null);
              }}
            />
          </div>
        </div>
        <p className="text-xs leading-relaxed text-cream-300">
          {SCREEN_CATEGORY_MAP[category].hint}. Hours can be 0–24 and minutes 0–59.
        </p>
        {logError ? (
          <p className="field-error" role="alert">
            {logError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="btn btn-gold" disabled={logging}>
            <Check size={16} aria-hidden="true" />
            {logging ? 'Logging…' : 'Log screen time'}
          </button>
        </div>
      </form>

      {/* Breakdown */}
      <section aria-labelledby="screen-breakdown-title">
        <h3 id="screen-breakdown-title" className="font-display text-base font-semibold text-gold-200">
          By category
        </h3>
        <ul className="mt-2 flex flex-col gap-3">
          {SCREEN_CATEGORIES.map((cat) => {
            const minutes = screen.byCategory[cat.id];
            const sharePct = screen.limitMinutes > 0 ? Math.min(100, Math.round((minutes / screen.limitMinutes) * 100)) : 0;
            return (
              <li key={cat.id}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 text-cream-100">
                    <span className="board-swatch" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                    {cat.label}
                  </span>
                  <span className="font-semibold tabular-nums text-cream-100">{formatMinutesShort(minutes)}</span>
                </div>
                <div className="micro-bar mt-1.5" aria-hidden="true">
                  <span style={{ width: `${sharePct}%`, background: cat.color }} />
                </div>
                <p className="mt-1 text-xs text-cream-300">
                  {sharePct}% of today&apos;s limit
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Entries */}
      <section aria-labelledby="screen-entries-title">
        <h3 id="screen-entries-title" className="font-display text-base font-semibold text-gold-200">
          Entries <span className="text-cream-300">({screen.logs.length})</span>
        </h3>
        {screen.logs.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-gold-300/25 bg-ink-950/30 px-4 py-5 text-sm text-cream-200">
            No screen time logged for this date. Add an entry above, or finish a focus session.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {screen.logs.map((log) => {
              const cat = SCREEN_CATEGORY_MAP[log.category];
              return (
                <li key={log.id} className="workout-item">
                  <span className="board-swatch mt-1.5" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="workout-item-title">
                      {cat.label} · {formatMinutesShort(log.minutes)}
                    </p>
                    <p className="workout-item-meta">
                      {log.source === 'focus' ? 'Focus timer' : 'Manual entry'} · {formatTimestamp(log.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-quiet btn-icon-sm schedule-delete"
                    aria-label={`Delete ${cat.label} entry of ${log.minutes} minutes`}
                    disabled={deletingId === log.id}
                    onClick={() => void removeLog(log)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Daily limit */}
      <form className="board-form" onSubmit={(event) => void saveLimit(event)} noValidate>
        <h3 className="font-display text-base font-semibold text-gold-200">Daily limit</h3>
        <div className="flex flex-wrap items-end gap-2">
          <div className="field w-44">
            <label className="field-label" htmlFor="screen-limit">
              Limit in minutes
            </label>
            <input
              id="screen-limit"
              className="input"
              type="number"
              inputMode="numeric"
              min={15}
              max={1440}
              step={5}
              value={limitStr}
              onChange={(event) => {
                setLimitStr(event.target.value);
                if (limitError) setLimitError(null);
              }}
            />
          </div>
          <button type="submit" className="btn btn-ghost" disabled={limitSaving}>
            <Check size={16} aria-hidden="true" />
            {limitSaving ? 'Saving…' : 'Save limit'}
          </button>
        </div>
        <p className="text-xs leading-relaxed text-cream-300">
          15 to 1440 minutes. The limit applies to every day and updates the ring right away.
        </p>
        {limitError ? (
          <p className="field-error" role="alert">
            {limitError}
          </p>
        ) : null}
      </form>
    </div>
  );
}
