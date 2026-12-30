import { useEffect, useId, useState, type ReactNode } from 'react';

interface ProgressRingProps {
  /** Completion percentage, 0 to 100. */
  value: number;
  size?: number;
  stroke?: number;
  /** Accessible description, e.g. "Year 2026 progress". */
  label: string;
  /** Optional explicit centre content; defaults to the rounded percentage. */
  children?: ReactNode;
  className?: string;
}

/**
 * Circular progress ring whose arc fills like liquid: blood red running into
 * molten gold, with a rounded cap, soft glow and a slow glint on larger rings.
 */
export function ProgressRing({ value, size = 120, stroke, label, children, className = '' }: ProgressRingProps) {
  const rawId = useId();
  const gradId = `ring-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const sw = stroke ?? Math.max(5, Math.round(size * 0.09));
  const center = size / 2;
  const radius = center - sw / 2 - 1;
  const circumference = 2 * Math.PI * radius;

  // Animate from an empty ring to the value on first mount, then transition between values.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setArmed(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const shown = armed ? pct : 0;
  const dashOffset = circumference * (1 - shown / 100);
  const showSheen = pct > 0 && size >= 84;
  const rounded = Math.round(pct);
  const fontSize = Math.round(size * (pct >= 100 ? 0.2 : 0.225));

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label}: ${rounded}% complete`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--color-blood-500)" />
            <stop offset="42%" stopColor="var(--color-blood-400)" />
            <stop offset="78%" stopColor="var(--color-gold-400)" />
            <stop offset="100%" stopColor="var(--color-gold-300)" />
          </linearGradient>
        </defs>
        <circle className="ring-track" cx={center} cy={center} r={radius} fill="none" strokeWidth={sw} />
        <circle
          className="ring-value ring-glow"
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${center} ${center})`}
        />
        {showSheen ? (
          <circle
            className="ring-sheen"
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="var(--color-cream-100)"
            strokeOpacity={0.55}
            strokeWidth={Math.max(1.4, sw * 0.16)}
            strokeLinecap="round"
            strokeDasharray={`${circumference * 0.11} ${circumference * 0.89}`}
          />
        ) : null}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center leading-none" aria-hidden="true">
        {children ?? (
          <span className="font-display font-bold text-gold-300" style={{ fontSize }}>
            {rounded}
            <span className="text-gold-200" style={{ fontSize: Math.round(fontSize * 0.62) }}>
              %
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
