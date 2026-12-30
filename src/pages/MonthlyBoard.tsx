import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Plus,
  Trophy,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ProgressRing } from '../components/ProgressRing';
import { GoalCard } from '../components/GoalCard';
import { GoalFormModal, type GoalFormDefaults } from '../components/GoalFormModal';
import { TaskRow } from '../components/TaskRow';
import { TaskFormModal } from '../components/TaskFormModal';
import { EmptyState } from '../components/EmptyState';
import { Select } from '../components/Select';
import { useAppData } from '../context/AppDataContext';
import { useFeedback } from '../context/FeedbackContext';
import { useStats } from '../hooks/useStats';
import { useTaskToggle } from '../hooks/useTaskToggle';
import { api, errorMessage } from '../lib/api';
import { PRIORITY_MAP } from '../lib/constants';
import {
  addMonths,
  formatLongDate,
  formatShortDate,
  lastDayOfMonth,
  monthCalendar,
  monthName,
  parseDateStr,
  todayStr,
  weekdayLabelsMondayFirst,
  type CalendarCell,
} from '../lib/dates';
import type { GoalWithProgress, Task } from '../types';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

interface TaskModalState {
  open: boolean;
  task: Task | null;
  defaults?: { goalId?: number | null; dueDate?: string | null };
}

interface GoalModalState {
  open: boolean;
  goal: GoalWithProgress | null;
  defaults?: GoalFormDefaults;
}

