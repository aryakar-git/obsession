import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Info, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import { Modal } from './Modal';
import { api, errorMessage } from '../lib/api';
import { PRIORITY_MAP, REPEAT_MAP } from '../lib/constants';
import { formatMediumDate, monthName } from '../lib/dates';
import { useAppData } from '../context/AppDataContext';
import { useFeedback } from '../context/FeedbackContext';
import type { GeneratedPlan, GoalWithProgress, PlanMilestone, PlanTask } from '../types';

interface GoalPlanModalProps {
  open: boolean;
  onClose: () => void;
  goal: GoalWithProgress | null;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/**
 * AI goal helper: fetches a suggested plan (monthly milestones + tasks) for an
 * annual goal and lets the user approve a subset before anything is saved.
 */
export function GoalPlanModal({ open, onClose, goal }: GoalPlanModalProps) {
  const { refresh } = useAppData();
  const { toast } = useFeedback();
  const goalId = goal?.id ?? null;
  const goalTitle = goal?.title ?? '';

  const [plan, setPlan] = useState<GeneratedPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [milestoneSel, setMilestoneSel] = useState<boolean[]>([]);
  const [taskSel, setTaskSel] = useState<boolean[]>([]);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open || goalId === null) return undefined;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setApplyError(null);
    setPlan(null);
    setMilestoneSel([]);
    setTaskSel([]);
    api
      .goalPlan(goalId)
      .then((res) => {
        if (cancelled) return;
        setPlan(res);
        setMilestoneSel(res.milestones.map(() => true));
        setTaskSel(res.tasks.map(() => true));
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, goalId, attempt]);

  const toggleMilestone = (index: number) => {
    setMilestoneSel((prev) => prev.map((v, i) => (i === index ? !v : v)));
  };
  const toggleTask = (index: number) => {
    setTaskSel((prev) => prev.map((v, i) => (i === index ? !v : v)));
  };

  // A task counts only when it is ticked and, if linked to a milestone, that milestone is approved too.
  const taskActive = (task: PlanTask, index: number): boolean => {
    if (task.milestoneIndex === null) return taskSel[index] === true;
    return milestoneSel[task.milestoneIndex] === true && taskSel[index] === true;
  };

  const selectedMilestones = milestoneSel.filter(Boolean).length;
  const selectedTasks = plan ? plan.tasks.filter((t, j) => taskActive(t, j)).length : 0;
  const totalSelected = selectedMilestones + selectedTasks;

  const selectAll = () => {
    if (!plan) return;
    setMilestoneSel(plan.milestones.map(() => true));
    setTaskSel(plan.tasks.map(() => true));
  };
  const clearAll = () => {
    if (!plan) return;
    setMilestoneSel(plan.milestones.map(() => false));
    setTaskSel(plan.tasks.map(() => false));
  };

  const handleApply = async () => {
    if (!plan || goalId === null || applying) return;
    const approvedMilestones: PlanMilestone[] = [];
    const indexMap = new Map<number, number>();
    plan.milestones.forEach((m, i) => {
      if (milestoneSel[i]) {
        indexMap.set(i, approvedMilestones.length);
        approvedMilestones.push(m);
      }
    });
    const approvedTasks: PlanTask[] = [];
    plan.tasks.forEach((t, j) => {
      if (!taskActive(t, j)) return;
      let milestoneIndex: number | null = null;
      if (t.milestoneIndex !== null) {
        const mapped = indexMap.get(t.milestoneIndex);
        if (mapped === undefined) return;
        milestoneIndex = mapped;
      }
      approvedTasks.push({ ...t, milestoneIndex });
    });
    if (approvedMilestones.length === 0 && approvedTasks.length === 0) return;

    setApplying(true);
    setApplyError(null);
    try {
      const result = await api.applyGoalPlan({ annualGoalId: goalId, milestones: approvedMilestones, tasks: approvedTasks });
      await refresh();
      toast(
        `Added ${plural(result.milestonesCreated, 'milestone')} and ${plural(result.tasksCreated, 'task')} to this goal.`,
        'success',
      );
      onClose();
    } catch (err) {
      setApplyError(errorMessage(err));
    } finally {
      setApplying(false);
    }
  };

