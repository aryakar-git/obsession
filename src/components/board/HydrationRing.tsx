import { useId } from 'react';

interface HydrationRingProps {
  glasses: number;
  target: number;
  /** Real completion, clamped to 0–100 for display. */
  percent: number;
  met: boolean;
  size?: number;
}

const VIEW = 160;
const CENTER = VIEW / 2;
const RADIUS = 66;
const STROKE = 10;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function wavePath(): string {
  // One period is 24 user units (q … t …); the path overhangs both sides so the
  // horizontal CSS slide can loop without ever exposing an edge.
  let d = 'M-24 0 q 6 -4 12 0';
  for (let i = 0; i < 17; i += 1) d += ' t 12 0';
  return `${d} V 14 H -24 Z`;
}
const WAVE = wavePath();

/**
 * Hydration ring whose interior fills with liquid up to the real daily water
 * progress. The surface and inner circle slide with transform only (never
 * width/height/top/left), and the wave animation is disabled for reduced motion.
 */
export function HydrationRing({ glasses, target, percent, met, size = 176 }: HydrationRingProps) {
  const rawId = useId();
  const safe = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `h2o-grad-${safe}`;
  const arcGradId = `h2o-arc-${safe}`;
  const clipId = `h2o-clip-${safe}`;

  const pct = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  // Surface level in user units: hidden below the clip at 0%, at the top at 100%.
  const surfaceY = 136 - (pct / 100) * 110;
  const dashOffset = CIRCUMFERENCE * (1 - pct / 100);

  return (
    <div
      className="liquid-ring"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Hydration: ${glasses} of ${target} glasses, ${pct}% of daily target`}
      data-met={met}
    >
      <svg viewBox={`0 0 ${VIEW} ${VIEW}`} width={size} height={size} aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-gold-200)" />
            <stop offset="42%" stopColor="var(--color-gold-300)" />
            <stop offset="100%" stopColor="var(--color-blood-500)" />
          </linearGradient>
          <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--color-blood-500)" />
            <stop offset="55%" stopColor="var(--color-gold-400)" />
            <stop offset="100%" stopColor="var(--color-gold-300)" />
          </linearGradient>
          <clipPath id={clipId}>
            <circle cx={CENTER} cy={CENTER} r={50} />
          </clipPath>
        </defs>

        <circle className="ring-track" cx={CENTER} cy={CENTER} r={RADIUS} fill="none" strokeWidth={STROKE} />
        <circle
          className="ring-value ring-glow"
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke={`url(#${arcGradId})`}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
        />

        <circle cx={CENTER} cy={CENTER} r="50" className="liquid-ring-well" />
        <g clipPath={`url(#${clipId})`}>
          <g className="liquid-level" style={{ transform: `translateY(${surfaceY}px)` }}>
            <g className="liquid-wave liquid-wave-back">
              <path d={WAVE} fill="var(--color-gold-500)" opacity="0.75" />
            </g>
            <rect x="0" y="7" width={VIEW} height="180" fill={`url(#${gradId})`} />
            <g className="liquid-wave liquid-wave-front">
              <path d={WAVE} fill={`url(#${gradId})`} />
            </g>
          </g>
        </g>
        <circle cx={CENTER} cy={CENTER} r="50" className="liquid-ring-rim" fill="none" strokeWidth="2" />
      </svg>

      <div className="liquid-ring-center" aria-hidden="true">
        <span className="liquid-ring-count">
          {glasses}
          <span className="liquid-ring-target"> / {target}</span>
        </span>
        <span className="liquid-ring-caption">glasses</span>
        <span className="liquid-ring-percent">{Math.round(pct)}%</span>
      </div>
    </div>
  );
}
