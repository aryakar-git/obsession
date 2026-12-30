import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Plus,
  Target,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { GoalCard } from '../components/GoalCard';
import { GoalFormModal } from '../components/GoalFormModal';
import { GoalPlanModal } from '../components/GoalPlanModal';
import { CompletionHeatmap } from '../components/charts/CompletionHeatmap';
import { EmptyState } from '../components/EmptyState';
import { Select } from '../components/Select';
import { useAppData } from '../context/AppDataContext';
import { useFeedback } from '../context/FeedbackContext';
import { useStats } from '../hooks/useStats';
import { api, errorMessage } from '../lib/api';
import type { GoalWithProgress } from '../types';

export function AnnualBoard() {
  const { goals, settings, updateSettings, refresh } = useAppData();
  const { toast, confirm } = useFeedback();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const year = settings.activeYear;

  const { stats } = useStats(year, currentMonth);
  const statsReady = stats !== null && stats.year === year;

  const [form, setForm] = useState<{ open: boolean; goal: GoalWithProgress | null }>({ open: false, goal: null });
  const [planGoal, setPlanGoal] = useState<GoalWithProgress | null>(null);

  const annualGoals = useMemo(() => goals.filter((g) => g.type === 'annual' && g.year === year), [goals, year]);
  const monthlyGoals = useMemo(() => goals.filter((g) => g.type === 'monthly' && g.year === year), [goals, year]);
  const hasOtherYearGoals = useMemo(() => goals.some((g) => g.type === 'annual' && g.year !== year), [goals, year]);

  const yearOptions = useMemo(() => {
    const set = new Set<number>();
    for (let y = currentYear - 2; y <= currentYear + 4; y += 1) set.add(y);
    set.add(year);
    for (const g of goals) set.add(g.year);
    return [...set].sort((a, b) => a - b);
  }, [goals, year, currentYear]);

  const changeYear = async (next: number) => {
    if (next === year || next < 2000 || next > 2100) return;
    try {
      await updateSettings({ activeYear: next });
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const handleDelete = async (goal: GoalWithProgress) => {
    const milestoneCount = goal.monthlyCount ?? 0;
    const ok = await confirm({
      title: `Delete “${goal.title}”?`,
      message:
        milestoneCount > 0
          ? `This also deletes its ${milestoneCount} monthly ${milestoneCount === 1 ? 'milestone' : 'milestones'}. Tasks linked to this goal or its milestones stay in your task list but become unlinked. This cannot be undone.`
          : 'Tasks linked to this goal stay in your task list but become unlinked. This cannot be undone.',
      confirmLabel: 'Delete goal',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteGoal(goal.id);
      toast('Goal deleted.', 'success');
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const monthsWithMilestones = new Set(monthlyGoals.map((g) => g.month)).size;
  const yearCompleted = statsReady ? stats.monthlyCompletion.reduce((sum, m) => sum + m.completed, 0) : 0;
  const yearProgress = statsReady ? stats.yearProgress : null;

  const tiles: { label: string; value: string; note: string; icon: LucideIcon }[] = [
    {
      label: 'Annual goals',
      value: String(annualGoals.length),
      note: annualGoals.length === 0 ? 'none set for this year yet' : 'guiding this year',
      icon: Target,
    },
    {
      label: 'Monthly milestones',
      value: String(monthlyGoals.length),
      note:
        monthlyGoals.length === 0
          ? 'none mapped yet'
          : `across ${monthsWithMilestones} ${monthsWithMilestones === 1 ? 'month' : 'months'}`,
      icon: CalendarRange,
    },
    {
      label: 'Tasks due this year',
      value: yearProgress ? `${yearProgress.percent}%` : '—',
      note: !yearProgress
        ? 'Loading…'
        : yearProgress.total === 0
          ? 'no due dates set yet'
          : `${yearProgress.done} of ${yearProgress.total} tasks done`,
      icon: TrendingUp,
    },
    {
      label: 'Completed this year',
      value: statsReady ? String(yearCompleted) : '—',
      note: !statsReady ? 'Loading…' : yearCompleted === 1 ? 'task ticked off' : 'tasks ticked off',
      icon: CheckCircle2,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Annual board"
        title={`The year ${year}, on one page`}
        subtitle={`The long view: the goals you are chasing, the milestones mapped to each month, and every day you showed up.`}
        actions={
          <>
            <div className="flex items-center gap-1 rounded-2xl border border-gold-300/20 bg-ink-950/45 p-1.5">
              <button
                type="button"
                className="btn btn-quiet btn-icon-sm"
                aria-label="Previous year"
                onClick={() => void changeYear(year - 1)}
                disabled={year <= 2000}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <label className="sr-only" htmlFor="annual-year-select">
                Active year
              </label>
              <Select
                id="annual-year-select"
                className="month-nav w-[5.9rem]"
                value={year}
                onChange={(e) => void changeYear(Number(e.target.value))}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                className="btn btn-quiet btn-icon-sm"
                aria-label="Next year"
                onClick={() => void changeYear(year + 1)}
                disabled={year >= 2100}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
            {year !== currentYear ? (
              <button type="button" className="btn btn-ghost" onClick={() => void changeYear(currentYear)}>
                Back to {currentYear}
              </button>
            ) : null}
            <button type="button" className="btn btn-gold" onClick={() => setForm({ open: true, goal: null })}>
              <Plus size={16} aria-hidden="true" />
              New annual goal
            </button>
          </>
        }
      />

      <div className="flex flex-col gap-5 xl:gap-6">
        {/* ------------------------------------------------------- summary tiles */}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {tiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <div key={tile.label} className="card card-edge flex items-start justify-between gap-3 p-4 sm:p-5">
                <div className="min-w-0">
                  <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-gold-200/85">{tile.label}</p>
                  <p className="mt-2 font-display text-[1.65rem] font-bold leading-none text-gold-300">{tile.value}</p>
                  <p className="mt-1.5 text-xs leading-snug text-cream-300">{tile.note}</p>
                </div>
                <div className="icon-tile h-9 w-9 rounded-xl">
                  <Icon size={17} aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </div>

        {/* --------------------------------------------------------- annual goals */}
        <section aria-labelledby="annual-goals-title">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              <h2 id="annual-goals-title" className="font-display text-xl font-semibold text-gold-300">
                Annual goals
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                Each ring fills as the tasks linked to the goal — including tasks on its monthly milestones — get ticked
                off.
              </p>
            </div>
            {annualGoals.length > 0 ? (
              <span className="pill pill-ink">
                {annualGoals.length} {annualGoals.length === 1 ? 'goal' : 'goals'} in {year}
              </span>
            ) : null}
          </div>

          {annualGoals.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title={`No annual goals for ${year} yet`}
              message={
                hasOtherYearGoals
                  ? `Nothing is mapped to ${year} yet. Try another year with the switcher above, or start a new goal here.`
                  : 'Start with one or two goals you truly care about. Give each a target date, then break it into monthly milestones — by hand or with the AI goal helper.'
              }
            >
              <button type="button" className="btn btn-gold btn-sm" onClick={() => setForm({ open: true, goal: null })}>
                <Plus size={14} aria-hidden="true" />
                New annual goal
              </button>
            </EmptyState>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {annualGoals.map((goal) => (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  variant="annual"
                  onEdit={(g) => setForm({ open: true, goal: g })}
                  onDelete={(g) => void handleDelete(g)}
                  onPlan={(g) => setPlanGoal(g)}
                />
              ))}
            </div>
          )}
        </section>

        {/* ----------------------------------------------------- 12-month overview */}
        <section aria-labelledby="year-glance-title">
          <div className="mb-4">
            <h2 id="year-glance-title" className="font-display text-xl font-semibold text-gold-300">
              The year at a glance
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
              Every month links to its own board. The bar shows the share of tasks due that month that are done.
            </p>
          </div>

          {statsReady ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {stats.monthsOverview.map((m) => {
                const isCurrent = year === currentYear && m.month === currentMonth;
                return (
                  <Link
                    key={m.month}
                    to={`/monthly?year=${year}&month=${m.month}`}
                    className="month-tile"
                    data-current={isCurrent ? 'true' : undefined}
                    aria-label={`Open ${m.label} ${year}: ${m.goals} ${m.goals === 1 ? 'milestone' : 'milestones'}, ${m.done} of ${m.total} tasks due done`}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-[0.98rem] font-semibold text-gold-200">
                        {m.label}
                        {isCurrent ? <span className="ml-2 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-gold-300">Now</span> : null}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-cream-200">
                        {m.total > 0 ? `${m.percent}%` : '—'}
                        <ArrowUpRight size={12} className="text-gold-300" aria-hidden="true" />
                      </span>
                    </span>
                    <span className="micro-bar" aria-hidden="true">
                      <span style={{ width: `${m.total > 0 ? Math.min(100, Math.max(0, m.percent)) : 0}%` }} />
                    </span>
                    <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[0.72rem] text-cream-300">
                      <span>
                        {m.goals} {m.goals === 1 ? 'milestone' : 'milestones'}
                      </span>
                      <span className="tabular-nums">
                        {m.done}/{m.total} due done
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="card card-edge flex items-center justify-center gap-2.5 px-6 py-10 text-sm text-cream-200" aria-busy="true">
              <LoaderCircle size={18} className="animate-spin text-gold-300" aria-hidden="true" />
              Loading the month-by-month overview…
            </div>
          )}
        </section>

        {/* ---------------------------------------------------------------- heatmap */}
        {statsReady ? (
          <CompletionHeatmap data={stats.heatmap} year={year} today={stats.today} />
        ) : (
          <div className="card card-edge flex items-center justify-center gap-2.5 px-6 py-12 text-sm text-cream-200" aria-busy="true">
            <LoaderCircle size={18} className="animate-spin text-gold-300" aria-hidden="true" />
            Counting the days you showed up…
          </div>
        )}
      </div>

      <GoalFormModal
        open={form.open}
        onClose={() => setForm({ open: false, goal: null })}
        goal={form.goal}
        defaults={{ type: 'annual', year }}
      />
      <GoalPlanModal open={planGoal !== null} onClose={() => setPlanGoal(null)} goal={planGoal} />
    </>
  );
}
