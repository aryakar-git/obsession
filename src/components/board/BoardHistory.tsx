import { useId, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useReducedMotion } from 'framer-motion';
import { BarChart3, Dumbbell, GlassWater, Monitor } from 'lucide-react';
import type { BoardDaySummary, BoardHistory as BoardHistoryData, BoardSettings, ScreenCategory } from '../../types';
import { WEEKDAYS } from '../../lib/constants';
import { formatMediumDate, formatShortDate, monthName, parseDateStr } from '../../lib/dates';
import { formatMinutesShort } from '../../lib/board';

type RangeView = 'week' | 'month';
type Metric = 'workouts' | 'water' | 'screen';

interface DayDatum {
  date: string;
  label: string;
  fullLabel: string;
  workouts: number;
  workoutTotal: number;
  restDay: boolean;
  water: number;
  screen: number;
  over: boolean;
  byCategory: Record<ScreenCategory, number>;
}

interface BoardHistoryProps {
  history: BoardHistoryData | null;
  loading: boolean;
}

function toDatum(day: BoardDaySummary, view: RangeView, index: number, settings: BoardSettings): DayDatum {
  const weekday = view === 'week' ? WEEKDAYS[index] : undefined;
  return {
    date: day.date,
    label: view === 'week' ? (weekday?.short ?? day.date.slice(8)) : String(parseDateStr(day.date).getDate()),
    fullLabel: view === 'week' ? `${weekday?.label ?? ''} ${formatMediumDate(day.date)}`.trim() : formatMediumDate(day.date),
    workouts: day.workoutsCompleted,
    workoutTotal: day.workoutTotal,
    restDay: day.restDay,
    water: day.waterGlasses,
    screen: day.screenMinutes,
    over: day.screenMinutes > settings.screenLimitMin,
    byCategory: day.screenByCategory,
  };
}

