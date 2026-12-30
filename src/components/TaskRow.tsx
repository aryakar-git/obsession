import { Check, Pencil, Repeat as RepeatIcon, Target, Trash2 } from 'lucide-react';
import { PRIORITY_MAP, REPEAT_MAP } from '../lib/constants';
import { dueInfo, formatMediumDate, formatShortDate } from '../lib/dates';
import type { GoalWithProgress, Task } from '../types';

interface TaskRowProps {
  task: Task;
  today: string;
  goal?: GoalWithProgress | null;
  onToggle: (task: Task) => void;
  onEdit?: (task: Task) => void;
  onDelete?: (task: Task) => void;
  busy?: boolean;
  /** Show the linked goal chip (default true). */
  showGoal?: boolean;
}

/** One task line with a liquid-gold tick box, priority, due date, repeat and goal chips. */
export function TaskRow({ task, today, goal, onToggle, onEdit, onDelete, busy = false, showGoal = true }: TaskRowProps) {
  const priority = PRIORITY_MAP[task.priority];
  const due = dueInfo(task.dueDate, today);
  const duePillClass =
    due.tone === 'overdue' ? 'pill-ember' : due.tone === 'today' ? 'pill-gold' : due.tone === 'soon' ? 'pill-yellow' : 'pill-ink';

  return (
    <li className="task-row" data-completed={task.completed}>
      <button
        type="button"
        role="checkbox"
        aria-checked={task.completed}
        aria-label={task.completed ? `Mark “${task.title}” as not done` : `Mark “${task.title}” as done`}
        className="task-check"
        onClick={() => onToggle(task)}
        disabled={busy}
      >
        {task.completed ? <Check size={13} strokeWidth={3.4} aria-hidden="true" /> : null}
      </button>

      <div className="min-w-0 flex-1">
        <p className="task-title">{task.title}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span className={`pill ${priority.pill}`}>{priority.label}</span>

          {task.dueDate && !task.completed ? <span className={`pill ${duePillClass}`}>{due.label}</span> : null}
          {task.dueDate && task.completed ? (
            <span className="text-xs text-cream-300">Due {formatShortDate(task.dueDate)}</span>
          ) : null}

          {task.repeat !== 'none' ? (
            <span className="inline-flex items-center gap-1 text-xs text-cream-300">
              <RepeatIcon size={12} aria-hidden="true" />
              {REPEAT_MAP[task.repeat].short}
            </span>
          ) : null}

          {showGoal && goal ? (
            <span
              className="inline-flex min-w-0 max-w-full items-center gap-1 text-xs text-gold-200/90"
              title={goal.type === 'monthly' && goal.parentTitle ? `${goal.parentTitle} → ${goal.title}` : goal.title}
            >
              <Target size={12} className="shrink-0" aria-hidden="true" />
              <span className="max-w-[13rem] truncate">{goal.title}</span>
            </span>
          ) : null}

          {task.completed && task.completedAt ? (
            <span className="text-xs text-cream-300">Done {formatMediumDate(task.completedAt.slice(0, 10))}</span>
          ) : null}
        </div>
      </div>

      {onEdit || onDelete ? (
        <div className="flex shrink-0 items-center gap-0.5">
          {onEdit ? (
            <button
              type="button"
              className="btn btn-quiet btn-icon-sm"
              onClick={() => onEdit(task)}
              aria-label={`Edit “${task.title}”`}
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
          ) : null}
          {onDelete ? (
            <button
              type="button"
              className="btn btn-quiet btn-icon-sm"
              onClick={() => onDelete(task)}
              aria-label={`Delete “${task.title}”`}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
