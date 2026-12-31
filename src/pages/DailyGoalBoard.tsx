import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  GlassWater,
  LoaderCircle,
  Monitor,
  Plus,
  RefreshCw,
  Timer,
  Undo2,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ProgressRing } from '../components/ProgressRing';
import { Modal } from '../components/Modal';
import { SetupIcon, type SetupIconKind } from '../components/board/SetupIcon';
import { TimeChart } from '../components/board/TimeChart';
import { SchedulePanel, type ScheduleSeed } from '../components/board/SchedulePanel';
import { WorkoutPanel } from '../components/board/WorkoutPanel';
import { HydrationPanel } from '../components/board/HydrationPanel';
import { ScreenTimePanel } from '../components/board/ScreenTimePanel';
import { BoardHistory } from '../components/board/BoardHistory';
import { useFeedback } from '../context/FeedbackContext';
import { formatTimer, useFocusTimer } from '../hooks/useFocusTimer';
import { api, errorMessage } from '../lib/api';
import { addDaysStr, formatLongDate, formatMediumDate, isValidDateStr, todayStr } from '../lib/dates';
import {
  formatClockRange,
  formatMinutesShort,
  minutesOfDay,
  suggestedSlot,
} from '../lib/board';
import type { BoardDay, BoardHistory as BoardHistoryData, TimeBlock } from '../types';

type ModalKind = 'schedule' | 'workout' | 'hydration' | 'screen';

function SetupCard({
  kind,
  title,
  summary,
  meta,
  progress,
  met,
  over = false,
  pillClass,
  pillText,
  ariaLabel,
  onOpen,
  footer,
}: {
  kind: SetupIconKind;
  title: string;
  summary: string;
  meta: string;
  progress?: number;
  met: boolean;
  over?: boolean;
  pillClass: string;
  pillText: string;
  ariaLabel: string;
  onOpen: () => void;
  footer?: ReactNode;
}) {
  return (
    <article className="card setup-card" data-met={met} data-over={over} data-kind={kind}>
      <motion.button
        type="button"
        className="setup-open"
        onClick={onOpen}
        aria-label={ariaLabel}
        initial="rest"
        animate="rest"
        whileHover="hover"
        whileTap="tap"
      >
        <span className="flex w-full items-start justify-between gap-2">
          <SetupIcon kind={kind} progress={progress} met={met} size={76} />
          <span className="flex flex-col items-end gap-2">
            <span className={`pill ${pillClass}`}>{pillText}</span>
            <ChevronRight size={18} className="setup-chevron" aria-hidden="true" />
          </span>
        </span>
        <span className="setup-body">
          <span className="setup-title">{title}</span>
          <span className="setup-summary">{summary}</span>
          <span className="setup-meta">{meta}</span>
        </span>
      </motion.button>
      {footer ? <div className="setup-actions">{footer}</div> : null}
    </article>
  );
}

