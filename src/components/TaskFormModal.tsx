import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, LoaderCircle, Plus, ListTodo } from 'lucide-react';
import { Modal } from './Modal';
import { Select } from './Select';
import { api, errorMessage } from '../lib/api';
import { addDaysStr, monthName, todayStr } from '../lib/dates';
import { PRIORITIES, REPEATS } from '../lib/constants';
import { useAppData } from '../context/AppDataContext';
import { useFeedback } from '../context/FeedbackContext';
import type { Priority, Repeat, Task, TaskInput } from '../types';

interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  /** When provided the form edits this task; otherwise it creates a new one. */
  task?: Task | null;
  defaults?: { goalId?: number | null; dueDate?: string | null };
}

export function TaskFormModal({ open, onClose, task, defaults }: TaskFormModalProps) {
  const { goals, refresh } = useAppData();
  const { toast } = useFeedback();
  const formId = useId();

  const [title, setTitle] = useState('');
  const [goalId, setGoalId] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? '');
    setGoalId(task?.goalId != null ? String(task.goalId) : defaults?.goalId != null ? String(defaults.goalId) : '');
    setPriority(task?.priority ?? 'medium');
    setDueDate(task ? (task.dueDate ?? '') : (defaults?.dueDate ?? ''));
    setRepeat(task?.repeat ?? 'none');
    setTitleError(null);
    setFormError(null);
    setSaving(false);
  }, [open, task, defaults]);

  const today = todayStr();
  const annualGoals = goals.filter((g) => g.type === 'annual');
  const monthlyGoals = goals.filter((g) => g.type === 'monthly');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleError('Give the task a title.');
      titleRef.current?.focus();
      return;
    }
    setSaving(true);
    setFormError(null);
    const input: TaskInput = {
      title: trimmed,
      goalId: goalId ? Number(goalId) : null,
      priority,
      dueDate: dueDate || null,
      repeat,
    };
    try {
      if (task) {
        await api.updateTask(task.id, input);
        toast('Task updated.', 'success');
      } else {
        await api.createTask(input);
        toast('Task added.', 'success');
      }
      await refresh();
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const quickDates: { label: string; value: string }[] = [
    { label: 'Today', value: today },
    { label: 'Tomorrow', value: addDaysStr(today, 1) },
    { label: 'In a week', value: addDaysStr(today, 7) },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="lg"
      icon={<ListTodo size={20} aria-hidden="true" />}
      title={task ? 'Edit task' : 'Add a task'}
      subtitle={
        task
          ? 'Update the details. Changes show up on every chart right away.'
          : 'Small promises, tracked. Link it to a goal so your progress rings move.'
      }
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form={formId} className="btn btn-gold" disabled={saving}>
            {saving ? (
              <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
            ) : task ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Plus size={16} aria-hidden="true" />
            )}
            {task ? 'Save changes' : 'Add task'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="field">
          <label className="field-label" htmlFor={`${formId}-title`}>
            Title
          </label>
          <input
            ref={titleRef}
            id={`${formId}-title`}
            data-autofocus
            className="input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (titleError) setTitleError(null);
            }}
            placeholder="e.g. Draft the launch email"
            maxLength={180}
            aria-invalid={titleError ? 'true' : undefined}
            aria-describedby={titleError ? `${formId}-title-error` : undefined}
          />
          {titleError ? (
            <p id={`${formId}-title-error`} className="field-error" role="alert">
              {titleError}
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="field">
            <label className="field-label" htmlFor={`${formId}-goal`}>
              Linked goal
            </label>
            <Select id={`${formId}-goal`} value={goalId} onChange={(e) => setGoalId(e.target.value)}>
              <option value="">No goal</option>
              {annualGoals.length > 0 ? (
                <optgroup label="Annual goals">
                  {annualGoals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {monthlyGoals.length > 0 ? (
                <optgroup label="Monthly milestones">
                  {monthlyGoals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {monthName(g.month ?? 1, 'short')} · {g.title}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </Select>
            <p className="field-hint">Tasks linked to a goal feed its progress ring.</p>
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`${formId}-due`}>
              Due date
            </label>
            <input
              id={`${formId}-due`}
              type="date"
              className="input"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5">
              {quickDates.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  className="chip-btn"
                  data-active={dueDate === q.value ? 'true' : undefined}
                  onClick={() => setDueDate(q.value)}
                >
                  {q.label}
                </button>
              ))}
              {dueDate ? (
                <button type="button" className="chip-btn" onClick={() => setDueDate('')}>
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="field">
            <span className="field-label" id={`${formId}-priority-label`}>
              Priority
            </span>
            <div className="seg self-start" role="group" aria-labelledby={`${formId}-priority-label`}>
              {PRIORITIES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="seg-btn"
                  data-active={priority === p.id ? 'true' : undefined}
                  aria-pressed={priority === p.id}
                  onClick={() => setPriority(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`${formId}-repeat`}>
              Repeat
            </label>
            <Select id={`${formId}-repeat`} value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
              {REPEATS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </Select>
            <p className="field-hint">
              {repeat === 'none'
                ? 'One-off tasks simply get ticked off.'
                : 'Ticking it off schedules the next occurrence after today.'}
            </p>
          </div>
        </div>

        {formError ? (
          <div className="notice notice-error" role="alert">
            {formError}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