function HistoryTooltip({
  active,
  datum,
  metric,
  settings,
}: {
  active: boolean;
  datum: DayDatum | undefined;
  metric: Metric;
  settings: BoardSettings;
}) {
  if (!active || !datum) return null;
  return (
    <div className="rounded-xl border border-gold-300/35 bg-ink-900/95 px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-gold-200">{datum.fullLabel}</p>
      {metric === 'workouts' ? (
        <>
          <p className="mt-0.5 text-cream-100">
            {datum.workouts} of {datum.workoutTotal} exercises completed
          </p>
          {datum.restDay ? <p className="mt-0.5 text-gold-200">Rest day</p> : null}
          {datum.workoutTotal === 0 && !datum.restDay ? (
            <p className="mt-0.5 text-cream-300">No exercises planned</p>
          ) : null}
        </>
      ) : null}
      {metric === 'water' ? (
        <>
          <p className="mt-0.5 text-cream-100">
            {datum.water} of {settings.hydrationTarget} glasses (
            {Math.min(100, Math.round((datum.water / settings.hydrationTarget) * 100))}%)
          </p>
          <p className="mt-0.5 text-cream-300">Daily target: {settings.hydrationTarget} glasses</p>
        </>
      ) : null}
      {metric === 'screen' ? (
        <>
          <p className="mt-0.5 text-cream-100">
            {formatMinutesShort(datum.screen)} of {formatMinutesShort(settings.screenLimitMin)} limit ({datum.screen} min)
          </p>
          <p className={`mt-0.5 ${datum.over ? 'font-semibold text-ember-300' : 'text-cream-300'}`}>
            {datum.over
              ? `Over limit by ${formatMinutesShort(datum.screen - settings.screenLimitMin)}`
              : datum.screen === 0
                ? 'Nothing logged'
                : 'Within limit'}
          </p>
          {datum.screen > 0 ? (
            <p className="mt-0.5 text-cream-300">
              Study {datum.byCategory.study} · Social {datum.byCategory.social} · Entertainment{' '}
              {datum.byCategory.entertainment} min
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

const AXIS_TICK = { fill: 'var(--color-cream-300)', fontSize: 10.5 };

/** Whole-number ticks from 0 to top (inclusive) so count axes never show fractions. */
function stepTicks(step: number, top: number): number[] {
  const ticks: number[] = [];
  for (let value = 0; value <= top; value += step) ticks.push(value);
  return ticks;
}

function niceScreenStep(rawMax: number): number {
  const steps = [15, 30, 60, 120, 180, 240, 360, 480, 720, 1440];
  return steps.find((step) => rawMax / step <= 5) ?? 1440;
}

export function BoardHistory({ history, loading }: BoardHistoryProps) {
  const reduce = useReducedMotion();
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const workoutsGrad = `hist-workouts-${rawId}`;
  const waterGrad = `hist-water-${rawId}`;
  const screenGrad = `hist-screen-${rawId}`;
  const [view, setView] = useState<RangeView>('week');

  const settings = history?.settings ?? null;
  const days = useMemo<DayDatum[]>(() => {
    if (!history || !settings) return [];
    const source = view === 'week' ? history.week.days : history.month.days;
    return source.map((day, index) => toDatum(day, view, index, settings));
  }, [history, settings, view]);

  if (!history || !settings) {
    return (
      <section className="card card-edge p-4 sm:p-6" aria-labelledby="board-history-title">
        <p className="eyebrow">History</p>
        <h2 id="board-history-title" className="mt-2 font-display text-xl font-bold text-gold-300 sm:text-2xl">
          Weekly &amp; monthly graphs
        </h2>
        <p className="mt-3 text-sm text-cream-200" role="status">
          {loading ? 'Loading history…' : 'History is unavailable right now.'}
        </p>
      </section>
    );
  }

  const year = Number(history.date.slice(0, 4));
  const month = Number(history.date.slice(5, 7));
  const rangeLabel =
    view === 'week'
      ? `${formatShortDate(history.week.from)} – ${formatMediumDate(history.week.to)}`
      : `${monthName(month, 'long')} ${year}`;

  const totalWorkouts = days.reduce((sum, d) => sum + d.workouts, 0);
  const daysWithWorkouts = days.filter((d) => d.workouts > 0).length;
  const restDays = days.filter((d) => d.restDay).length;
  const totalWater = days.reduce((sum, d) => sum + d.water, 0);
  const totalScreen = days.reduce((sum, d) => sum + d.screen, 0);
  const overDays = days.filter((d) => d.over).length;
  const isEmpty = totalWorkouts === 0 && totalWater === 0 && totalScreen === 0;

  // Round domains up to whole-number tick steps so axes read cleanly
  // (e.g. 0m / 1h / 2h instead of irregular hour-and-minute fractions).
  const workoutsMax = Math.max(0, ...days.map((d) => d.workouts));
  const workoutsStep = workoutsMax <= 4 ? 1 : workoutsMax <= 10 ? 2 : workoutsMax <= 25 ? 5 : 10;
  const workoutsTop = Math.max(2, Math.ceil(Math.max(1, workoutsMax * 1.25) / workoutsStep) * workoutsStep);
  const workoutsDomain: [number, number] = [0, workoutsTop];
  const waterMax = Math.max(settings.hydrationTarget, ...days.map((d) => d.water));
  const waterStep = waterMax <= 4 ? 1 : waterMax <= 10 ? 2 : waterMax <= 20 ? 5 : 10;
  const waterTop = Math.ceil((waterMax * 1.1) / waterStep) * waterStep;
  const waterDomain: [number, number] = [0, waterTop];
  const screenMax = Math.max(settings.screenLimitMin, ...days.map((d) => d.screen));
  const screenStep = niceScreenStep(screenMax * 1.15);
  const screenTop = Math.ceil((screenMax * 1.15) / screenStep) * screenStep;
  const screenDomain: [number, number] = [0, screenTop];

  const barRadius: [number, number, number, number] = view === 'week' ? [7, 7, 2, 2] : [3, 3, 1, 1];
  const maxBar = view === 'week' ? 34 : 12;
  const rangeName = view === 'week' ? 'week' : 'month';
  const tickInterval = view === 'week' ? 0 : 'preserveStartEnd';

  return (
    <section className="card card-edge p-4 sm:p-6" aria-labelledby="board-history-title">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="eyebrow">History</p>
          <h2 id="board-history-title" className="mt-2 font-display text-xl font-bold text-gold-300 sm:text-2xl">
            Weekly &amp; monthly graphs
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-cream-200">
            Real totals per day for workouts, hydration and screen time, straight from your board. The range follows the
            date selected above.
          </p>
        </div>
        <div className="seg shrink-0" role="group" aria-label="History range">
          <button
            type="button"
            className="seg-btn"
            data-active={view === 'week'}
            aria-pressed={view === 'week'}
            onClick={() => setView('week')}
          >
            Week
          </button>
          <button
            type="button"
            className="seg-btn"
            data-active={view === 'month'}
            aria-pressed={view === 'month'}
            onClick={() => setView('month')}
          >
            Month
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-cream-200">
        <span className="font-semibold text-gold-200">{rangeLabel}</span>
        <span className="text-cream-300" aria-hidden="true">
          ·
        </span>
        <span>{view === 'week' ? '7 days, Monday to Sunday' : `${days.length} days`}</span>
      </div>

      {loading && days.length === 0 ? (
        <p className="mt-4 text-sm text-cream-200" role="status">
          Loading history…
        </p>
      ) : isEmpty ? (
        <div className="board-empty mt-4" role="status">
          <BarChart3 size={22} className="shrink-0 text-gold-300" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-cream-200">
            No workouts, water or screen time recorded in this {rangeName} yet. Log any of them on a day and these graphs
            fill in.
          </p>
        </div>
      ) : (
        <>
          <ul className="mt-4 flex flex-wrap gap-2" aria-label={`Totals for this ${rangeName}`}>
            <li className="pill pill-ink">Workouts: {totalWorkouts} done</li>
            <li className="pill pill-ink">Rest days: {restDays}</li>
            <li className="pill pill-ink">Water: {totalWater} glasses</li>
            <li className="pill pill-ink">Screen: {formatMinutesShort(totalScreen)}</li>
            {overDays > 0 ? (
              <li className="pill pill-blood">
                {overDays} over-limit {overDays === 1 ? 'day' : 'days'}
              </li>
            ) : null}
          </ul>

          <div className="mt-4 grid gap-5 md:grid-cols-3">
            {/* Workouts */}
            <figure className="history-chart">
              <figcaption>
                <span className="flex items-center gap-2 text-sm font-semibold text-cream-100">
                  <Dumbbell size={15} className="text-blood-400" aria-hidden="true" />
                  Workouts
                </span>
                <span className="mt-0.5 block text-xs text-cream-300">
                  {totalWorkouts} exercise{totalWorkouts === 1 ? '' : 's'} completed on {daysWithWorkouts}{' '}
                  {daysWithWorkouts === 1 ? 'day' : 'days'}
                </span>
              </figcaption>
              <div
                className="mt-2 h-[190px] w-full"
                role="img"
                aria-label={`Workouts in this ${rangeName}: ${totalWorkouts} exercises completed on ${daysWithWorkouts} days, ${restDays} rest days.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={days} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}>
                    <defs>
                      <linearGradient id={workoutsGrad} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--color-blood-400)" />
                        <stop offset="100%" stopColor="var(--color-blood-700)" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--color-ink-500)" strokeDasharray="3 6" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      interval={tickInterval}
                      minTickGap={view === 'week' ? 4 : 10}
                      tickMargin={8}
                      tick={AXIS_TICK}
                    />
                    <YAxis
                      allowDecimals={false}
                      width={40}
                      tickLine={false}
                      axisLine={false}
                      domain={workoutsDomain}
                      ticks={stepTicks(workoutsStep, workoutsTop)}
                      tick={AXIS_TICK}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--color-blood-800)', fillOpacity: 0.3 }}
                      content={(props) => (
                        <HistoryTooltip
                          active={Boolean(props.active)}
                          datum={
                            props.payload && props.payload.length > 0
                              ? (props.payload[0].payload as DayDatum)
                              : undefined
                          }
                          metric="workouts"
                          settings={settings}
                        />
                      )}
                    />
                    <Bar
                      dataKey="workouts"
                      fill={`url(#${workoutsGrad})`}
                      radius={barRadius}
                      maxBarSize={maxBar}
                      isAnimationActive={!reduce}
                      animationDuration={650}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1.5 text-[0.7rem] leading-relaxed text-cream-300">
                Exercises ticked off each day. Rest days keep streaks alive without adding a bar.
              </p>
            </figure>

            {/* Water */}
            <figure className="history-chart">
              <figcaption>
                <span className="flex items-center gap-2 text-sm font-semibold text-cream-100">
                  <GlassWater size={15} className="text-gold-300" aria-hidden="true" />
                  Hydration
                </span>
                <span className="mt-0.5 block text-xs text-cream-300">
                  {totalWater} glasses · target {settings.hydrationTarget}/day
                </span>
              </figcaption>
              <div
                className="mt-2 h-[190px] w-full"
                role="img"
                aria-label={`Hydration in this ${rangeName}: ${totalWater} glasses logged in total against a daily target of ${settings.hydrationTarget} glasses.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={days} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}>
                    <defs>
                      <linearGradient id={waterGrad} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--color-gold-200)" />
                        <stop offset="45%" stopColor="var(--color-gold-300)" />
                        <stop offset="100%" stopColor="var(--color-blood-500)" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--color-ink-500)" strokeDasharray="3 6" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      interval={tickInterval}
                      minTickGap={view === 'week' ? 4 : 10}
                      tickMargin={8}
                      tick={AXIS_TICK}
                    />
                    <YAxis
                      allowDecimals={false}
                      width={40}
                      tickLine={false}
                      axisLine={false}
                      domain={waterDomain}
                      ticks={stepTicks(waterStep, waterTop)}
                      tick={AXIS_TICK}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--color-blood-800)', fillOpacity: 0.3 }}
                      content={(props) => (
                        <HistoryTooltip
                          active={Boolean(props.active)}
                          datum={
                            props.payload && props.payload.length > 0
                              ? (props.payload[0].payload as DayDatum)
                              : undefined
                          }
                          metric="water"
                          settings={settings}
                        />
                      )}
                    />
                    <ReferenceLine
                      y={settings.hydrationTarget}
                      stroke="var(--color-gold-200)"
                      strokeDasharray="4 4"
                      strokeWidth={1.3}
                      ifOverflow="extendDomain"
                    />
                    <Bar
                      dataKey="water"
                      fill={`url(#${waterGrad})`}
                      radius={barRadius}
                      maxBarSize={maxBar}
                      isAnimationActive={!reduce}
                      animationDuration={650}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1.5 text-[0.7rem] leading-relaxed text-cream-300">
                Glasses per day. The dashed gold line marks your daily target of {settings.hydrationTarget} glasses.
              </p>
            </figure>

            {/* Screen time */}
            <figure className="history-chart">
              <figcaption>
                <span className="flex items-center gap-2 text-sm font-semibold text-cream-100">
                  <Monitor size={15} className="text-ember-400" aria-hidden="true" />
                  Screen time
                </span>
                <span className="mt-0.5 block text-xs text-cream-300">
                  {formatMinutesShort(totalScreen)} logged · limit {formatMinutesShort(settings.screenLimitMin)}/day
                </span>
              </figcaption>
              <div
                className="mt-2 h-[190px] w-full"
                role="img"
                aria-label={`Screen time in this ${rangeName}: ${formatMinutesShort(totalScreen)} logged in total against a daily limit of ${formatMinutesShort(settings.screenLimitMin)}, with ${overDays} days over the limit.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={days} margin={{ top: 8, right: 4, left: -14, bottom: 0 }}>
                    <defs>
                      <linearGradient id={screenGrad} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--color-gold-300)" />
                        <stop offset="100%" stopColor="var(--color-gold-700)" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--color-ink-500)" strokeDasharray="3 6" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      interval={tickInterval}
                      minTickGap={view === 'week' ? 4 : 10}
                      tickMargin={8}
                      tick={AXIS_TICK}
                    />
                    <YAxis
                      allowDecimals={false}
                      width={46}
                      tickLine={false}
                      axisLine={false}
                      domain={screenDomain}
                      ticks={stepTicks(screenStep, screenTop)}
                      tick={AXIS_TICK}
                      tickFormatter={(value: number) => formatMinutesShort(Number(value))}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--color-blood-800)', fillOpacity: 0.3 }}
                      content={(props) => (
                        <HistoryTooltip
                          active={Boolean(props.active)}
                          datum={
                            props.payload && props.payload.length > 0
                              ? (props.payload[0].payload as DayDatum)
                              : undefined
                          }
                          metric="screen"
                          settings={settings}
                        />
                      )}
                    />
                    <ReferenceLine
                      y={settings.screenLimitMin}
                      stroke="var(--color-gold-200)"
                      strokeDasharray="4 4"
                      strokeWidth={1.3}
                      ifOverflow="extendDomain"
                    />
                    <Bar
                      dataKey="screen"
                      fill={`url(#${screenGrad})`}
                      radius={barRadius}
                      maxBarSize={maxBar}
                      isAnimationActive={!reduce}
                      animationDuration={650}
                    >
                      {days.map((entry) => (
                        <Cell key={entry.date} fill={entry.over ? 'var(--color-blood-400)' : `url(#${screenGrad})`} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1.5 text-[0.7rem] leading-relaxed text-cream-300">
                Minutes logged per day. The dashed gold line is your {formatMinutesShort(settings.screenLimitMin)} limit;
                red bars are days over it.
              </p>
            </figure>
          </div>
        </>
      )}
    </section>
  );
}
