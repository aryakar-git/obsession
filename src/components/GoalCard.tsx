import { CalendarClock, Layers, Pencil, Plus, Sparkles, Trash2, Trophy } from 'lucide-react';
import { ProgressRing } from './ProgressRing';
import { GoalImage } from './GoalImage';
import { CATEGORY_MAP } from '../lib/constants';
import { formatMediumDate, monthName } from '../lib/dates';
import type { GoalWithProgress } from '../types';

interface GoalCardProps {
  goal: GoalWithProgress;
  variant: 'annual' | 'monthly';
  onEdit: (goal: GoalWithProgress) => void;
  onDelete: (goal: GoalWithProgress) => void;
  /** Annual only: open the AI goal helper for this goal. */
  onPlan?: (goal: GoalWithProgress) => void;
  /** Monthly only: open the task form with this milestone preselected. */
  onAddTask?: (goal: GoalWithProgress) => void;
}

/** Goal card with artwork banner, category badge, liquid progress ring and actions. */
export function GoalCard({ goal, variant, onEdit, onDelete, onPlan, onAddTask }: GoalCardProps) {
  const isAnnual = variant === 'annual';
  const category = CATEGORY_MAP[goal.category];
  const CategoryIcon = category.icon;
  const { done, total, percent } = goal.progress;
  const pct = Math.round(percent);
  const remaining = Math.max(0, total - done);
  const monthlyCount = goal.monthlyCount ?? 0;

  return (
    <article className="card card-edge card-interactive flex flex-col overflow-hidden">
      <div className="relative">
        <GoalImage
          image={goal.image}
          className={isAnnual ? 'h-32 w-full' : 'h-24 w-full'}
          iconSize={isAnnual ? 54 : 42}
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-3">
          <span className="pill pill-ink bg-ink-950/70 backdrop-blur-sm">
            <CategoryIcon size={12} aria-hidden="true" />
            {goal.category}
          </span>
          <span className="pill pill-gold bg-ink-950/60 backdrop-blur-sm">
            {isAnnual ? (
              <>
                <Trophy size={12} aria-hidden="true" />
                {goal.year}
              </>
            ) : (
              <>
                {monthName(goal.month ?? 1, 'short')} {goal.year}
              </>
            )}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <div className="min-w-0">
          <h3 className="break-words font-display text-[1.08rem] font-semibold leading-snug text-gold-300">
            {goal.title}
          </h3>
          {!isAnnual && goal.parentTitle ? (
            <p className="mt-1 break-words text-xs text-cream-300">Milestone of {goal.parentTitle}</p>
          ) : null}
          {goal.description ? (
            <p className="mt-1.5 line-clamp-3 break-words text-sm leading-relaxed text-cream-200">{goal.description}</p>
          ) : null}
        </div>

        <div className="mt-auto flex items-center gap-4">
          <ProgressRing value={percent} size={66} label={`${goal.title} progress`} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-snug text-cream-100">
              {total === 0 ? 'No tasks linked yet' : `${done} of ${total} ${total === 1 ? 'task' : 'tasks'} done`}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
              {total === 0
                ? isAnnual
                  ? 'Add tasks or plan milestones to begin.'
                  : 'Add a task to start this ring.'
                : pct >= 100
                  ? 'Complete. Well earned.'
                  : `${remaining} ${remaining === 1 ? 'task' : 'tasks'} to go.`}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gold-200/90">
              {isAnnual ? (
                <span className="inline-flex items-center gap-1">
                  <Layers size={12} aria-hidden="true" />
                  {monthlyCount} {monthlyCount === 1 ? 'milestone' : 'milestones'}
                </span>
              ) : null}
              {goal.targetDate ? (
                <span className="inline-flex items-center gap-1">
                  <CalendarClock size={12} aria-hidden="true" />
                  {formatMediumDate(goal.targetDate)}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-gold-300/12 pt-3.5">
          {isAnnual && onPlan ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPlan(goal)}>
              <Sparkles size={14} aria-hidden="true" />
              AI goal helper
            </button>
          ) : null}
          {!isAnnual && onAddTask ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAddTask(goal)}>
              <Plus size={14} aria-hidden="true" />
              Add task
            </button>
          ) : null}
          <span className="ml-auto flex items-center gap-0.5">
            <button
              type="button"
              className="btn btn-quiet btn-icon-sm"
              onClick={() => onEdit(goal)}
              aria-label={`Edit ${goal.title}`}
              title="Edit goal"
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-icon-sm"
              onClick={() => onDelete(goal)}
              aria-label={`Delete ${goal.title}`}
              title="Delete goal"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </span>
        </div>
      </div>
    </article>
  );
}
