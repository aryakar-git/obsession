import { useId } from 'react';
import { formatMinutesShort } from '../../lib/board';

interface ScreenRingProps {
  totalMinutes: number;
  limitMinutes: number;
  overLimit: boolean;
  size?: number;
}

const VIEW = 160;
const CENTER = VIEW / 2;
const RADIUS = 66;
const STROKE = 11;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Screen-time ring. Gold while inside the daily limit, turning bright red and
 * pulsing once the logged total goes over it.
 */
export function ScreenRing({ totalMinutes, limitMinutes, overLimit, size = 168 }: ScreenRingProps) {
  const rawId = useId();
  const safe = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const goldId = `scr-gold-${safe}`;
  const redId = `scr-red-${safe}`;

  const fraction = limitMinutes > 0 ? Math.min(1, Math.max(0, totalMinutes / limitMinutes)) : 0;
  const shown = overLimit ? 1 : fraction;
  const dashOffset = CIRCUMFERENCE * (1 - shown);
  const overBy = Math.max(0, totalMinutes - limitMinutes);
  const label = overLimit
    ? `Screen time: ${totalMinutes} minutes of a ${limitMinutes} minute limit, over limit by ${overBy} minutes`
    : `Screen time: ${totalMinutes} of a ${limitMinutes} minute limit`;

  return (
    <div
      className="screen-ring"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
      data-over={overLimit}
      data-empty={totalMinutes === 0}
    >
      <svg viewBox={`0 0 ${VIEW} ${VIEW}`} width={size} height={size} aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--color-gold-200)" />
            <stop offset="55%" stopColor="var(--color-gold-300)" />
            <stop offset="100%" stopColor="var(--color-gold-500)" />
          </linearGradient>
          <linearGradient id={redId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--color-blood-300)" />
            <stop offset="55%" stopColor="var(--color-blood-400)" />
            <stop offset="100%" stopColor="var(--color-blood-600)" />
          </linearGradient>
        </defs>
        <circle className="ring-track" cx={CENTER} cy={CENTER} r={RADIUS} fill="none" strokeWidth={STROKE} />
        <circle
          className={overLimit ? 'ring-value screen-ring-alarm' : 'ring-value ring-glow'}
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke={`url(#${overLimit ? redId : goldId})`}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
        />
      </svg>
      <div className="liquid-ring-center" aria-hidden="true">
        <span className="screen-ring-total">{formatMinutesShort(totalMinutes)}</span>
        <span className="screen-ring-caption">of {formatMinutesShort(limitMinutes)} limit</span>
        {overLimit ? <span className="screen-ring-flag">Over limit</span> : null}
      </div>
    </div>
  );
}