export function MonthlyBoard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { goals, tasks, settings, refresh } = useAppData();
  const { toast, confirm } = useFeedback();
  const { toggleTask, busyIds } = useTaskToggle();

  const now = new Date();
  const today = todayStr();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  // URL is the source of truth so months can be linked and bookmarked.
  const paramYear = Number(searchParams.get('year'));
  const paramMonth = Number(searchParams.get('month'));
  const year = Number.isInteger(paramYear) && paramYear >= 2000 && paramYear <= 2100 ? paramYear : settings.activeYear;
  const month = Number.isInteger(paramMonth) && paramMonth >= 1 && paramMonth <= 12 ? paramMonth : currentMonth;
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const monthTitle = `${monthName(month, 'long')} ${year}`;
  const isCurrentMonth = year === currentYear && month === currentMonth;

  const { stats } = useStats(year, month);
  const statsReady = stats !== null && stats.year === year && stats.month === month;

  const [selectedDay, setSelectedDay] = useState<string | null>(() => (today.startsWith(monthPrefix) ? today : null));
  const [taskModal, setTaskModal] = useState<TaskModalState>({ open: false, task: null });
  const [goalModal, setGoalModal] = useState<GoalModalState>({ open: false, goal: null });

  // Keep the selected day inside the month being viewed (covers browser back/forward and outside links).
  useEffect(() => {
    setSelectedDay((prev) => {
      if (prev && prev.startsWith(monthPrefix)) return prev;
      return today.startsWith(monthPrefix) ? today : null;
    });
  }, [monthPrefix, today]);

  const goTo = (nextYear: number, nextMonth: number) => {
    setSearchParams({ year: String(nextYear), month: String(nextMonth) }, { replace: true });
  };

  const monthsView = (nextYear: number, nextMonth: number) => {
    if (nextYear < 2000 || nextYear > 2100 || nextMonth < 1 || nextMonth > 12) return;
    if (nextYear === year && nextMonth === month) return;
    const nextPrefix = `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
    setSelectedDay((prev) => (prev && prev.startsWith(nextPrefix) ? prev : today.startsWith(nextPrefix) ? today : null));
    goTo(nextYear, nextMonth);
  };

  const stepMonth = (delta: number) => {
    const next = addMonths(year, month, delta);
    monthsView(next.year, next.month);
  };

  const jumpToToday = () => {
    setSelectedDay(today);
    if (!isCurrentMonth) goTo(currentYear, currentMonth);
  };

  const selectDay = (cell: CalendarCell) => {
    setSelectedDay(cell.date);
    if (!cell.inMonth) {
      const d = parseDateStr(cell.date);
      monthsView(d.getFullYear(), d.getMonth() + 1);
    }
  };

  const yearOptions = useMemo(() => {
    const set = new Set<number>();
    for (let y = currentYear - 2; y <= currentYear + 4; y += 1) set.add(y);
    set.add(year);
    for (const g of goals) set.add(g.year);
    return [...set].sort((a, b) => a - b);
  }, [goals, year, currentYear]);

  const annualGoals = useMemo(() => goals.filter((g) => g.type === 'annual'), [goals]);
  const milestones = useMemo(
    () => goals.filter((g) => g.type === 'monthly' && g.year === year && g.month === month),
    [goals, year, month],
  );
  const goalById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.dueDate) continue;
      const list = map.get(t.dueDate);
      if (list) list.push(t);
      else map.set(t.dueDate, [t]);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          Number(a.completed) - Number(b.completed) ||
          PRIORITY_MAP[a.priority].rank - PRIORITY_MAP[b.priority].rank ||
          a.id - b.id,
      );
    }
    return map;
  }, [tasks]);

  const weeks = useMemo(() => monthCalendar(year, month), [year, month]);
  const dayTasks = selectedDay ? tasksByDate.get(selectedDay) ?? [] : [];
  const openDayCount = dayTasks.filter((t) => !t.completed).length;
  const doneDayCount = dayTasks.length - openDayCount;

  // Where a new task from a milestone card lands when no calendar day is selected.
  const fallbackDue = isCurrentMonth ? today : lastDayOfMonth(year, month);
  const milestoneDue = selectedDay ?? fallbackDue;

  const monthProgress = statsReady && stats ? stats.monthProgress : null;
  const monthCompleted = statsReady && stats ? (stats.monthlyCompletion[month - 1]?.completed ?? 0) : 0;
  const prevDisabled = (() => {
    const p = addMonths(year, month, -1);
    return p.year < 2000;
  })();
  const nextDisabled = (() => {
    const n = addMonths(year, month, 1);
    return n.year > 2100;
  })();

  const openNewMilestone = () => setGoalModal({ open: true, goal: null, defaults: { type: 'monthly', year, month } });
  const openEditMilestone = (goal: GoalWithProgress) => setGoalModal({ open: true, goal });
  const closeGoalModal = () => setGoalModal((prev) => ({ ...prev, open: false }));

  const openAddTaskForDay = (day: string) =>
    setTaskModal({ open: true, task: null, defaults: { goalId: null, dueDate: day } });
  const openAddTaskForGoal = (goal: GoalWithProgress) =>
    setTaskModal({ open: true, task: null, defaults: { goalId: goal.id, dueDate: milestoneDue } });
  const openEditTask = (task: Task) => setTaskModal({ open: true, task });
  const closeTaskModal = () => setTaskModal((prev) => ({ ...prev, open: false }));

  const handleDeleteMilestone = async (goal: GoalWithProgress) => {
    const ok = await confirm({
      title: `Delete “${goal.title}”?`,
      message:
        'Tasks linked to this milestone stay in your task list but become unlinked from it. This cannot be undone.',
      confirmLabel: 'Delete milestone',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteGoal(goal.id);
      toast('Milestone deleted.', 'success');
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const handleDeleteTask = async (task: Task) => {
    const ok = await confirm({
      title: `Delete “${task.title}”?`,
      message: 'It will be removed from your task list, stats and goal progress. This cannot be undone.',
      confirmLabel: 'Delete task',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteTask(task.id);
      toast('Task deleted.', 'success');
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Monthly board"
        title={monthTitle}
        subtitle={
          isCurrentMonth
            ? 'The current month: milestones mapped to your annual goals, and everything due on the calendar.'
            : 'A month in focus: milestones mapped to your annual goals, and everything due on the calendar.'
        }
        actions={
          <>
            <div className="flex items-center gap-1 rounded-2xl border border-gold-300/20 bg-ink-950/45 p-1.5">
              <button
                type="button"
                className="btn btn-quiet btn-icon-sm"
                aria-label="Previous month"
                onClick={() => stepMonth(-1)}
                disabled={prevDisabled}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <label className="sr-only" htmlFor="monthly-month-select">
                Month
              </label>
              <Select
                id="monthly-month-select"
                className="month-nav w-[7.9rem]"
                value={month}
                onChange={(e) => monthsView(year, Number(e.target.value))}
              >
                {MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {monthName(m, 'long')}
                  </option>
                ))}
              </Select>
              <label className="sr-only" htmlFor="monthly-year-select">
                Year
              </label>
              <Select
                id="monthly-year-select"
                className="month-nav w-[5.4rem]"
                value={year}
                onChange={(e) => monthsView(Number(e.target.value), month)}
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
                aria-label="Next month"
                onClick={() => stepMonth(1)}
                disabled={nextDisabled}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
            <button type="button" className="btn btn-gold" onClick={openNewMilestone}>
              <Plus size={16} aria-hidden="true" />
              New milestone
            </button>
          </>
        }
      />

      <div className="flex flex-col gap-5 xl:gap-6">
        {/* ---------------------------------------------------- month at a glance */}
        <section className="card card-edge p-5 sm:p-6" aria-label={`${monthTitle} at a glance`}>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
            {monthProgress ? (
              <ProgressRing
                key={monthTitle}
                value={monthProgress.percent}
                size={92}
                label={`${monthTitle} progress`}
              />
            ) : (
              <div
                className="h-[92px] w-[92px] shrink-0 animate-pulse rounded-full border border-gold-300/15 bg-ink-950/40"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="eyebrow">Month at a glance</p>
              <h2 className="mt-1.5 font-display text-xl font-semibold leading-snug text-gold-300">{monthTitle}</h2>
              <p className="mt-1 text-sm leading-relaxed text-cream-200">
                {monthProgress ? (
                  monthProgress.total === 0 ? (
                    'No tasks are due this month yet. Give a task a due date in this month and the ring will start to fill.'
                  ) : (
                    <>
                      <span className="font-semibold text-cream-100">
                        {monthProgress.done} of {monthProgress.total}
                      </span>{' '}
                      tasks due this month are done, and{' '}
                      <span className="font-semibold text-cream-100">{monthCompleted}</span>{' '}
                      {monthCompleted === 1 ? 'task has' : 'tasks have'} been completed since the 1st.
                    </>
                  )
                ) : (
                  'Reading this month’s numbers…'
                )}
              </p>
            </div>
            <dl className="grid shrink-0 grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3 py-2.5">
                <dt className="text-[0.62rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">Milestones</dt>
                <dd className="mt-1.5 font-display text-xl font-bold leading-none text-gold-300">
                  {milestones.length}
                </dd>
              </div>
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3 py-2.5">
                <dt className="text-[0.62rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">Due done</dt>
                <dd className="mt-1.5 font-display text-xl font-bold leading-none text-gold-300">
                  {monthProgress ? `${monthProgress.done}/${monthProgress.total}` : '—'}
                </dd>
              </div>
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3 py-2.5">
                <dt className="text-[0.62rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">Completed</dt>
                <dd className="mt-1.5 font-display text-xl font-bold leading-none text-gold-300">
                  {statsReady ? monthCompleted : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        {/* --------------------------------------------------------- milestones */}
        <section aria-labelledby="milestones-title">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              <h2 id="milestones-title" className="font-display text-xl font-semibold text-gold-300">
                Milestones for {monthName(month, 'long')}
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                Each milestone belongs to an annual goal. Tasks you add from here are linked to it and land due on{' '}
                {selectedDay ? formatShortDate(selectedDay) : fallbackDue === today ? 'today' : `the last day of ${monthName(month, 'long')}`} unless you change the date.
              </p>
            </div>
            {milestones.length > 0 ? (
              <span className="pill pill-ink">
                {milestones.length} {milestones.length === 1 ? 'milestone' : 'milestones'}
              </span>
            ) : null}
          </div>

          {milestones.length === 0 ? (
            <EmptyState
              icon={CalendarRange}
              title={`No milestones for ${monthName(month, 'long')} yet`}
              message={
                annualGoals.length === 0
                  ? 'Monthly milestones hang off an annual goal. Create an annual goal first, then map a milestone to this month.'
                  : 'Break one of your annual goals into a step for this month — or head to the annual board and let the AI goal helper draft the whole year for you.'
              }
            >
              {annualGoals.length === 0 ? (
                <Link to="/annual" className="btn btn-gold btn-sm">
                  <Trophy size={14} aria-hidden="true" />
                  Go to the annual board
                </Link>
              ) : (
                <button type="button" className="btn btn-gold btn-sm" onClick={openNewMilestone}>
                  <Plus size={14} aria-hidden="true" />
                  New monthly milestone
                </button>
              )}
            </EmptyState>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {milestones.map((goal) => (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  variant="monthly"
                  onEdit={openEditMilestone}
                  onDelete={(g) => void handleDeleteMilestone(g)}
                  onAddTask={openAddTaskForGoal}
                />
              ))}
            </div>
          )}
        </section>

        {/* ----------------------------------------------------- calendar + day view */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start xl:gap-6 2xl:grid-cols-[minmax(0,1fr)_22rem]">
          <section className="card card-edge min-w-0 p-4 sm:p-5 lg:p-6" aria-labelledby="calendar-title">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="calendar-title" className="font-display text-lg font-semibold text-gold-300">
                  {monthTitle}
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                  Pick any day to see what is due. Clicking a faded day jumps to that month.
                </p>
              </div>
              {!isCurrentMonth || selectedDay !== today ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={jumpToToday}>
                  <CalendarClock size={14} aria-hidden="true" />
                  Today
                </button>
              ) : null}
            </div>

            <div className="mb-1.5 grid grid-cols-7 gap-1 sm:gap-1.5" aria-hidden="true">
              {weekdayLabelsMondayFirst().map((label, i) => (
                <div
                  key={label}
                  className={`px-1 text-center text-[0.62rem] font-bold uppercase tracking-[0.1em] sm:text-left sm:text-[0.66rem] ${
                    i >= 5 ? 'text-gold-200/55' : 'text-gold-200/85'
                  }`}
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {weeks.flat().map((cell) => {
                const cellTasks = tasksByDate.get(cell.date) ?? [];
                const openCount = cellTasks.filter((t) => !t.completed).length;
                const isTodayCell = cell.date === today;
                const isSelected = cell.date === selectedDay;
                const label = `${formatLongDate(cell.date)}, ${
                  cellTasks.length === 0
                    ? 'nothing due'
                    : `${cellTasks.length} ${cellTasks.length === 1 ? 'task' : 'tasks'} due, ${openCount} open`
                }`;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    className="cal-cell"
                    data-outside={cell.inMonth ? undefined : 'true'}
                    data-today={isTodayCell ? 'true' : undefined}
                    data-selected={isSelected ? 'true' : undefined}
                    aria-pressed={isSelected}
                    aria-label={label}
                    onClick={() => selectDay(cell)}
                  >
                    <span className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[0.72rem] font-semibold tabular-nums ${
                          isTodayCell ? 'text-gold-300' : 'text-cream-200'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {openCount > 0 ? (
                        <span className="hidden text-[0.6rem] tabular-nums text-cream-300 sm:inline">
                          {openCount} open
                        </span>
                      ) : null}
                    </span>

                    {cellTasks.length > 0 ? (
                      <>
                        <span className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden="true">
                          {cellTasks.slice(0, 4).map((t) => (
                            <span
                              key={t.id}
                              className="cal-dot"
                              data-priority={t.priority}
                              data-done={t.completed ? 'true' : undefined}
                            />
                          ))}
                        </span>
                        <span className="hidden min-w-0 flex-col gap-0.5 sm:flex" aria-hidden="true">
                          {cellTasks.slice(0, 2).map((t) => (
                            <span
                              key={t.id}
                              className="cal-chip"
                              data-priority={t.priority}
                              data-done={t.completed ? 'true' : undefined}
                            >
                              <span>{t.title}</span>
                            </span>
                          ))}
                          {cellTasks.length > 2 ? (
                            <span className="pl-1 text-[0.6rem] leading-tight text-cream-300">
                              +{cellTasks.length - 2} more
                            </span>
                          ) : null}
                        </span>
                      </>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.7rem] text-cream-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="cal-dot" data-priority="high" aria-hidden="true" />
                High priority
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="cal-dot" data-priority="medium" aria-hidden="true" />
                Medium
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="cal-dot" data-priority="low" aria-hidden="true" />
                Low
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="cal-dot" data-done="true" aria-hidden="true" />
                Done
              </span>
              <span className="hidden sm:inline">Chips show task titles; the count is how many are still open.</span>
            </div>
          </section>

          <aside className="card card-edge flex min-w-0 flex-col p-4 sm:p-5 xl:sticky xl:top-6" aria-label="Day view">
            {selectedDay ? (
              <>
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="eyebrow">Day view</p>
                    <h2 className="mt-2 font-display text-lg font-semibold leading-snug text-gold-300">
                      {formatLongDate(selectedDay)}
                    </h2>
                    <p className="mt-1 text-xs text-cream-300">
                      {dayTasks.length === 0
                        ? 'Nothing due this day.'
                        : openDayCount === 0
                          ? `All ${dayTasks.length} ${dayTasks.length === 1 ? 'task' : 'tasks'} done.`
                          : `${openDayCount} open · ${doneDayCount} done`}
                    </p>
                  </div>
                  {selectedDay === today ? <span className="pill pill-gold shrink-0">Today</span> : null}
                </div>

                {dayTasks.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-gold-300/25 bg-ink-950/30 px-4 py-6 text-center">
                    <div className="icon-tile h-10 w-10 rounded-xl">
                      <ListChecks size={18} aria-hidden="true" />
                    </div>
                    <p className="font-display text-base font-semibold text-gold-300">A clear page</p>
                    <p className="text-xs leading-relaxed text-cream-200">
                      Nothing is due on {formatShortDate(selectedDay)}. Add a task to put something on the calendar.
                    </p>
                  </div>
                ) : (
                  <ul className="-mx-2 flex flex-col gap-0.5">
                    {dayTasks.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        today={today}
                        goal={task.goalId !== null ? goalById.get(task.goalId) ?? null : null}
                        onToggle={(t) => void toggleTask(t)}
                        busy={busyIds.has(task.id)}
                        onEdit={openEditTask}
                        onDelete={(t) => void handleDeleteTask(t)}
                      />
                    ))}
                  </ul>
                )}

                <div className="mt-4 border-t border-gold-300/12 pt-4">
                  <button
                    type="button"
                    className="btn btn-gold w-full"
                    onClick={() => openAddTaskForDay(selectedDay)}
                  >
                    <Plus size={16} aria-hidden="true" />
                    Add task for this day
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-4">
                <p className="eyebrow">Day view</p>
                <EmptyState
                  icon={CalendarDays}
                  title="Pick a day"
                  message={`Choose any day in ${monthName(month, 'long')} to see what is due, tick things off, or add a task to that date.`}
                >
                  <button type="button" className="btn btn-gold btn-sm" onClick={jumpToToday}>
                    <CalendarClock size={14} aria-hidden="true" />
                    Jump to today
                  </button>
                </EmptyState>
              </div>
            )}
          </aside>
        </div>
      </div>

      <GoalFormModal
        open={goalModal.open}
        onClose={closeGoalModal}
        goal={goalModal.goal}
        defaults={goalModal.defaults}
      />
      <TaskFormModal
        open={taskModal.open}
        onClose={closeTaskModal}
        task={taskModal.task}
        defaults={taskModal.defaults}
      />
    </>
  );
}
