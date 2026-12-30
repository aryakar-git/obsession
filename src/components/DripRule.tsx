import { useId } from 'react';

/**
 * Liquid drip rule shown under page titles: a gold-to-blood hairline with
 * slow, staggered droplets. Decorative only; respects reduced motion via CSS.
 */
export function DripRule({ className = '' }: { className?: string }) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg
      className={`drip ${className}`}
      width="250"
      height="40"
      viewBox="0 0 250 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`drip-line-${id}`} x1="0" y1="0" x2="250" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--color-gold-300)" />
          <stop offset="0.55" stopColor="var(--color-blood-500)" />
          <stop offset="1" stopColor="var(--color-blood-500)" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`drip-drop-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-blood-300)" />
          <stop offset="1" stopColor="var(--color-blood-700)" />
        </linearGradient>
      </defs>
      <rect x="0" y="6" width="250" height="2.5" rx="1.25" fill={`url(#drip-line-${id})`} />
      <g transform="translate(42 8)">
        <path
          className="drip-drop"
          style={{ animationDelay: '0s' }}
          d="M0 0 C2.6 3.4 4 5.4 4 7.4 A4 4 0 1 1 -4 7.4 C-4 5.4 -2.6 3.4 0 0 Z"
          fill={`url(#drip-drop-${id})`}
        />
      </g>
      <g transform="translate(98 8)">
        <path
          className="drip-drop"
          style={{ animationDelay: '1.5s' }}
          d="M0 0 C3.4 4.6 5.2 7.2 5.2 9.6 A5.2 5.2 0 1 1 -5.2 9.6 C-5.2 7.2 -3.4 4.6 0 0 Z"
          fill={`url(#drip-drop-${id})`}
        />
      </g>
      <g transform="translate(154 8)">
        <path
          className="drip-drop"
          style={{ animationDelay: '2.7s' }}
          d="M0 0 C2.4 3.2 3.7 5 3.7 6.8 A3.7 3.7 0 1 1 -3.7 6.8 C-3.7 5 -2.4 3.2 0 0 Z"
          fill={`url(#drip-drop-${id})`}
        />
      </g>
      <circle cx="198" cy="7.2" r="2.2" fill="var(--color-gold-300)" />
      <circle cx="214" cy="7.2" r="1.6" fill="var(--color-blood-500)" />
      <circle cx="226" cy="7.2" r="1.1" fill="var(--color-blood-400)" opacity="0.7" />
    </svg>
  );
}
