import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flame,
  ListChecks,
  LoaderCircle,
  NotebookPen,
  Plus,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ProgressRing } from '../components/ProgressRing';
import { TaskRow } from '../components/TaskRow';
import { TaskFormModal } from '../components/TaskFormModal';
import { EmptyState } from '../components/EmptyState';
import { DailyLineChart } from '../components/charts/DailyLineChart';
import { CategoryRadial } from '../components/charts/CategoryRadial';
import { MonthlyBarChart } from '../components/charts/MonthlyBarChart';
import { useAppData } from '../context/AppDataContext';
import { useStats } from '../hooks/useStats';
import { useTaskToggle } from '../hooks/useTaskToggle';
import { PRIORITY_MAP } from '../lib/constants';
import { formatLongDate, greetingForNow, monthName, parseDateStr, todayStr } from '../lib/dates';
import type { Task } from '../types';

export function Dashboard() {
  const { goals, tasks, settings } = useAppData();
  const { toggleTask, busyIds } = useTaskToggle();
  const [addOpen, setAddOpen] = useState(false);

  const now = new Date();
  const year = settings.activeYear;
  const month = now.getMonth() + 1;
  const monthLabel = `${monthName(month, 'long')} ${year}`;
  const { stats, loading } = useStats(year, month);

  const goalById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const today = stats?.today ?? todayStr();

  const header = (
    <PageHeader
      eyebrow={formatLongDate(today)}
      title={`${greetingForNow(now)}, ${settings.displayName}`}
      subtitle="Here is how the year is unfolding. Every ring and chart below is drawn from your real tasks — nothing estimated, nothing invented."
      actions={
        <>
          <Link to="/notes" className="btn btn-ghost">
            <NotebookPen size={16} aria-hidden="true" />
            Today’s note
          </Link>
          <button type="button" className="btn btn-gold" onClick={() => setAddOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            Add task
          </button>
        </>
      }
    />
  );

  if (!stats) {
    return (
      <>
        {header}
        <div className="card card-edge flex flex-col items-center gap-3 px-6 py-16 text-center" aria-busy="true">
          <LoaderCircle size={26} className="animate-spin text-gold-300" aria-hidden="true" />
          <p className="text-sm text-cream-200">
            {loading ? 'Gathering your momentum…' : 'Your numbers will appear here in a moment.'}
          </p>
        </div>
        <TaskFormModal open={addOpen} onClose={() => setAddOpen(false)} />
      </>
    );
  }

  const pending = tasks.filter((t) => !t.completed);

  const focusRank = (t: Task): number => {
    if (t.dueDate === null) return 3;
    if (t.dueDate < today) return 0;
    if (t.dueDate === today) return 1;
    return 2;
  };
  const focus = [...pending]
    .sort((a, b) => {
      const ra = focusRank(a);
      const rb = focusRank(b);
      if (ra !== rb) return ra - rb;
      if (ra === 2 && a.dueDate !== b.dueDate) return (a.dueDate as string) < (b.dueDate as string) ? -1 : 1;
      const pa = PRIORITY_MAP[a.priority].rank;
      const pb = PRIORITY_MAP[b.priority].rank;
      if (pa !== pb) return pa - pb;
      return a.id - b.id;
    })
    .slice(0, 6);

  const upcoming = pending
    .filter((t): t is Task & { dueDate: string } => t.dueDate !== null && t.dueDate > today)
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      return PRIORITY_MAP[a.priority].rank - PRIORITY_MAP[b.priority].rank;
    })
    .slice(0, 5);

  const goalFor = (task: Task) => (task.goalId !== null ? goalById.get(task.goalId) ?? null : null);

  const { yearProgress, monthProgress, todayStats, streak, week } = stats;
  const todayTotal = todayStats.completed + todayStats.pendingDue;
  const todayPercent = todayTotal > 0 ? Math.round((todayStats.completed / todayTotal) * 100) : 0;
  const monthCompleted = stats.dailyCompletion.reduce((sum, d) => sum + d.completed, 0);
  const yearCompleted = stats.monthlyCompletion.reduce((sum, m) => sum + m.completed, 0);

  const tiles: { label: string; value: number; note: string; icon: typeof CheckCircle2; tone?: 'ember' }[] = [
    {
      label: 'Done today',
      value: todayStats.completed,
      note: todayStats.completed === 1 ? 'task completed' : 'tasks completed',
      icon: CheckCircle2,
    },
    { label: 'Due today', value: todayStats.pendingDue, note: 'still open', icon: CalendarClock },
    {
      label: 'Overdue',
      value: todayStats.overdue,
      note: todayStats.overdue === 0 ? 'nothing behind' : 'needs rescuing',
      icon: Clock,
      tone: todayStats.overdue > 0 ? 'ember' : undefined,
    },
    { label: 'Open tasks', value: todayStats.pendingTotal, note: 'across every goal', icon: ListChecks },
  ];

  return (
    <>
      {header}

      <div className="flex flex-col gap-5 xl:gap-6">
        {/* ---------------------------------------------------------- pulse hero */}
        <section className="card card-edge relative overflow-hidden p-5 sm:p-6 lg:p-7" aria-labelledby="pulse-title">
          <div className="page-bloom -left-24 -top-28 opacity-70" aria-hidden="true" />
          <div className="relative z-10 grid gap-8 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] xl:items-center">
            <div className="min-w-0">
              <p className="eyebrow">The pulse</p>
              <h2
                id="pulse-title"
                className="mt-2.5 text-balance font-display text-2xl font-bold leading-tight text-gold-300 sm:text-[1.75rem]"
              >
                A year built one day at a time.
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-cream-200">
                The rings measure the tasks actually due in each window — the year {year}, {monthName(month, 'long')}, and
                today. Tick a task and watch them fill.
              </p>

              <div className="mt-6 flex flex-wrap items-end justify-start gap-x-7 gap-y-6 sm:gap-x-9">
                <figure className="flex flex-col items-center gap-2 text-center">
                  <ProgressRing value={yearProgress.percent} size={136} label={`Year ${year} progress`} />
                  <figcaption>
                    <span className="block text-[0.7rem] font-bold uppercase tracking-[0.16em] text-gold-200">
                      Year {year}
                    </span>
                    <span className="mt-0.5 block text-xs text-cream-300">
                      {yearProgress.total === 0
                        ? 'No tasks due this year'
                        : `${yearProgress.done} of ${yearProgress.total} due done`}
                    </span>
                  </figcaption>
                </figure>

                <figure className="flex flex-col items-center gap-2 text-center">
                  <ProgressRing value={monthProgress.percent} size={104} label={`${monthLabel} progress`} />
                  <figcaption>
                    <span className="block text-[0.7rem] font-bold uppercase tracking-[0.16em] text-gold-200">
                      {monthName(month, 'long')}
                    </span>
                    <span className="mt-0.5 block text-xs text-cream-300">
                      {monthProgress.total === 0
                        ? 'No tasks due this month'
                        : `${monthProgress.done} of ${monthProgress.total} due done`}
                    </span>
                  </figcaption>
                </figure>

                <figure className="flex flex-col items-center gap-2 text-center">
                  <ProgressRing value={todayPercent} size={104} label="Today progress" />
                  <figcaption>
                    <span className="block text-[0.7rem] font-bold uppercase tracking-[0.16em] text-gold-200">
                      Today
                    </span>
                    <span className="mt-0.5 block text-xs text-cream-300">
                      {todayTotal === 0
                        ? 'Nothing due today'
                        : `${todayStats.completed} of ${todayTotal} done`}
                    </span>
                  </figcaption>
                </figure>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {tiles.map((tile) => {
                const Icon = tile.icon;
                const ember = tile.tone === 'ember';
                return (
                  <Link
                    key={tile.label}
                    to="/tasks"
                    className="rounded-2xl border border-gold-300/15 bg-ink-950/45 p-4 transition-colors hover:border-gold-300/45 hover:bg-ink-950/65"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-gold-200/85">
                        {tile.label}
                      </span>
                      <Icon size={16} className={ember ? 'text-ember-400' : 'text-gold-300'} aria-hidden="true" />
                    </div>
                    <p
                      className={`mt-2.5 font-display text-[1.9rem] font-bold leading-none ${
                        ember ? 'text-ember-300' : 'text-gold-300'
                      }`}
                    >
                      {tile.value}
                    </p>
                    <p className="mt-1.5 text-xs text-cream-300">{tile.note}</p>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* -------------------------------------------------- today's focus + momentum */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] xl:gap-6">
          <section className="card card-edge flex flex-col p-5 sm:p-6" aria-labelledby="focus-title">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 id="focus-title" className="font-display text-lg font-semibold text-gold-300">
                  Today’s focus
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                  Overdue first, then whatever is due today, then the soonest — up to six.
                </p>
              </div>
              <Link to="/tasks" className="btn btn-quiet btn-sm">
                All tasks
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>

            {focus.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="Nothing is waiting on you"
                message="No open tasks right now. Add something small you can finish today, or enjoy the cleared board."
              >
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAddOpen(true)}>
                  <Plus size={14} aria-hidden="true" />
                  Add a task
                </button>
              </EmptyState>
            ) : (
              <ul className="-mx-2 flex flex-col gap-0.5">
                {focus.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    today={today}
                    goal={goalFor(task)}
                    onToggle={(t) => void toggleTask(t)}
                    busy={busyIds.has(task.id)}
                  />
                ))}
              </ul>
            )}
          </section>

          <section className="card card-edge flex flex-col gap-5 p-5 sm:p-6" aria-labelledby="momentum-title">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow">Momentum</p>
                <h2 id="momentum-title" className="mt-2 flex items-baseline gap-2">
                  <span className="font-display text-[2.5rem] font-bold leading-none text-gold-300">
                    {streak.current}
                  </span>
                  <span className="text-sm text-cream-200">{streak.current === 1 ? 'day streak' : 'day streak'}</span>
                </h2>
              </div>
              <div className="icon-tile">
                <Flame
                  size={22}
                  className={streak.current > 0 ? 'text-gold-300' : 'text-cream-300'}
                  aria-hidden="true"
                />
              </div>
            </div>

            <ol className="grid grid-cols-7 gap-2" aria-label="Tasks completed on each of the last seven days">
              {week.map((d) => {
                const done = d.count > 0;
                const weekday = parseDateStr(d.date).toLocaleDateString('en-US', { weekday: 'short' });
                return (
                  <li key={d.date} className="flex flex-col items-center gap-1.5">
                    <span
                      className={`grid h-8 w-8 place-items-center rounded-full border text-[0.72rem] font-bold tabular-nums ${
                        done
                          ? 'border-gold-300 bg-gold-300 text-ink-950'
                          : d.isToday
                            ? 'border-gold-300 text-gold-200'
                            : 'border-gold-300/15 bg-ink-950/40 text-cream-300'
                      }`}
                      title={`${d.date}: ${d.count} completed`}
                    >
                      {d.count}
                    </span>
                    <span
                      className={`text-[0.62rem] font-bold uppercase tracking-wide ${
                        d.isToday ? 'text-gold-300' : 'text-cream-300'
                      }`}
                    >
                      {d.isToday ? 'Today' : weekday}
                    </span>
                  </li>
                );
              })}
            </ol>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <p className="text-[0.66rem] font-bold uppercase tracking-[0.14em] text-gold-200/80">Done today</p>
                <p className="mt-1 font-display text-xl font-bold text-gold-300">{streak.todayCompleted}</p>
              </div>
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <p className="text-[0.66rem] font-bold uppercase tracking-[0.14em] text-gold-200/80">Longest streak</p>
                <p className="mt-1 font-display text-xl font-bold text-gold-300">
                  {streak.longest} <span className="font-body text-xs font-medium text-cream-300">days</span>
                </p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-cream-300">
              {streak.todayCompleted > 0
                ? 'Today is already counted. Anything else you finish is a bonus.'
                : streak.current > 0
                  ? 'Tick one task today to keep the streak alive.'
                  : 'No active streak yet. One finished task today starts the fire.'}
            </p>
          </section>
        </div>

        {/* ------------------------------------------- daily line + category radial */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:gap-6">
          <section className="card card-edge p-5 sm:p-6" aria-labelledby="daily-title">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 id="daily-title" className="font-display text-lg font-semibold text-gold-300">
                  Daily follow-through
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                  Tasks completed on each day of {monthLabel}, by the day you ticked them off.
                </p>
              </div>
              <span className="pill pill-gold">
                {monthCompleted} completed in {monthName(month, 'short')}
              </span>
            </div>
            <DailyLineChart data={stats.dailyCompletion} monthLabel={monthLabel} />
          </section>

          <section className="card card-edge p-5 sm:p-6" aria-labelledby="category-title">
            <div className="mb-4">
              <h2 id="category-title" className="font-display text-lg font-semibold text-gold-300">
                Where your effort goes
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                Share of tasks completed in each category, counting only tasks linked to goals.
              </p>
            </div>
            <CategoryRadial data={stats.categories} />
          </section>
        </div>

        {/* ---------------------------------------------- monthly bar + next up list */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:gap-6">
          <section className="card card-edge p-5 sm:p-6" aria-labelledby="monthly-title">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 id="monthly-title" className="font-display text-lg font-semibold text-gold-300">
                  Momentum by month
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                  Tasks completed in each month of {year}. {monthName(month, 'long')} is lit in gold.
                </p>
              </div>
              <span className="pill pill-gold">
                {yearCompleted} completed in {year}
              </span>
            </div>
            <MonthlyBarChart data={stats.monthlyCompletion} year={year} highlightMonth={month} />
          </section>

          <section className="card card-edge flex flex-col p-5 sm:p-6" aria-labelledby="next-title">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 id="next-title" className="font-display text-lg font-semibold text-gold-300">
                  Next up
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                  The nearest deadlines after today. Nothing overdue appears here — check today’s focus for those.
                </p>
              </div>
              <Link to="/tasks" className="btn btn-quiet btn-sm">
                All tasks
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>

            {upcoming.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="The road ahead is clear"
                message="No open tasks have a due date after today. Schedule one and it will show up here."
              >
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAddOpen(true)}>
                  <Plus size={14} aria-hidden="true" />
                  Schedule a task
                </button>
              </EmptyState>
            ) : (
              <ul className="-mx-2 flex flex-col gap-0.5">
                {upcoming.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    today={today}
                    goal={goalFor(task)}
                    onToggle={(t) => void toggleTask(t)}
                    busy={busyIds.has(task.id)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <TaskFormModal open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