  const taskRow = (task: PlanTask, j: number) => {
    const priority = PRIORITY_MAP[task.priority];
    const milestoneOn = task.milestoneIndex === null || milestoneSel[task.milestoneIndex] === true;
    const checked = taskActive(task, j);
    return (
      <li
        key={j}
        className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 transition-colors ${milestoneOn ? '' : 'opacity-45'}`}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          disabled={!milestoneOn}
          aria-label={`Include task “${task.title}”`}
          title={milestoneOn ? undefined : 'Tick its milestone first'}
          className="task-check"
          onClick={() => toggleTask(j)}
        >
          {checked ? <Check size={13} strokeWidth={3.4} aria-hidden="true" /> : null}
        </button>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium leading-snug text-cream-100">{task.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-cream-300">
            <span className={`pill ${priority.pill}`}>{priority.label}</span>
            {task.dueDate ? <span>Due {formatMediumDate(task.dueDate)}</span> : <span>No due date</span>}
            {task.repeat !== 'none' ? <span>{REPEAT_MAP[task.repeat].short}</span> : null}
          </div>
        </div>
      </li>
    );
  };

  const standaloneTasks = plan ? plan.tasks.map((t, j) => ({ t, j })).filter((x) => x.t.milestoneIndex === null) : [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!applying}
      size="xl"
      icon={<Sparkles size={20} aria-hidden="true" />}
      title="AI goal helper"
      subtitle={
        goal ? (
          <>
            Breaking down <span className="font-semibold text-gold-200">{goalTitle}</span> into monthly milestones and a
            first round of tasks. You choose what gets saved.
          </>
        ) : null
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-cream-200" aria-live="polite">
            {plan && !loading
              ? `${plural(selectedMilestones, 'milestone')} · ${plural(selectedTasks, 'task')} selected`
              : 'Nothing is saved until you approve.'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={applying}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => void handleApply()}
              disabled={applying || loading || !plan || totalSelected === 0}
            >
              {applying ? (
                <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <Check size={16} aria-hidden="true" />
              )}
              Add to goal
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {loading ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gold-300/25 bg-ink-950/30 px-6 py-12 text-center" aria-busy="true">
            <LoaderCircle size={26} className="animate-spin text-gold-300" aria-hidden="true" />
            <div>
              <p className="font-display text-base font-semibold text-gold-300">Sketching a plan…</p>
              <p className="mt-1 text-sm text-cream-200">
                {goalTitle ? <>Reading “{goalTitle}” and shaping milestones around it.</> : 'Shaping milestones around your goal.'}
              </p>
            </div>
          </div>
        ) : null}

        {!loading && loadError ? (
          <div className="flex flex-col gap-3">
            <div className="notice notice-error" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{loadError}</span>
            </div>
            <div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAttempt((a) => a + 1)}>
                <RefreshCw size={14} aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        ) : null}

        {!loading && plan ? (
          <>
            {plan.source === 'ai' ? (
              <div className="notice">
                <Sparkles size={16} className="text-gold-300" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Written by {plan.model ?? 'your local model'}.</p>
                  <p>Untick anything that does not fit. Nothing is created until you approve.</p>
                </div>
              </div>
            ) : (
              <div className="notice">
                <Info size={16} className="text-gold-300" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <p className="font-semibold">Built-in template plan.</p>
                  {plan.warning ? <p>{plan.warning}</p> : null}
                  <p>Untick anything that does not fit. Nothing is created until you approve.</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-gold-300">Suggested milestones and tasks</h3>
              <div className="flex items-center gap-1.5">
                <button type="button" className="chip-btn" onClick={selectAll} disabled={applying}>
                  Select all
                </button>
                <button type="button" className="chip-btn" onClick={clearAll} disabled={applying}>
                  Clear all
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setAttempt((a) => a + 1)}
                  disabled={applying}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Regenerate
                </button>
              </div>
            </div>

            {plan.milestones.length === 0 && plan.tasks.length === 0 ? (
              <p className="rounded-xl border border-dashed border-gold-300/25 px-4 py-6 text-center text-sm text-cream-200">
                The helper came back empty. Try regenerating the plan.
              </p>
            ) : null}

            <div className="flex flex-col gap-3">
              {plan.milestones.map((m, i) => {
                const on = milestoneSel[i] === true;
                const nested = plan.tasks.map((t, j) => ({ t, j })).filter((x) => x.t.milestoneIndex === i);
                return (
                  <section
                    key={i}
                    className={`rounded-2xl border p-3 transition-colors sm:p-4 ${
                      on ? 'border-gold-300/30 bg-ink-950/45' : 'border-gold-300/10 bg-ink-950/25'
                    }`}
                    aria-label={`Milestone ${i + 1}: ${m.title}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        aria-label={`Include milestone “${m.title}”`}
                        className="task-check"
                        onClick={() => toggleMilestone(i)}
                      >
                        {on ? <Check size={13} strokeWidth={3.4} aria-hidden="true" /> : null}
                      </button>
                      <div className={`min-w-0 flex-1 ${on ? '' : 'opacity-60'}`}>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <span className="pill pill-gold">
                            {monthName(m.month, 'short')} {goal?.year ?? ''}
                          </span>
                          <span className="text-xs text-cream-300">Target {formatMediumDate(m.targetDate)}</span>
                        </div>
                        <h4 className="mt-1.5 break-words font-display text-[1.02rem] font-semibold leading-snug text-gold-300">
                          {m.title}
                        </h4>
                        {m.description ? (
                          <p className="mt-1 break-words text-sm leading-relaxed text-cream-200">{m.description}</p>
                        ) : null}
                      </div>
                    </div>

                    {nested.length > 0 ? (
                      <div className="mt-3 border-t border-gold-300/12 pt-3 sm:ml-[2.1rem]">
                        <p className="mb-1 px-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-gold-200/80">
                          {on ? `${nested.length} linked ${nested.length === 1 ? 'task' : 'tasks'}` : 'Linked tasks follow this milestone'}
                        </p>
                        <ul className="flex flex-col gap-0.5">{nested.map((x) => taskRow(x.t, x.j))}</ul>
                      </div>
                    ) : null}
                  </section>
                );
              })}

              {standaloneTasks.length > 0 ? (
                <section className="rounded-2xl border border-gold-300/20 bg-ink-950/35 p-3 sm:p-4" aria-label="Tasks for the annual goal">
                  <div className="flex items-start gap-2.5">
                    <div className="icon-tile h-8 w-8 rounded-xl">
                      <Sparkles size={15} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="break-words font-display text-[1.02rem] font-semibold leading-snug text-gold-300">
                        Linked to the annual goal
                      </h4>
                      <p className="mt-0.5 text-xs text-cream-300">These support the whole year rather than one month.</p>
                    </div>
                  </div>
                  <ul className="mt-3 flex flex-col gap-0.5 border-t border-gold-300/12 pt-3 sm:ml-[2.1rem]">
                    {standaloneTasks.map((x) => taskRow(x.t, x.j))}
                  </ul>
                </section>
              ) : null}
            </div>
          </>
        ) : null}

        {applyError ? (
          <div className="notice notice-error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{applyError}</span>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
