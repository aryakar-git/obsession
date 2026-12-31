import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { AlertTriangle, Check, Plus } from 'lucide-react';
import type { TimeBlock } from '../../types';
import { BLOCK_CATEGORIES, BLOCK_CATEGORY_MAP } from '../../lib/constants';
import { todayStr } from '../../lib/dates';
import {
  HOUR_HEIGHT,
  clamp,
  findOverlaps,
  formatClock,
  formatClockRange,
  minutesOfDay,
  moveBlock,
  resizeBlock,
  snapMinutes,
} from '../../lib/board';

interface TimeChartProps {
  date: string;
  blocks: TimeBlock[];
  onAdd: () => void;
  onEdit: (block: TimeBlock) => void;
  onCommit: (block: TimeBlock, next: { startMin: number; endMin: number }) => void;
  onToggleDone: (block: TimeBlock) => void;
}

type DragPreview = { id: number; startMin: number; endMin: number };

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Vertical 24-hour timeline. Planned blocks live in the wide left lane and
 * actual times in the slim right lane. Blocks can be dragged to move, dragged
 * by the bottom edge to resize (15-minute snap) and clicked/keyboard-activated
 * to edit. Nothing here animates width/height/top/left — drag previews are
 * positioned directly, and only transform-based cues animate.
 */
