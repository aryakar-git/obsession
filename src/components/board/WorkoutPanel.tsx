import { useRef, useState, type FormEvent } from 'react';
import { Check, Flame, Moon, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { WEEKDAYS, WORKOUT_PRESETS, type WorkoutPreset } from '../../lib/constants';
import { formatMediumDate, parseDateStr } from '../../lib/dates';
import { formatMinutesLong } from '../../lib/board';
import { useFeedback } from '../../context/FeedbackContext';
import type { BoardDay, WorkoutItem } from '../../types';

interface WorkoutPanelProps {
  date: string;
  board: BoardDay;
  onRefresh: () => void;
}

type Measure = 'reps' | 'duration';

interface WorkoutForm {
  editingId: number | null;
  exercise: string;
  sets: string;
  measure: Measure;
  reps: string;
  duration: string;
  timeOfDay: string;
}

const EMPTY_FORM: WorkoutForm = {
  editingId: null,
  exercise: '',
  sets: '3',
  measure: 'reps',
  reps: '12',
  duration: '10',
  timeOfDay: '18:00',
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseWhole(value: string, label: string, min: number, max: number): number {
  const trimmed = value.trim();
  const n = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || !Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return n;
}

function measureLabel(item: Pick<WorkoutItem, 'sets' | 'reps' | 'durationMin'>): string {
  if (item.reps !== null) return `${item.sets} × ${item.reps} reps`;
  return `${item.sets} × ${formatMinutesLong(item.durationMin ?? 0)}`;
}

function weekDayState(day: BoardDay['workout']['week'][number]): 'done' | 'rest' | 'open' | 'empty' {
  if (day.completedExercises > 0) return 'done';
  if (day.isRest) return 'rest';
  if (day.totalExercises > 0) return 'open';
  return 'empty';
}

export function WorkoutPanel({ date, board, onRefresh }: WorkoutPanelProps) {
  const { toast } = useFeedback();
  const exerciseRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<WorkoutForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [restBusy, setRestBusy] = useState(false);

  const { workout, settings } = board;
  const editingItem = form.editingId !== null ? workout.items.find((i) => i.id === form.editingId) ?? null : null;

  const patch = (partial: Partial<WorkoutForm>) => {
    setForm((prev) => ({ ...prev, ...partial }));
    if (error) setError(null);
  };

  const resetForm = () => {
    setForm((prev) => ({ ...EMPTY_FORM, timeOfDay: prev.timeOfDay }));
    setError(null);
  };

  const applyPreset = (preset: WorkoutPreset) => {
    setForm((prev) => ({
      ...prev,
      exercise: preset.exercise,
      sets: String(preset.sets),
      measure: preset.reps !== null ? 'reps' : 'duration',
      reps: preset.reps !== null ? String(preset.reps) : prev.reps,
      duration: preset.durationMin !== null ? String(preset.durationMin) : prev.duration,
    }));
    setError(null);
    exerciseRef.current?.focus();
  };

  const startEdit = (item: WorkoutItem) => {
    setForm({
      editingId: item.id,
      exercise: item.exercise,
      sets: String(item.sets),
      measure: item.reps !== null ? 'reps' : 'duration',
      reps: item.reps !== null ? String(item.reps) : '12',
      duration: item.durationMin !== null ? String(item.durationMin) : '10',
      timeOfDay: item.timeOfDay,
    });
    setError(null);
    exerciseRef.current?.focus();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    let payload: { exercise: string; sets: number; reps: number | null; durationMin: number | null; timeOfDay: string };
    try {
      const exercise = form.exercise.trim();
      if (!exercise) throw new Error('Name the exercise.');
      const sets = parseWhole(form.sets, 'Sets', 1, 50);
      let reps: number | null = null;
      let durationMin: number | null = null;
      if (form.measure === 'reps') reps = parseWhole(form.reps, 'Reps', 1, 1000);
      else durationMin = parseWhole(form.duration, 'Duration', 1, 600);
      if (!TIME_PATTERN.test(form.timeOfDay)) throw new Error('Choose a time of day.');
      payload = { exercise, sets, reps, durationMin, timeOfDay: form.timeOfDay };
    } catch (err) {
      setError(errorMessage(err));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      if (form.editingId !== null) {
        await api.updateWorkoutItem(form.editingId, payload);
        toast('Exercise updated.', 'success');
      } else {
        await api.createWorkoutItem({ date, ...payload });
        toast(`“${payload.exercise}” added to your workout.`, 'success');
      }
      onRefresh();
      resetForm();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleItem = async (item: WorkoutItem) => {
    if (busyId !== null) return;
    setBusyId(item.id);
    try {
      const updated = await api.updateWorkoutItem(item.id, { completed: !item.completed });
      onRefresh();
      toast(updated.completed ? `“${item.exercise}” ticked off.` : `“${item.exercise}” unticked.`, 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const removeItem = async (item: WorkoutItem) => {
    if (busyId !== null) return;
    setBusyId(item.id);
    try {
      await api.deleteWorkoutItem(item.id);
      if (form.editingId === item.id) resetForm();
      onRefresh();
      toast(`“${item.exercise}” removed.`, 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const toggleRestDay = async () => {
    if (restBusy) return;
    setRestBusy(true);
    try {
      const next = !workout.explicitRest;
      await api.setRestDay(date, next);
      onRefresh();
      toast(next ? 'Rest day set — recovery counts toward your streak.' : 'Rest day removed.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setRestBusy(false);
    }
  };

  const toggleRestWeekday = async (weekday: number) => {
    if (restBusy) return;
    const current = settings.restDays;
    const next = current.includes(weekday)
      ? current.filter((d) => d !== weekday)
      : [...current, weekday].sort((a, b) => a - b);
    setRestBusy(true);
    try {
      await api.updateBoardSettings({ restDays: next });
      onRefresh();
      const meta = WEEKDAYS.find((w) => w.id === weekday);
      toast(
        next.includes(weekday)
          ? `${meta?.label ?? 'That day'} is now a weekly rest day.`
          : `${meta?.label ?? 'That day'} is no longer a weekly rest day.`,
        'success',
      );
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setRestBusy(false);
    }
  };

  const jsDay = parseDateStr(date).getDay();
  const isoWeekday = jsDay === 0 ? 7 : jsDay;

  return (
    <div className="flex flex-col gap-5">
      {/* Streak + week strip */}
      <section className="workout-hero" aria-label="Weekly streak">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="icon-tile h-11 w-11 shrink-0 rounded-xl">
              <Flame size={21} className="text-gold-300" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-xl font-bold leading-tight text-gold-300">
                {workout.streak}-day streak
              </p>
              <p className="text-xs leading-relaxed text-cream-200">
                Tick an exercise, take a rest day, or use a weekly rest day to keep it alive.
              </p>
            </div>
          </div>
          <span className="pill pill-ink">
            {workout.completedCount} of {workout.totalCount} done
          </span>
        </div>

        <ol className="workout-week mt-4" aria-label="This week at a glance">
          {workout.week.map((day) => {
            const state = weekDayState(day);
            const meta = WEEKDAYS[day.weekday - 1];
            const dayNum = parseDateStr(day.date).getDate();
            const stateText =
              state === 'done'
                ? `${day.completedExercises} exercise${day.completedExercises === 1 ? '' : 's'} completed`
                : state === 'rest'
                  ? 'rest day'
                  : state === 'open'
                    ? `${day.completedExercises} of ${day.totalExercises} exercises completed`
                    : 'nothing logged';
            return (
              <li
                key={day.date}
                className="workout-week-day"
                data-state={state}
                data-today={day.isToday}
                data-selected={day.date === date}
                aria-label={`${meta.label} ${dayNum}: ${stateText}`}
                title={`${meta.label} ${dayNum} — ${stateText}`}
              >
                <span className="workout-week-letter">{meta.short.slice(0, 2)}</span>
                <span className="workout-dot">
                  {state === 'done' ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : null}
                  {state === 'rest' ? <Moon size={13} aria-hidden="true" /> : null}
                </span>
                <span className="workout-week-num">{dayNum}</span>
              </li>
            );
          })}
        </ol>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.7rem] text-cream-300">
          <span className="flex items-center gap-1.5">
            <span className="workout-legend-dot" data-state="done" aria-hidden="true" /> Trained
          </span>
          <span className="flex items-center gap-1.5">
            <span className="workout-legend-dot" data-state="rest" aria-hidden="true" /> Rest
          </span>
          <span className="flex items-center gap-1.5">
            <span className="workout-legend-dot" data-state="empty" aria-hidden="true" /> Nothing logged
          </span>
        </div>
      </section>

      {/* Rest days */}
      <section className="board-subpanel" aria-label="Rest days">
        <label className="board-check">
          <input
            type="checkbox"
            checked={workout.explicitRest}
            disabled={restBusy}
            onChange={() => void toggleRestDay()}
          />
          <span>Rest day on {formatMediumDate(date)}</span>
        </label>
        {workout.weekdayRest ? (
          <p className="mt-2 rounded-lg border border-gold-300/20 bg-gold-300/5 px-3 py-2 text-xs leading-relaxed text-gold-200">
            {WEEKDAYS[isoWeekday - 1]?.label ?? 'This weekday'} is one of your weekly rest days, so this day already counts
            as rest. You can still log a workout if you train anyway.
          </p>
        ) : null}
        <fieldset className="mt-3 border-0 p-0">
          <legend className="field-label p-0">Weekly rest days</legend>
          <p className="field-hint mt-1">
            Pick weekdays that are always rest days. They count automatically every week and keep your streak going.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {WEEKDAYS.map((weekday) => {
              const active = settings.restDays.includes(weekday.id);
              return (
                <button
                  key={weekday.id}
                  type="button"
                  className="chip-btn"
                  data-active={active}
                  aria-pressed={active}
                  aria-label={`${weekday.label} weekly rest day`}
                  disabled={restBusy}
                  onClick={() => void toggleRestWeekday(weekday.id)}
                >
                  {weekday.short}
                </button>
              );
            })}
          </div>
        </fieldset>
        {workout.isRest ? (
          <p className="mt-3 text-xs leading-relaxed text-cream-200">
            This day is a rest day, so the workout pillar counts as complete. Your week strip shows it as rest.
          </p>
        ) : null}
      </section>

      {/* Add / edit exercise */}
      <form className="board-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-gold-200">
            {editingItem ? `Edit “${editingItem.exercise}”` : 'Add an exercise'}
          </h3>
          {editingItem ? (
            <button type="button" className="btn btn-quiet btn-sm" onClick={resetForm}>
              <Plus size={14} aria-hidden="true" />
              New exercise instead
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" aria-label="Quick fill exercise presets">
          <span className="mr-1 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-cream-300">Quick fill</span>
          {WORKOUT_PRESETS.map((preset) => (
            <button
              key={preset.exercise}
              type="button"
              className="chip-btn"
              onClick={() => applyPreset(preset)}
              aria-label={`Quick fill ${preset.exercise}: ${preset.sets} ${preset.sets === 1 ? 'set' : 'sets'} of ${
                preset.reps !== null
                  ? `${preset.reps} ${preset.reps === 1 ? 'rep' : 'reps'}`
                  : `${preset.durationMin} ${preset.durationMin === 1 ? 'minute' : 'minutes'}`
              }`}
            >
              {preset.exercise}
            </button>
          ))}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="workout-exercise">
            Exercise
          </label>
          <input
            ref={exerciseRef}
            id="workout-exercise"
            className="input"
            type="text"
            maxLength={80}
            placeholder="e.g. Push-ups"
            value={form.exercise}
            onChange={(event) => patch({ exercise: event.target.value })}
            data-autofocus=""
            autoComplete="off"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="field">
            <label className="field-label" htmlFor="workout-sets">
              Sets
            </label>
            <input
              id="workout-sets"
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              step={1}
              value={form.sets}
              onChange={(event) => patch({ sets: event.target.value })}
            />
          </div>
          <div className="field sm:col-span-2">
            <span className="field-label" id="workout-measure-label">
              Target per set
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="seg" role="group" aria-labelledby="workout-measure-label">
                <button
                  type="button"
                  className="seg-btn"
                  data-active={form.measure === 'reps'}
                  aria-pressed={form.measure === 'reps'}
                  onClick={() => patch({ measure: 'reps' })}
                >
                  Reps
                </button>
                <button
                  type="button"
                  className="seg-btn"
                  data-active={form.measure === 'duration'}
                  aria-pressed={form.measure === 'duration'}
                  onClick={() => patch({ measure: 'duration' })}
                >
                  Duration
                </button>
              </div>
              {form.measure === 'reps' ? (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <label className="sr-only" htmlFor="workout-reps">
                    Reps per set
                  </label>
                  <input
                    id="workout-reps"
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1000}
                    step={1}
                    value={form.reps}
                    onChange={(event) => patch({ reps: event.target.value })}
                  />
                  <span className="shrink-0 text-xs text-cream-200">reps</span>
                </div>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <label className="sr-only" htmlFor="workout-duration">
                    Duration per set in minutes
                  </label>
                  <input
                    id="workout-duration"
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={600}
                    step={1}
                    value={form.duration}
                    onChange={(event) => patch({ duration: event.target.value })}
                  />
                  <span className="shrink-0 text-xs text-cream-200">min</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="field sm:max-w-[12rem]">
          <label className="field-label" htmlFor="workout-time">
            Time of day
          </label>
          <input
            id="workout-time"
            className="input"
            type="time"
            value={form.timeOfDay}
            onChange={(event) => patch({ timeOfDay: event.target.value })}
          />
        </div>

        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="btn btn-gold" disabled={busy}>
            {form.editingId !== null ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            {busy ? 'Saving…' : form.editingId !== null ? 'Save changes' : 'Add exercise'}
          </button>
          {form.editingId !== null ? (
            <button type="button" className="btn btn-ghost" onClick={resetForm} disabled={busy}>
              Cancel
            </button>
          ) : null}
        </div>
      </form>

      {/* Exercise list */}
      <div>
        <h3 className="font-display text-base font-semibold text-gold-200">
          Exercises <span className="text-cream-300">({workout.items.length})</span>
        </h3>
        {workout.items.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-gold-300/25 bg-ink-950/30 px-4 py-5 text-sm text-cream-200">
            {workout.isRest
              ? 'No exercises planned — enjoy the rest day. Add one above if you decide to train.'
              : 'No exercises planned for this day yet. Add one above or pick a quick-fill preset.'}
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {workout.items.map((item) => (
              <li key={item.id} className="workout-item" data-completed={item.completed}>
                <button
                  type="button"
                  className="board-tick board-tick-lg"
                  aria-pressed={item.completed}
                  aria-label={item.completed ? `Mark ${item.exercise} as not done` : `Mark ${item.exercise} as done`}
                  disabled={busyId === item.id}
                  onClick={() => void toggleItem(item)}
                >
                  {item.completed ? <Check size={15} strokeWidth={3} aria-hidden="true" /> : null}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="workout-item-title">{item.exercise}</p>
                  <p className="workout-item-meta">
                    {measureLabel(item)} · {item.timeOfDay}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    className="btn btn-quiet btn-icon-sm"
                    aria-label={`Edit ${item.exercise}`}
                    onClick={() => startEdit(item)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-quiet btn-icon-sm schedule-delete"
                    aria-label={`Delete ${item.exercise}`}
                    disabled={busyId === item.id}
                    onClick={() => void removeItem(item)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