export function DailyGoalBoard() {
  const { toast } = useFeedback();
  const [date, setDate] = useState(() => todayStr());
  const [day, setDay] = useState<BoardDay | null>(null);
  const [dayLoading, setDayLoading] = useState(true);
  const [dayError, setDayError] = useState<string | null>(null);
  const [history, setHistory] = useState<BoardHistoryData | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [modal, setModal] = useState<ModalKind | null>(null);
  const [scheduleSeed, setScheduleSeed] = useState<ScheduleSeed | null>(null);
  const [hydrating, setHydrating] = useState<'add' | 'undo' | null>(null);

  const refresh = useCallback(() => setRefreshTick((tick) => tick + 1), []);

  // Load the board and history for the selected date (again after any mutation).
  useEffect(() => {
    const controller = new AbortController();
    setDayLoading(true);
    setHistoryLoading(true);

    api
      .getBoardDay(date, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setDay(data);
        setDayError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
        setDayError(errorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setDayLoading(false);
      });

    api
      .getBoardHistory(date, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setHistory(data);
      })
      .catch(() => {
        // Keep whatever history we had; the day error banner covers connection problems.
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });

    return () => controller.abort();
  }, [date, refreshTick]);

  const handleFocusComplete = useCallback(
    async (minutes: number, sessionDate: string) => {
      try {
        await api.logScreen({ date: sessionDate, category: 'study', minutes, source: 'focus' });
        toast(
          `Focus session complete — ${minutes} min logged as Study screen time${
            sessionDate === todayStr() ? '' : ` on ${formatMediumDate(sessionDate)}`
          }.`,
          'success',
        );
        refresh();
      } catch (err) {
        toast(`Focus session finished, but logging it failed: ${errorMessage(err)}`, 'error');
      }
    },
    [refresh, toast],
  );

  const focusTimer = useFocusTimer(handleFocusComplete);

  const board = day && day.date === date ? day : null;
  const visibleHistory = history && history.date === date ? history : null;
  const today = todayStr();

  const goToDate = (next: string) => {
    if (!isValidDateStr(next) || next === date) return;
    setModal(null);
    setDayError(null);
    setDate(next);
  };

  const quickHydrate = async (delta: 1 | -1) => {
    if (!board || hydrating !== null) return;
    if (delta === -1 && board.hydration.glasses <= 0) return;
    setHydrating(delta === 1 ? 'add' : 'undo');
    try {
      const result = await api.addGlass(date, delta);
      if (delta === 1) {
        if (result.glasses === board.hydration.target) {
          toast(`Daily hydration goal met — ${result.glasses} of ${board.hydration.target} glasses.`, 'success');
        } else {
          toast(`Glass logged: ${result.glasses} of ${board.hydration.target} glasses today.`, 'success');
        }
      } else {
        toast(`Last glass undone: ${result.glasses} of ${board.hydration.target} glasses today.`, 'info');
      }
      refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setHydrating(null);
    }
  };

  const openSchedule = (seed: ScheduleSeed | null) => {
    setScheduleSeed(seed);
    setModal('schedule');
  };

  const openNewBlock = () => {
    if (!board) return;
    const slot = suggestedSlot(date, todayStr(), board.blocks, minutesOfDay(new Date()));
    openSchedule({ draft: slot });
  };

  const openEditBlock = (block: TimeBlock) => openSchedule({ editBlockId: block.id });

  const commitBlock = useCallback(
    async (block: TimeBlock, next: { startMin: number; endMin: number }) => {
      try {
        await api.updateBlock(block.id, next);
        toast(`“${block.title}” moved to ${formatClockRange(next.startMin, next.endMin)}.`, 'success');
        refresh();
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    },
    [refresh, toast],
  );

  const toggleBlockDone = useCallback(
    async (block: TimeBlock) => {
      try {
        const updated = await api.updateBlock(block.id, { completed: !block.completed });
        toast(updated.completed ? `“${block.title}” marked done.` : `“${block.title}” marked not done.`, 'success');
        refresh();
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    },
    [refresh, toast],
  );

  const modalMeta = useMemo(() => {
    if (modal === 'schedule') {
      return {
        title: 'Schedule',
        subtitle: `Plan and track time blocks for ${formatMediumDate(date)}.`,
        icon: <CalendarClock size={20} className="text-gold-300" aria-hidden="true" />,
      };
    }
    if (modal === 'workout') {
      return {
        title: 'Workout',
        subtitle: `Exercises, rest days and your streak for ${formatMediumDate(date)}.`,
        icon: <Dumbbell size={20} className="text-gold-300" aria-hidden="true" />,
      };
    }
    if (modal === 'hydration') {
      return {
        title: 'Hydration',
        subtitle: `Water target and today’s glasses for ${formatMediumDate(date)}.`,
        icon: <GlassWater size={20} className="text-gold-300" aria-hidden="true" />,
      };
    }
    if (modal === 'screen') {
      return {
        title: 'Screen time',
        subtitle: `Manual logs, focus timer and daily limit for ${formatMediumDate(date)}.`,
        icon: <Monitor size={20} className="text-gold-300" aria-hidden="true" />,
      };
    }
    return null;
  }, [modal, date]);

  const pillarsMet = board
    ? [board.progress.schedule.met, board.progress.workout.met, board.progress.hydration.met, board.progress.screen.met].filter(
        Boolean,
      ).length
    : 0;

  const screenSpare = board ? Math.max(0, board.screen.limitMinutes - board.screen.totalMinutes) : 0;
  const screenOver = board ? Math.max(0, board.screen.totalMinutes - board.screen.limitMinutes) : 0;

  return (
    <div className="board-root">
      <PageHeader
        eyebrow="Daily goal board"
        title={formatLongDate(date)}
        subtitle="Set up the day in four moves — schedule, workout, hydration and screen time. Everything saves per date, and the 24-hour chart and history graphs update as you go."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-2xl border border-gold-300/20 bg-ink-950/45 p-1.5">
              <button
                type="button"
                className="btn btn-quiet btn-icon-sm"
                aria-label="Previous day"
                onClick={() => goToDate(addDaysStr(date, -1))}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <label className="sr-only" htmlFor="board-date-input">
                Board date
              </label>
              <input
                id="board-date-input"
                type="date"
                className="input date-inline"
                value={date}
                onChange={(event) => {
                  const value = event.target.value;
                  if (isValidDateStr(value)) goToDate(value);
                }}
              />
              <button
                type="button"
                className="btn btn-quiet btn-icon-sm"
                aria-label="Next day"
                onClick={() => goToDate(addDaysStr(date, 1))}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => goToDate(today)}
                disabled={date === today}
              >
                Today
              </button>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-gold-300/20 bg-ink-950/45 py-2 pl-3 pr-4">
              <ProgressRing value={board?.progress.overall ?? 0} size={64} stroke={7} label="Overall day completion" />
              <div className="min-w-0">
                <p className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-gold-200">Overall day</p>
                <p className="mt-0.5 text-sm font-semibold text-cream-100">{pillarsMet} of 4 pillars met</p>
                <p className="text-xs text-cream-300">{date === today ? 'Today' : formatMediumDate(date)}</p>
              </div>
            </div>
          </>
        }
      />

      {dayError ? (
        <div className="board-alert mb-5" role="alert">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ember-300">The board could not be updated</p>
            <p className="mt-0.5 break-words text-xs leading-relaxed text-cream-100">{dayError}</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={refresh}>
            <RefreshCw size={14} aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : null}

      {!board ? (
        <div className="card card-edge flex flex-col items-center gap-3 px-6 py-14 text-center" role="status" aria-live="polite">
          <LoaderCircle size={24} className="animate-spin text-gold-300" aria-hidden="true" />
          <p className="text-sm text-cream-200">{dayLoading || !dayError ? 'Loading the board…' : 'No board data yet.'}</p>
        </div>
      ) : (
        <>
          <section aria-label="Daily setup" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SetupCard
              kind="schedule"
              title="Schedule"
              progress={board.progress.schedule.percent}
              met={board.progress.schedule.met}
              pillClass={board.progress.schedule.met ? 'pill-gold' : 'pill-ink'}
              pillText={
                board.progress.schedule.total === 0
                  ? 'Not planned'
                  : board.progress.schedule.met
                    ? 'Goal met'
                    : `${board.progress.schedule.percent}%`
              }
              summary={
                board.blocks.length === 0
                  ? 'No blocks planned yet'
                  : `${board.progress.schedule.done} of ${board.progress.schedule.total} blocks done`
              }
              meta={
                board.blocks.length === 0
                  ? 'Map out your day in the 24-hour chart'
                  : board.progress.schedule.met
                    ? 'Every block is done — schedule complete'
                    : `${board.blocks.length - board.progress.schedule.done} block${
                        board.blocks.length - board.progress.schedule.done === 1 ? '' : 's'
                      } still open`
              }
              ariaLabel={`Open schedule setup. ${
                board.blocks.length === 0
                  ? 'No blocks planned yet.'
                  : `${board.progress.schedule.done} of ${board.progress.schedule.total} blocks done.`
              }`}
              onOpen={() => openSchedule(null)}
            />

            <SetupCard
              kind="workout"
              title="Workout"
              met={board.progress.workout.met}
              pillClass={board.progress.workout.met ? 'pill-gold' : 'pill-ink'}
              pillText={board.progress.workout.met ? 'Goal met' : `${board.progress.workout.percent}%`}
              summary={
                board.workout.isRest
                  ? 'Rest day'
                  : board.workout.totalCount === 0
                    ? 'No exercises planned yet'
                    : `${board.workout.completedCount} of ${board.workout.totalCount} exercises done`
              }
              meta={`${board.workout.streak}-day streak · ${
                board.workout.isRest
                  ? 'recovery counts toward today'
                  : board.workout.totalCount === 0
                    ? 'add an exercise or take a rest day'
                    : board.workout.completedCount === board.workout.totalCount
                      ? 'workout complete'
                      : `${board.workout.totalCount - board.workout.completedCount} exercise${
                          board.workout.totalCount - board.workout.completedCount === 1 ? '' : 's'
                        } to go`
              }`}
              ariaLabel={`Open workout setup. ${
                board.workout.isRest
                  ? 'Rest day.'
                  : `${board.workout.completedCount} of ${board.workout.totalCount} exercises done.`
              } ${board.workout.streak}-day streak.`}
              onOpen={() => setModal('workout')}
            />

            <SetupCard
              kind="hydration"
              title="Hydration"
              progress={board.hydration.percent}
              met={board.hydration.met}
              pillClass={board.hydration.met ? 'pill-gold' : 'pill-ink'}
              pillText={board.hydration.met ? 'Goal met' : `${board.hydration.percent}%`}
              summary={`${board.hydration.glasses} of ${board.hydration.target} glasses`}
              meta={`${board.hydration.totalMl.toLocaleString('en-US')} of ${board.hydration.targetMl.toLocaleString(
                'en-US',
              )} ml · ${board.hydration.glassSizeMl} ml each`}
              ariaLabel={`Open hydration setup. ${board.hydration.glasses} of ${board.hydration.target} glasses, ${board.hydration.percent}% of daily target.`}
              onOpen={() => setModal('hydration')}
              footer={
                <>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm flex-1"
                    onClick={() => void quickHydrate(1)}
                    disabled={hydrating !== null}
                  >
                    <Plus size={15} aria-hidden="true" />
                    {hydrating === 'add' ? 'Adding…' : 'Add glass'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void quickHydrate(-1)}
                    disabled={hydrating !== null || board.hydration.glasses <= 0}
                    aria-label="Undo last glass"
                  >
                    <Undo2 size={15} aria-hidden="true" />
                    Undo
                  </button>
                </>
              }
            />

            <SetupCard
              kind="screen"
              title="Screen time"
              met={board.screen.met}
              over={board.screen.overLimit}
              pillClass={board.screen.overLimit ? 'pill-blood' : board.screen.met ? 'pill-gold' : 'pill-ink'}
              pillText={board.screen.overLimit ? 'Over limit' : board.screen.met ? 'Within limit' : 'Not logged'}
              summary={`${formatMinutesShort(board.screen.totalMinutes)} of ${formatMinutesShort(
                board.screen.limitMinutes,
              )} limit`}
              meta={
                board.screen.overLimit
                  ? `Over limit by ${formatMinutesShort(screenOver)}`
                  : board.screen.totalMinutes === 0
                    ? 'Log screen time or start a focus timer'
                    : `Within limit · ${formatMinutesShort(screenSpare)} to spare`
              }
              ariaLabel={`Open screen time setup. ${formatMinutesShort(
                board.screen.totalMinutes,
              )} logged against a ${formatMinutesShort(board.screen.limitMinutes)} limit.`}
              onOpen={() => setModal('screen')}
              footer={
                focusTimer.status !== 'idle' ? (
                  <button type="button" className="btn btn-ghost btn-sm flex-1" onClick={() => setModal('screen')}>
                    <Timer size={15} aria-hidden="true" />
                    {focusTimer.status === 'running' ? 'Focusing' : 'Paused'} · {formatTimer(focusTimer.remainingSec)}
                  </button>
                ) : undefined
              }
            />
          </section>

          <div className="mt-6">
            <TimeChart
              date={date}
              blocks={board.blocks}
              onAdd={openNewBlock}
              onEdit={openEditBlock}
              onCommit={(block, next) => void commitBlock(block, next)}
              onToggleDone={(block) => void toggleBlockDone(block)}
            />
          </div>
        </>
      )}

      <div className="mt-6">
        <BoardHistory history={visibleHistory} loading={historyLoading} />
      </div>

      <Modal
        open={modal !== null && board !== null}
        onClose={() => setModal(null)}
        title={modalMeta?.title ?? ''}
        subtitle={modalMeta?.subtitle}
        icon={modalMeta?.icon}
        size="lg"
      >
        {modal === 'schedule' && board ? (
          <SchedulePanel date={date} blocks={board.blocks} seed={scheduleSeed} onRefresh={refresh} />
        ) : null}
        {modal === 'workout' && board ? <WorkoutPanel date={date} board={board} onRefresh={refresh} /> : null}
        {modal === 'hydration' && board ? <HydrationPanel date={date} board={board} onRefresh={refresh} /> : null}
        {modal === 'screen' && board ? (
          <ScreenTimePanel date={date} board={board} timer={focusTimer} onRefresh={refresh} />
        ) : null}
      </Modal>
    </div>
  );
}
