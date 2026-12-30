import { useCallback, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { formatMediumDate } from '../lib/dates';
import { TASK_DUE_WORDS } from '../lib/constants';
import { useAppData } from '../context/AppDataContext';
import { useFeedback } from '../context/FeedbackContext';
import type { Task } from '../types';

/** Shared tick-off logic: toggles a task, refreshes app data and announces spawned repeat tasks. */
export function useTaskToggle(): { toggleTask: (task: Task) => Promise<void>; busyIds: Set<number> } {
  const { refresh } = useAppData();
  const { toast } = useFeedback();
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set());

  const toggleTask = useCallback(
    async (task: Task) => {
      setBusyIds((prev) => new Set(prev).add(task.id));
      try {
        const result = await api.toggleTask(task.id);
        await refresh();
        if (!task.completed) {
          if (result.spawned && result.spawned.dueDate) {
            toast(
              `“${task.title}” done. Next ${TASK_DUE_WORDS[task.repeat as Exclude<Task['repeat'], 'none'>] ?? 'occurrence'} scheduled for ${formatMediumDate(result.spawned.dueDate)}.`,
              'success',
            );
          }
        } else if (result.removedSpawnedIds.length > 0) {
          toast('Reopened. The pending next occurrence was removed too.', 'info');
        }
      } catch (err) {
        toast(errorMessage(err), 'error');
      } finally {
        setBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
      }
    },
    [refresh, toast],
  );

  return { toggleTask, busyIds };
}
