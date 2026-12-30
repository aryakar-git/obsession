import { Cell, PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from 'recharts';
import { useReducedMotion } from 'framer-motion';
import { CATEGORY_COLORS } from '../../lib/constants';
import type { Stats } from '../../types';

interface CategoryRadialProps {
  data: Stats['categories'];
}

/**
 * Radial chart comparing categories by the share of their linked tasks that
 * are complete. The centre shows the overall completion across all categories.
 */
export function CategoryRadial({ data }: CategoryRadialProps) {
  const reduce = useReducedMotion();

  if (data.length === 0) {
    return (
      <div className="flex h-[220px] items-center justify-center px-4 text-center text-sm leading-relaxed text-cream-300">
        Link tasks to your goals and every category will light up here.
      </div>
    );
  }

  const totalDone = data.reduce((sum, d) => sum + d.done, 0);
  const totalAll = data.reduce((sum, d) => sum + d.total, 0);
  const overall = totalAll > 0 ? Math.round((totalDone / totalAll) * 100) : 0;
  const barSize = Math.max(5, Math.min(11, Math.floor(70 / data.length) - 2));

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-6">
      <div className="relative h-[212px] w-[212px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            data={data}
            innerRadius="38%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            barSize={barSize}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
            <RadialBar
              dataKey="percent"
              angleAxisId={0}
              background={{ fill: 'var(--color-ink-600)' }}
              cornerRadius={barSize / 2}
              isAnimationActive={!reduce}
              animationDuration={900}
            >
              {data.map((entry, index) => (
                <Cell key={entry.category} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
              ))}
            </RadialBar>
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
          <span className="font-display text-[1.55rem] font-bold leading-none text-gold-300">{overall}%</span>
          <span className="mt-1 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-cream-300">All tasks</span>
        </div>
      </div>

      <ul className="grid w-full min-w-0 flex-1 gap-2.5" aria-label="Category completion from linked tasks">
        {data.map((entry, index) => (
          <li key={entry.category} className="flex min-w-0 items-center gap-2.5 text-sm">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: CATEGORY_COLORS[index % CATEGORY_COLORS.length] }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-cream-100">{entry.category}</span>
            <span className="shrink-0 text-xs tabular-nums text-cream-300">
              {entry.done}/{entry.total}
            </span>
            <span className="w-10 shrink-0 text-right font-display text-xs font-bold tabular-nums text-gold-200">
              {entry.percent}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
