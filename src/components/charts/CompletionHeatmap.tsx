import { useMemo, useState } from 'react';
import { Flame } from 'lucide-react';
import { formatMediumDate, monthName, toDateStr } from '../../lib/dates';
import type { Stats } from '../../types';

interface CompletionHeatmapProps {
  data: Stats['heatmap'];
  year: number;
  today: string;
}

type Cell = { date: string; count: number } | null;

const WEEKDAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

function levelFor(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count === 3) return 3;
  return 4;
}

/** Year heatmap card: one square per day, shaded by tasks completed that day. */
export function CompletionHeatmap({ data, year, today }: CompletionHeatmapProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [hoverCount, setHoverCount] = useState(0);

  const { columns, monthLabels } = useMemo(() => {
    const byDate = new Map(data.map((d) => [d.date, d.count]));
    const start = new Date(year, 0, 1);
    const end = new Date(year, 11, 31);
    const offset = (start.getDay() + 6) % 7; // Monday first
    const cols: Cell[][] = [];
    let week: Cell[] = Array.from({ length: offset }, () => null);
    for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const ds = toDateStr(d);
      week.push({ date: ds, count: byDate.get(ds) ?? 0 });
      if (week.length === 7) {
        cols.push(week);
        week = [];
      }
    }
    if (week.length > 0) {
      while (week.length < 7) week.push(null);
      cols.push(week);
    }
    // Place a month label on the week column containing the 1st of each month.
    const labels: string[] = Array.from({ length: cols.length }, () => '');
    cols.forEach((col, ci) => {
      const first = col.find((c): c is { date: string; count: number } => c !== null && c.date.endsWith('-01'));
      if (first) labels[ci] = monthName(Number(first.date.slice(5, 7)), 'short');
    });
    return { columns: cols, monthLabels: labels };
  }, [data, year]);

  const total = useMemo(() => data.reduce((sum, d) => sum + d.count, 0), [data]);
  const activeDays = useMemo(() => data.filter((d) => d.count > 0).length, [data]);

  return (
    <section className="card card-edge p-5 sm:p-6" aria-labelledby="heatmap-title">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 id="heatmap-title" className="font-display text-lg font-semibold text-gold-300">
            A year of follow-through
          </h2>
          <p className="mt-0.5 text-xs text-cream-300">
            Each square is a day in {year}, shaded by how many tasks you completed.
          </p>
        </div>
        <p className="text-sm font-medium text-gold-200" aria-live="polite">
          {hovered ? (
            <>
              {formatMediumDate(hovered)} · {hoverCount === 1 ? '1 task completed' : `${hoverCount} tasks completed`}
            </>
          ) : (
            <>
              {total} {total === 1 ? 'completion' : 'completions'} across {activeDays} {activeDays === 1 ? 'active day' : 'active days'}
            </>
          )}
        </p>
      </div>

      <div
        className="heat-scroll"
        role="img"
        aria-label={`Completion heatmap for ${year}: ${total} completions across ${activeDays} active days.`}
        onMouseLeave={() => setHovered(null)}
      >
        <div className="inline-flex flex-col gap-1">
          <div className="flex gap-[3px] pl-[30px]">
            {columns.map((_, ci) => (
              <div key={ci} className="relative h-4 w-[11px] shrink-0">
                <span className="absolute left-0 top-0 whitespace-nowrap text-[0.62rem] font-semibold text-cream-300">
                  {monthLabels[ci]}
                </span>
              </div>
            ))}
          </div>
          <div className="flex gap-[3px]">
            <div className="flex w-[27px] shrink-0 flex-col gap-[3px] pr-1">
              {WEEKDAY_LABELS.map((label, i) => (
                <div key={i} className="flex h-[11px] items-center text-[0.6rem] font-medium leading-none text-cream-300">
                  {label}
                </div>
              ))}
            </div>
            {columns.map((col, ci) => (
              <div key={ci} className="flex shrink-0 flex-col gap-[3px]">
                {col.map((cell, ri) =>
                  cell ? (
                    <div
                      key={cell.date}
                      className="heat-cell"
                      data-level={levelFor(cell.count)}
                      data-future={cell.date > today ? 'true' : undefined}
                      data-active={hovered === cell.date ? 'true' : undefined}
                      onMouseEnter={() => {
                        setHovered(cell.date);
                        setHoverCount(cell.count);
                      }}
                    />
                  ) : (
                    <div key={`empty-${ri}`} className="h-[11px] w-[11px]" />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[0.72rem] text-cream-300">
        <span>Future days are dimmed. Gold marks four or more completions in a day.</span>
        <span className="inline-flex items-center gap-1.5" aria-hidden="true">
          Less
          {[0, 1, 2, 3, 4].map((lvl) => (
            <span key={lvl} className="heat-legend-swatch" data-level={lvl} />
          ))}
          More
        </span>
      </div>
    </section>
  );
}

/** Small reusable "streak" flame used by the sidebar and momentum card. */
export function FlameBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Flame size={14} className={count > 0 ? 'text-gold-300' : 'text-cream-300'} aria-hidden="true" />
      <span className="tabular-nums">{count}</span>
    </span>
  );
}
