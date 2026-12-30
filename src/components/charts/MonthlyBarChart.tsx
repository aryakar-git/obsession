import { useId } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useReducedMotion } from 'framer-motion';
import { monthName } from '../../lib/dates';
import type { Stats } from '../../types';

interface MonthlyBarChartProps {
  data: Stats['monthlyCompletion'];
  /** Month (1-12) drawn with the molten-gold gradient. Defaults to the real current month. */
  highlightMonth?: number;
  year: number;
}

type MonthDatum = Stats['monthlyCompletion'][number];

function MonthTooltip({ active, label, items, year }: { active: boolean; label: string | number | undefined; items: MonthDatum[]; year: number }) {
  if (!active) return null;
  const item = items.find((m) => m.label === String(label));
  if (!item) return null;
  return (
    <div className="rounded-xl border border-gold-300/35 bg-ink-900/95 px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-gold-200">
        {monthName(item.month, 'long')} {year}
      </p>
      <p className="mt-0.5 text-cream-100">
        {item.completed === 1 ? '1 task completed' : `${item.completed} tasks completed`}
      </p>
      {item.dueTotal > 0 ? (
        <p className="mt-0.5 text-cream-300">
          {item.dueDone} of {item.dueTotal} tasks due that month done ({item.rate}%)
        </p>
      ) : (
        <p className="mt-0.5 text-cream-300">No tasks were due that month</p>
      )}
    </div>
  );
}

/** Bar chart of tasks completed in each month of the selected year. */
export function MonthlyBarChart({ data, highlightMonth, year }: MonthlyBarChartProps) {
  const reduce = useReducedMotion();
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const barId = `month-bar-${rawId}`;
  const activeId = `month-active-${rawId}`;
  const highlight = highlightMonth ?? new Date().getMonth() + 1;

  return (
    <div className="h-[264px] w-full" role="img" aria-label={`Tasks completed per month in ${year}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 6, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id={barId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-blood-500)" />
              <stop offset="100%" stopColor="var(--color-blood-800)" />
            </linearGradient>
            <linearGradient id={activeId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-gold-300)" />
              <stop offset="55%" stopColor="var(--color-gold-500)" />
              <stop offset="100%" stopColor="var(--color-blood-600)" />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--color-ink-500)" strokeDasharray="3 6" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            interval={0}
            tickMargin={8}
            tick={{ fill: 'var(--color-cream-300)', fontSize: 10.5 }}
          />
          <YAxis
            allowDecimals={false}
            width={38}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--color-cream-300)', fontSize: 11 }}
          />
          <Tooltip
            cursor={{ fill: 'var(--color-blood-800)', fillOpacity: 0.3 }}
            content={(props) => (
              <MonthTooltip
                active={Boolean(props.active)}
                label={props.label as string | number | undefined}
                items={data}
                year={year}
              />
            )}
          />
          <Bar dataKey="completed" radius={[7, 7, 2, 2]} maxBarSize={34} isAnimationActive={!reduce} animationDuration={900}>
            {data.map((entry) => (
              <Cell key={entry.month} fill={entry.month === highlight ? `url(#${activeId})` : `url(#${barId})`} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
