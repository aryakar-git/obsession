import { useId } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useReducedMotion } from 'framer-motion';
import { formatMediumDate } from '../../lib/dates';
import type { Stats } from '../../types';

interface DailyLineChartProps {
  data: Stats['dailyCompletion'];
  monthLabel: string;
}

interface DailyDatum {
  date: string;
  day: number;
  completed: number;
}

function DailyTooltip({ active, label, items }: { active: boolean; label: string | number | undefined; items: DailyDatum[] }) {
  if (!active) return null;
  const item = items.find((d) => d.day === Number(label));
  if (!item) return null;
  return (
    <div className="rounded-xl border border-gold-300/35 bg-ink-900/95 px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-gold-200">{formatMediumDate(item.date)}</p>
      <p className="mt-0.5 text-cream-100">
        {item.completed === 1 ? '1 task completed' : `${item.completed} tasks completed`}
      </p>
    </div>
  );
}

/** Line/area chart of tasks completed on each day of the selected month. */
export function DailyLineChart({ data, monthLabel }: DailyLineChartProps) {
  const reduce = useReducedMotion();
  const gid = `daily-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <div className="h-[264px] w-full" role="img" aria-label={`Tasks completed per day in ${monthLabel}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -14, bottom: 0 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-blood-500)" stopOpacity={0.6} />
              <stop offset="55%" stopColor="var(--color-blood-700)" stopOpacity={0.24} />
              <stop offset="100%" stopColor="var(--color-blood-700)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--color-ink-500)" strokeDasharray="3 6" />
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={16}
            tickMargin={8}
            tick={{ fill: 'var(--color-cream-300)', fontSize: 11 }}
          />
          <YAxis
            allowDecimals={false}
            width={38}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--color-cream-300)', fontSize: 11 }}
          />
          <Tooltip
            cursor={{ stroke: 'var(--color-gold-500)', strokeDasharray: '4 4', strokeWidth: 1 }}
            content={(props) => (
              <DailyTooltip
                active={Boolean(props.active)}
                label={props.label as string | number | undefined}
                items={data}
              />
            )}
          />
          <Area
            type="monotone"
            dataKey="completed"
            stroke="var(--color-gold-300)"
            strokeWidth={2.4}
            fill={`url(#${gid})`}
            dot={false}
            activeDot={{ r: 4.5, fill: 'var(--color-gold-300)', stroke: 'var(--color-ink-900)', strokeWidth: 2 }}
            isAnimationActive={!reduce}
            animationDuration={900}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
