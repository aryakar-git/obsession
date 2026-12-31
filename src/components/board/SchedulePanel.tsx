import { useRef, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { BLOCK_CATEGORIES, BLOCK_CATEGORY_MAP } from '../../lib/constants';
import { todayStr } from '../../lib/dates';
import {
  clockOptions,
  formatClock,
  formatClockRange,
  minutesOfDay,
  suggestedSlot,
} from '../../lib/board';
import { useFeedback } from '../../context/FeedbackContext';
import type { BlockCategory, TimeBlock } from '../../types';

export interface ScheduleSeed {
  editBlockId?: number;
  draft?: { startMin: number; endMin: number };
}

interface SchedulePanelProps {
  date: string;
  blocks: TimeBlock[];
  seed: ScheduleSeed | null;
  onRefresh: () => void;
}

interface FormState {
  editingId: number | null;
  title: string;
  category: BlockCategory;
  startMin: number;
  endMin: number;
  actualStartMin: number | null;
  actualEndMin: number | null;
  completed: boolean;
}

function freshForm(date: string, blocks: TimeBlock[], draft?: { startMin: number; endMin: number }): FormState {
  const slot = draft ?? suggestedSlot(date, todayStr(), blocks, minutesOfDay(new Date()));
  return {
    editingId: null,
    title: '',
    category: 'focus',
    startMin: slot.startMin,
    endMin: slot.endMin,
    actualStartMin: null,
    actualEndMin: null,
    completed: false,
  };
}

function formFromBlock(block: TimeBlock): FormState {
  return {
    editingId: block.id,
    title: block.title,
    category: block.category,
    startMin: block.startMin,
    endMin: block.endMin,
    actualStartMin: block.actualStartMin,
    actualEndMin: block.actualEndMin,
    completed: block.completed,
  };
}

export function SchedulePanel({ date, blocks, seed, onRefresh }: SchedulePanelProps) {
  const { toast } = useFeedback();
  const titleRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<FormState>(() => {
    if (seed?.editBlockId !== undefined) {
      const block = blocks.find((b) => b.id === seed.editBlockId);
      if (block) return formFromBlock(block);
    }
    return freshForm(date, blocks, seed?.draft);
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const editingBlock = form.editingId !== null ? blocks.find((b) => b.id === form.editingId) ?? null : null;
  const autoFocusTitle = Boolean(seed?.draft || seed?.editBlockId !== undefined);

  const patch = (partial: Partial<FormState>) => {
    setForm((prev) => ({ ...prev, ...partial }));
    if (error) setError(null);
  };

  const resetToNew = () => {
    setForm(freshForm(date, blocks));
    setError(null);
  };

  const startEdit = (block: TimeBlock) => {
    setForm(formFromBlock(block));
    setError(null);
    titleRef.current?.focus();
  };

  const changeStart = (startMin: number) => {
    setForm((prev) => ({
      ...prev,
      startMin,
      endMin: prev.endMin <= startMin ? Math.min(1440, startMin + 15) : prev.endMin,
    }));
    if (error) setError(null);
  };

  const changeActualStart = (value: string) => {
    setForm((prev) => {
      if (value === '') return { ...prev, actualStartMin: null, actualEndMin: null };
      const actualStartMin = Number(value);
      const duration = Math.max(15, prev.endMin - prev.startMin);
      const actualEndMin =
        prev.actualEndMin !== null && prev.actualEndMin > actualStartMin
          ? prev.actualEndMin
          : Math.min(1440, actualStartMin + duration);
      return { ...prev, actualStartMin, actualEndMin };
    });
    if (error) setError(null);
  };

  const changeActualEnd = (value: string) => {
    setForm((prev) => {
      if (value === '') return { ...prev, actualStartMin: null, actualEndMin: null };
      const actualEndMin = Number(value);
      const duration = Math.max(15, prev.endMin - prev.startMin);
      const actualStartMin =
        prev.actualStartMin !== null && prev.actualStartMin < actualEndMin
          ? prev.actualStartMin
          : Math.max(0, actualEndMin - duration);
      return { ...prev, actualStartMin, actualEndMin };
    });
    if (error) setError(null);
  };

  const clearActual = () => {
    setForm((prev) => ({ ...prev, actualStartMin: null, actualEndMin: null }));
    if (error) setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const title = form.title.trim();
    if (!title) {
      setError('Give the block a title.');
      titleRef.current?.focus();
      return;
    }
    if (form.endMin <= form.startMin) {
      setError('End time must be after start time.');
      return;
    }
    if ((form.actualStartMin === null) !== (form.actualEndMin === null)) {
      setError('Choose both actual times, or leave both blank.');
      return;
    }
    if (form.actualStartMin !== null && form.actualEndMin !== null && form.actualEndMin <= form.actualStartMin) {
      setError('Actual end time must be after actual start time.');
      return;
    }

    const payload = {
      title,
      category: form.category,
      startMin: form.startMin,
      endMin: form.endMin,
      actualStartMin: form.actualStartMin,
      actualEndMin: form.actualEndMin,
      completed: form.completed,
    };
    setBusy(true);
    setError(null);
    try {
      if (form.editingId !== null) {
        await api.updateBlock(form.editingId, payload);
        toast('Time block updated.', 'success');
      } else {
        await api.createBlock({ date, ...payload });
        toast('Time block added to your schedule.', 'success');
      }
      onRefresh();
      setForm((prev) => {
        // After saving, clear the editor for a fresh block (keeping a sensible slot).
        const next = freshForm(date, blocks);
        if (prev.editingId === null) {
          const after = Math.min(22 * 60, Math.ceil(prev.endMin / 60) * 60);
          return { ...next, startMin: after, endMin: Math.min(1440, after + 60) };
        }
        return next;
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleDone = async (block: TimeBlock) => {
    if (busyId !== null) return;
    setBusyId(block.id);
    try {
      const updated = await api.updateBlock(block.id, { completed: !block.completed });
      onRefresh();
      setForm((prev) =>
        prev.editingId === block.id
          ? {
              ...prev,
              completed: updated.completed,
              actualStartMin: updated.actualStartMin,
              actualEndMin: updated.actualEndMin,
            }
          : prev,
      );
      toast(updated.completed ? `“${block.title}” marked done.` : `“${block.title}” marked not done.`, 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const removeBlock = async (block: TimeBlock) => {
    if (busyId !== null) return;
    setBusyId(block.id);
    try {
      await api.deleteBlock(block.id);
      if (form.editingId === block.id) setForm(freshForm(date, blocks));
      setError(null);
      onRefresh();
      toast(`“${block.title}” deleted.`, 'success');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const startOptions = clockOptions(0, 23 * 60 + 45, 15, [form.startMin]);
  const endOptions = clockOptions(15, 1440, 15, [form.endMin]);
  const actualStartOptions = clockOptions(0, 23 * 60 + 45, 15, [form.actualStartMin]);
  const actualEndOptions = clockOptions(15, 1440, 15, [form.actualEndMin]);
  const hasActual = form.actualStartMin !== null || form.actualEndMin !== null;

  return (
    <div className="flex flex-col gap-5">
      <form className="board-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-gold-200">
            {editingBlock ? `Edit “${editingBlock.title}”` : 'Add a time block'}
          </h3>
          {editingBlock ? (
            <button type="button" className="btn btn-quiet btn-sm" onClick={resetToNew}>
              <Plus size={14} aria-hidden="true" />
              New block instead
            </button>
          ) : null}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="block-title">
            Title
          </label>
          <input
            ref={titleRef}
            id="block-title"
            className="input"
            type="text"
            maxLength={80}
            placeholder="e.g. Deep work, Gym session, Reading"
            value={form.title}
            onChange={(event) => patch({ title: event.target.value })}
            data-autofocus={autoFocusTitle ? '' : undefined}
            autoComplete="off"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="field">
            <label className="field-label" htmlFor="block-category">
              Category
            </label>
            <span className="select-wrap">
              <select
                id="block-category"
                className="select"
                value={form.category}
                onChange={(event) => patch({ category: event.target.value as BlockCategory })}
              >
                {BLOCK_CATEGORIES.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.label} — {category.hint}
                  </option>
                ))}
              </select>
              <span className="select-chevron" aria-hidden="true">
                ▾
              </span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="field">
              <label className="field-label" htmlFor="block-start">
                Start
              </label>
              <span className="select-wrap">
                <select
                  id="block-start"
                  className="select"
                  value={form.startMin}
                  onChange={(event) => changeStart(Number(event.target.value))}
                >
                  {startOptions.map((minute) => (
                    <option key={minute} value={minute}>
                      {formatClock(minute)}
                    </option>
                  ))}
                </select>
                <span className="select-chevron" aria-hidden="true">
                  ▾
                </span>
              </span>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="block-end">
                End
              </label>
              <span className="select-wrap">
                <select
                  id="block-end"
                  className="select"
                  value={form.endMin}
                  onChange={(event) => patch({ endMin: Number(event.target.value) })}
                >
                  {endOptions.map((minute) => (
                    <option key={minute} value={minute}>
                      {formatClock(minute)}
                    </option>
                  ))}
                </select>
                <span className="select-chevron" aria-hidden="true">
                  ▾
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-gold-300/12 bg-ink-950/35 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-gold-200">Actual times (optional)</p>
            {hasActual ? (
              <button type="button" className="btn btn-quiet btn-sm" onClick={clearActual}>
                Clear actual
              </button>
            ) : null}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <div className="field">
              <label className="field-label" htmlFor="block-actual-start">
                Actual start
              </label>
              <span className="select-wrap">
                <select
                  id="block-actual-start"
                  className="select"
                  value={form.actualStartMin === null ? '' : String(form.actualStartMin)}
                  onChange={(event) => changeActualStart(event.target.value)}
                >
                  <option value="">Not recorded</option>
                  {actualStartOptions.map((minute) => (
                    <option key={minute} value={minute}>
                      {formatClock(minute)}
                    </option>
                  ))}
                </select>
                <span className="select-chevron" aria-hidden="true">
                  ▾
                </span>
              </span>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="block-actual-end">
                Actual end
              </label>
              <span className="select-wrap">
                <select
                  id="block-actual-end"
                  className="select"
                  value={form.actualEndMin === null ? '' : String(form.actualEndMin)}
                  onChange={(event) => changeActualEnd(event.target.value)}
                >
                  <option value="">Not recorded</option>
                  {actualEndOptions.map((minute) => (
                    <option key={minute} value={minute}>
                      {formatClock(minute)}
                    </option>
                  ))}
                </select>
                <span className="select-chevron" aria-hidden="true">
                  ▾
                </span>
              </span>
            </div>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-cream-300">
            {editingBlock && editingBlock.completed
              ? 'This block is done. Clearing both actual times fills them from the planned times again.'
              : 'Leave blank to use the planned times when you mark the block done. Recorded times show in the Actual lane of the chart.'}
          </p>
        </div>

        <label className="board-check">
          <input
            type="checkbox"
            checked={form.completed}
            onChange={(event) => patch({ completed: event.target.checked })}
          />
          <span>Mark this block as done</span>
        </label>

        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="btn btn-gold" disabled={busy}>
            {form.editingId !== null ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            {busy ? 'Saving…' : form.editingId !== null ? 'Save changes' : 'Add block'}
          </button>
          {form.editingId !== null ? (
            <button type="button" className="btn btn-ghost" onClick={resetToNew} disabled={busy}>
              Cancel
            </button>
          ) : null}
        </div>
      </form>

      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-gold-200">
            Planned blocks <span className="text-cream-300">({blocks.length})</span>
          </h3>
        </div>
        {blocks.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-gold-300/25 bg-ink-950/30 px-4 py-5 text-sm text-cream-200">
            No blocks yet. Add your first block above — it will appear on the 24-hour chart straight away.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {blocks.map((block) => {
              const category = BLOCK_CATEGORY_MAP[block.category];
              const hasRecorded = block.actualStartMin !== null && block.actualEndMin !== null;
              const editing = form.editingId === block.id;
              return (
                <li key={block.id} className="schedule-item" data-completed={block.completed} data-editing={editing}>
                  <button
                    type="button"
                    className="board-tick"
                    aria-pressed={block.completed}
                    aria-label={block.completed ? `Mark ${block.title} as not done` : `Mark ${block.title} as done`}
                    disabled={busyId === block.id}
                    onClick={() => void toggleDone(block)}
                  >
                    {block.completed ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : null}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="schedule-item-title">
                      <span className="board-swatch" style={{ backgroundColor: category.color }} aria-hidden="true" />
                      <span className="min-w-0 break-words">{block.title}</span>
                    </p>
                    <p className="schedule-item-meta">
                      {formatClockRange(block.startMin, block.endMin)} · {category.label}
                      {block.completed ? ' · Done' : ''}
                    </p>
                    {hasRecorded ? (
                      <p className="schedule-item-meta">
                        Actual {formatClockRange(block.actualStartMin as number, block.actualEndMin as number)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="btn btn-quiet btn-icon-sm"
                      aria-label={`Edit ${block.title}`}
                      onClick={() => startEdit(block)}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-quiet btn-icon-sm schedule-delete"
                      aria-label={`Delete ${block.title}`}
                      disabled={busyId === block.id}
                      onClick={() => void removeBlock(block)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