export function TimeChart({ date, blocks, onAdd, onEdit, onCommit, onToggleDone }: TimeChartProps) {
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const [nowMin, setNowMin] = useState(() => minutesOfDay(new Date()));
  const [headPad, setHeadPad] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const detachRef = useRef<(() => void) | null>(null);

  useEffect(() => () => detachRef.current?.(), []);

  // The header sits above the scrolling chart, so measure how far the chart's
  // content edge is inset (border + scrollbar / gutter) and pad the header by
  // the same amount, keeping the Planned / Actual labels over their lanes.
  useEffect(() => {
    const scroll = scrollRef.current;
    const inner = innerRef.current;
    const head = headRef.current;
    if (!scroll || !inner || !head) return undefined;
    const measure = () => {
      const offset = head.getBoundingClientRect().right - inner.getBoundingClientRect().right;
      setHeadPad(Math.max(0, Math.round(offset * 100) / 100));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMin(minutesOfDay(new Date())), 30000);
    return () => window.clearInterval(id);
  }, []);

  const today = todayStr();
  const isToday = date === today;

  // Bring the current time (today) or the first block into view when the date changes.
  const hasBlocks = blocks.length > 0;
  const firstStart = hasBlocks ? Math.min(...blocks.map((b) => b.startMin)) : 8 * 60;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const now = minutesOfDay(new Date());
    const focusMinute = date === todayStr() ? (hasBlocks && firstStart < now ? firstStart : now) : firstStart;
    const maxScroll = Math.max(0, 24 * HOUR_HEIGHT - el.clientHeight);
    el.scrollTop = clamp((focusMinute / 60) * HOUR_HEIGHT - 96, 0, maxScroll);
    // Only re-run when the day changes or blocks first arrive for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, hasBlocks]);

  const beginDrag = (event: ReactPointerEvent<HTMLElement>, block: TimeBlock, mode: 'move' | 'resize') => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    event.stopPropagation();
    detachRef.current?.();

    const startY = event.clientY;
    const origin = { startMin: block.startMin, endMin: block.endMin };
    let next = origin;
    let moved = false;
    let finished = false;

    const onMove = (ev: PointerEvent) => {
      const delta = snapMinutes(((ev.clientY - startY) / HOUR_HEIGHT) * 60);
      const candidate =
        mode === 'move' ? moveBlock(origin.startMin, origin.endMin, delta) : resizeBlock(origin.startMin, origin.endMin, delta);
      if (candidate.startMin === origin.startMin && candidate.endMin === origin.endMin) {
        if (moved) {
          moved = false;
          next = origin;
          setPreview(null);
        }
        return;
      }
      moved = true;
      next = candidate;
      setPreview({ id: block.id, ...candidate });
    };

    const detach = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      detachRef.current = null;
    };

    const onUp = () => {
      if (finished) return;
      finished = true;
      detach();
      setPreview(null);
      if (moved) onCommit(block, next);
      else onEdit(block);
    };
    const onCancel = () => {
      if (finished) return;
      finished = true;
      detach();
      setPreview(null);
    };
    const onKey = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape') onCancel();
    };

    detachRef.current = detach;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
  };

  const handleBlockKey = (event: KeyboardEvent<HTMLDivElement>, block: TimeBlock) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onEdit(block);
    }
  };

  const effective = useMemo(
    () =>
      blocks.map((b) =>
        preview && preview.id === b.id ? { ...b, startMin: preview.startMin, endMin: preview.endMin } : b,
      ),
    [blocks, preview],
  );

  const overlaps = useMemo(() => findOverlaps(effective), [effective]);
  const overlapIds = useMemo(() => {
    const ids = new Set<number>();
    for (const pair of overlaps) {
      ids.add(pair.a.id);
      ids.add(pair.b.id);
    }
    return ids;
  }, [overlaps]);

  const actuals = effective.filter((b) => b.actualStartMin !== null && b.actualEndMin !== null);
  const doneCount = blocks.filter((b) => b.completed).length;
  const nowTop = (nowMin / 60) * HOUR_HEIGHT;

  return (
    <section
      className="card card-edge time-card p-4 sm:p-6"
      aria-labelledby="time-chart-title"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="eyebrow">Schedule</p>
          <h2 id="time-chart-title" className="mt-2 font-display text-xl font-bold text-gold-300 sm:text-2xl">
            24-hour time chart
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-cream-200">
            Planned blocks sit in the left lane and actual times in the right. Drag a block to move it, drag its bottom
            edge to resize (in {15}-minute steps), or click it to edit.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="pill pill-ink" aria-label={`${doneCount} of ${blocks.length} blocks done`}>
            {doneCount} of {blocks.length} done
          </span>
          <button type="button" className="btn btn-gold btn-sm" onClick={onAdd}>
            <Plus size={15} aria-hidden="true" />
            Add block
          </button>
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Block categories">
        {BLOCK_CATEGORIES.map((category) => (
          <li key={category.id} className="flex items-center gap-1.5 text-xs text-cream-200">
            <span className="board-swatch" style={{ backgroundColor: category.color }} aria-hidden="true" />
            {category.label}
          </li>
        ))}
      </ul>

      {overlaps.length > 0 ? (
        <div className="board-alert mt-4" role="alert">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ember-300">Overlapping blocks</p>
            <ul className="mt-1 space-y-0.5 text-xs leading-relaxed text-cream-100">
              {overlaps.map(({ a, b }) => (
                <li key={`${a.id}-${b.id}`}>
                  “{a.title}” ({formatClockRange(a.startMin, a.endMin)}) overlaps “{b.title}” (
                  {formatClockRange(b.startMin, b.endMin)})
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div
        className="time-head"
        aria-hidden="true"
        ref={headRef}
        style={{ '--head-pad': `${headPad}px` } as CSSProperties}
      >
        <span />
        <span>Planned</span>
        <span>Actual</span>
      </div>

      <div className="time-scroll" ref={scrollRef}>
        <div className="time-chart-inner" ref={innerRef}>
          <div className="time-gutter" aria-hidden="true">
            {HOURS.map((h) => (
              <span key={h} className="time-hour-label" style={{ top: h * HOUR_HEIGHT }}>
                {pad2(h)}:00
              </span>
            ))}
          </div>

          <div className="time-body" style={{ height: 24 * HOUR_HEIGHT }}>
            <div className="time-lines" aria-hidden="true">
              {HOURS.map((h) => (
                <span key={h} className="time-hour-line" style={{ top: h * HOUR_HEIGHT }} />
              ))}
            </div>

            <div className="time-lane time-lane-planned" aria-label="Planned blocks">
              {effective.length === 0 ? (
                <p className="time-empty">
                  No blocks planned yet. Choose <strong>Add block</strong> to map out this day.
                </p>
              ) : null}
              {effective.map((block) => {
                const category = BLOCK_CATEGORY_MAP[block.category];
                const top = (block.startMin / 60) * HOUR_HEIGHT;
                const height = Math.max(6, ((block.endMin - block.startMin) / 60) * HOUR_HEIGHT);
                const showText = height >= 26;
                const showCheck = height >= 40;
                const dragging = preview?.id === block.id;
                const style = { top, height, '--cat': category.color } as CSSProperties;
                return (
                  <div
                    key={block.id}
                    role="button"
                    tabIndex={0}
                    className="time-block"
                    data-category={block.category}
                    data-completed={block.completed}
                    data-overlap={overlapIds.has(block.id)}
                    data-dragging={dragging}
                    style={style}
                    aria-label={`${block.title}, ${formatClockRange(block.startMin, block.endMin)}, ${category.label}, ${
                      block.completed ? 'done' : 'not done'
                    }. Press Enter to edit.`}
                    onPointerDown={(event) => beginDrag(event, block, 'move')}
                    onKeyDown={(event) => handleBlockKey(event, block)}
                  >
                    {showText ? (
                      <span className="time-block-text">
                        <span className="time-block-title">{block.title}</span>
                        {height >= 38 ? (
                          <span className="time-block-time">{formatClockRange(block.startMin, block.endMin)}</span>
                        ) : null}
                      </span>
                    ) : null}
                    {showCheck ? (
                      <button
                        type="button"
                        className="time-block-check"
                        aria-pressed={block.completed}
                        aria-label={block.completed ? `Mark ${block.title} as not done` : `Mark ${block.title} as done`}
                        onPointerDown={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          onToggleDone(block);
                        }}
                      >
                        {block.completed ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : null}
                      </button>
                    ) : null}
                    <span
                      className="time-block-resize"
                      aria-hidden="true"
                      onPointerDown={(event) => beginDrag(event, block, 'resize')}
                    />
                  </div>
                );
              })}
            </div>

            <div className="time-lane time-lane-actual" aria-label="Actual times">
              {actuals.map((block) => {
                const category = BLOCK_CATEGORY_MAP[block.category];
                const aStart = block.actualStartMin as number;
                const aEnd = block.actualEndMin as number;
                const top = (aStart / 60) * HOUR_HEIGHT;
                const height = Math.max(6, ((aEnd - aStart) / 60) * HOUR_HEIGHT);
                const drift = aStart - block.startMin;
                const style = { top, height, '--cat': category.color } as CSSProperties;
                const driftText =
                  Math.abs(drift) >= 5 ? `, started ${Math.abs(drift)} min ${drift > 0 ? 'late' : 'early'}` : '';
                return (
                  <div
                    key={block.id}
                    className="time-actual"
                    data-category={block.category}
                    style={style}
                    aria-label={`${block.title} actual ${formatClockRange(aStart, aEnd)}${driftText}`}
                    title={`${block.title} · actual ${formatClockRange(aStart, aEnd)}${driftText}`}
                  >
                    {height >= 26 ? <span className="time-actual-title">{block.title}</span> : null}
                    {height >= 42 ? <span className="time-actual-time">{formatClockRange(aStart, aEnd)}</span> : null}
                    {Math.abs(drift) >= 5 && height >= 40 ? (
                      <span className="time-actual-drift" data-late={drift > 0}>
                        {drift > 0 ? `+${drift}m` : `${drift}m`}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {isToday ? (
              <div
                className="time-now"
                style={{ top: nowTop }}
                aria-hidden="true"
                data-testid="time-now-line"
              >
                <span className="time-now-label">Now {formatClock(nowMin)}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-cream-300">
        {isToday
          ? 'The gold line marks the current time. Actual times fill in automatically when you mark a block done; edit a block to record a different start or finish.'
          : `Showing ${date}. The current-time line appears when you open today’s board.`}
      </p>
    </section>
  );
}
