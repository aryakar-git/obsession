import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Inbox,
  ListChecks,
  Plus,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { TaskRow } from '../components/TaskRow';
import { TaskFormModal } from '../components/TaskFormModal';
import { EmptyState } from '../components/EmptyState';
import { Select } from '../components/Select';
import { useAppData } from '../context/AppDataContext';
import { useFeedback } from '../context/FeedbackContext';
import { useTaskToggle } from '../hooks/useTaskToggle';
import { api, errorMessage } from '../lib/api';
import { PRIORITIES, PRIORITY_MAP } from '../lib/constants';
import { monthName, todayStr } from '../lib/dates';
import type { Priority, Task } from '../types';

type StatusFilter = 'all' | 'open' | 'done' | 'overdue';

const STATUS_OPTIONS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'done', label: 'Done' },
  { id: 'overdue', label: 'Overdue' },
];

export function Tasks() {
  const { goals, tasks, refresh } = useAppData();
  const { toast, confirm } = useFeedback();
  const { toggleTask, busyIds } = useTaskToggle();
  const today = todayStr();

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [priority, setPriority] = useState<Priority | 'all'>('all');
  const [goalFilter, setGoalFilter] = useState('all');
  const [modal, setModal] = useState<{ open: boolean; task: Task | null }>({ open: false, task: null });

  const goalById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const annualGoals = useMemo(() => goals.filter((g) => g.type === 'annual'), [goals]);
  const monthlyGoals = useMemo(() => goals.filter((g) => g.type === 'monthly'), [goals]);

  const prioRank = (t: Task) => PRIORITY_MAP[t.priority].rank;
  const byPriority = (a: Task, b: Task) => prioRank(a) - prioRank(b) || a.id - b.id;
  const byDue = (a: Task, b: Task) => {
    const da = a.dueDate as string;
    const db = b.dueDate as string;
    return da < db ? -1 : da > db ? 1 : byPriority(a, b);
  };
  const isOverdue = (t: Task) => !t.completed && t.dueDate !== null && t.dueDate < today;

  // Everything except the status filter, so the status counts reflect the other filters.
  const search = query.trim().toLowerCase();
  const base = tasks.filter((t) => {
    if (search && !t.title.toLowerCase().includes(search)) return false;
    if (priority !== 'all' && t.priority !== priority) return false;
    if (goalFilter === 'none' && t.goalId !== null) return false;
    if (goalFilter !== 'all' && goalFilter !== 'none' && t.goalId !== Number(goalFilter)) return false;
    return true;
  });

  const counts: Record<StatusFilter, number> = {
    all: base.length,
    open: base.filter((t) => !t.completed).length,
    done: base.filter((t) => t.completed).length,
    overdue: base.filter(isOverdue).length,
  };

  const filtered = (() => {
    if (status === 'open') return base.filter((t) => !t.completed);
    if (status === 'done') return base.filter((t) => t.completed);
    if (status === 'overdue') return base.filter(isOverdue);
    return base;
  })();

  const overdue = filtered.filter(isOverdue).sort(byDue);
  const dueToday = filtered.filter((t) => !t.completed && t.dueDate === today).sort(byPriority);
  const upcoming = filtered
    .filter((t) => !t.completed && t.dueDate !== null && t.dueDate > today)
    .sort(byDue);
  const noDue = filtered.filter((t) => !t.completed && t.dueDate === null).sort(byPriority);
  const done = filtered
    .filter((t) => t.completed)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '') || b.id - a.id);

  const groups: { key: string; title: string; hint: string; icon: LucideIcon; tone: string; items: Task[] }[] = [];
  if (overdue.length > 0) {
    groups.push({
      key: 'overdue',
      title: 'Overdue',
      hint: 'Past their due date and still open.',
      icon: AlertTriangle,
      tone: 'text-ember-400',
      items: overdue,
    });
  }
  if (dueToday.length > 0) {
    groups.push({
      key: 'today',
      title: 'Today',
      hint: 'Due before the day is out.',
      icon: CalendarClock,
      tone: 'text-gold-300',
      items: dueToday,
    });
  }
  if (upcoming.length > 0) {
    groups.push({
      key: 'upcoming',
      title: 'Upcoming',
      hint: 'Scheduled after today, soonest first.',
      icon: CalendarDays,
      tone: 'text-gold-300',
      items: upcoming,
    });
  }
  if (noDue.length > 0) {
    groups.push({
      key: 'no-due',
      title: 'No due date',
      hint: 'Open tasks without a deadline yet.',
      icon: Inbox,
      tone: 'text-cream-200',
      items: noDue,
    });
  }
  if (done.length > 0) {
    groups.push({
      key: 'completed',
      title: 'Completed',
      hint: 'Most recently finished first.',
      icon: CheckCircle2,
      tone: 'text-gold-300',
      items: done,
    });
  }

  const hasFilters = search !== '' || status !== 'all' || priority !== 'all' || goalFilter !== 'all';
  const resetFilters = () => {
    setQuery('');
    setStatus('all');
    setPriority('all');
    setGoalFilter('all');
  };

  const openAdd = () => setModal({ open: true, task: null });
  const openEdit = (task: Task) => setModal({ open: true, task });
  const closeModal = () => setModal((prev) => ({ ...prev, open: false }));

  const handleDelete = async (task: Task) => {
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
        eyebrow="Tasks"
        title="Everything you’ve committed to"
        subtitle="Small promises, tracked in one place. Tick something off and the rings, charts and daily notes follow."
        actions={
          <button type="button" className="btn btn-gold" onClick={openAdd}>
            <Plus size={16} aria-hidden="true" />
            Add task
          </button>
        }
      />

      <div className="flex flex-col gap-5 xl:gap-6">
        {/* ------------------------------------------------------------- filters */}
        <section className="card card-edge flex flex-col gap-4 p-4 sm:p-5" aria-label="Task filters">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_11rem_minmax(0,14rem)]">
            <div className="input-icon">
              <Search size={16} aria-hidden="true" />
              <label className="sr-only" htmlFor="task-search">
                Search tasks
              </label>
              <input
                id="task-search"
                type="search"
                className="input"
                placeholder="Search task titles…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="sr-only" htmlFor="task-priority-filter">
                Filter by priority
              </label>
              <Select
                id="task-priority-filter"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority | 'all')}
                className="w-full"
              >
                <option value="all">All priorities</option>
                {PRIORITIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} priority
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="sr-only" htmlFor="task-goal-filter">
                Filter by goal
              </label>
              <Select
                id="task-goal-filter"
                value={goalFilter}
                onChange={(e) => setGoalFilter(e.target.value)}
                className="w-full"
              >
                <option value="all">All goals</option>
                <option value="none">No goal</option>
                {annualGoals.length > 0 ? (
                  <optgroup label="Annual goals">
                    {annualGoals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title} · {g.year}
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
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="seg" role="group" aria-label="Filter by status">
              {STATUS_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="seg-btn"
                  data-active={status === option.id ? 'true' : undefined}
                  aria-pressed={status === option.id}
                  onClick={() => setStatus(option.id)}
                >
                  {option.label}
                  <span className="seg-count">{counts[option.id]}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-xs text-cream-300" aria-live="polite">
                Showing {filtered.length} of {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}
              </p>
              {hasFilters ? (
                <button type="button" className="btn btn-quiet btn-sm" onClick={resetFilters}>
                  <X size={14} aria-hidden="true" />
                  Clear filters
                </button>
              ) : null}
            </div>
          </div>
        </section>

        {/* -------------------------------------------------------------- results */}
        {tasks.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="No tasks yet"
            message="Add your first task — give it a due date and a priority, and link it to a goal so your progress rings start moving."
          >
            <button type="button" className="btn btn-gold btn-sm" onClick={openAdd}>
              <Plus size={14} aria-hidden="true" />
              Add task
            </button>
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No tasks match these filters"
            message="Try a different search word, or loosen the priority, goal or status filters to see more of your list."
          >
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
              <X size={14} aria-hidden="true" />
              Clear filters
            </button>
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-5">
            {groups.map((group) => {
              const Icon = group.icon;
              return (
                <section key={group.key} className="card card-edge p-4 sm:p-5" aria-labelledby={`group-${group.key}`}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
                    <h2 id={`group-${group.key}`} className="flex items-center gap-2 font-display text-base font-semibold text-gold-300">
                      <Icon size={17} className={group.tone} aria-hidden="true" />
                      {group.title}
                      <span className="pill pill-ink tabular-nums">{group.items.length}</span>
                    </h2>
                    <p className="text-xs text-cream-300">{group.hint}</p>
                  </div>
                  <ul className="-mx-2 flex flex-col gap-0.5">
                    {group.items.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        today={today}
                        goal={task.goalId !== null ? goalById.get(task.goalId) ?? null : null}
                        onToggle={(t) => void toggleTask(t)}
                        onEdit={openEdit}
                        onDelete={(t) => void handleDelete(t)}
                        busy={busyIds.has(task.id)}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>

      <TaskFormModal open={modal.open} onClose={closeModal} task={modal.task} />
    </>
  );
}
