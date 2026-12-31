import { useId, type CSSProperties } from 'react';
import { motion, type Variants } from 'framer-motion';

export type SetupIconKind = 'schedule' | 'workout' | 'hydration' | 'screen';

interface SetupIconProps {
  kind: SetupIconKind;
  /** Hydration fill, 0–100. Ignored by the other icons. */
  progress?: number;
  /** Gold glow once the pillar goal is met. */
  met?: boolean;
  size?: number;
}

/*
 * The icons are driven by the parent open-button's motion variants:
 *   <motion.button initial="rest" animate="rest" whileHover="hover" whileTap="tap">
 * Framer Motion propagates those labels down to the motion children below, so
 * hovering or pressing anywhere on the card animates the icon. Reduced motion
 * is honoured by the app-wide <MotionConfig reducedMotion="user">.
 */

const rootVariants: Variants = {
  rest: { scale: 1, rotate: 0 },
  hover: { scale: 1.06, transition: { type: 'spring', stiffness: 300, damping: 17 } },
  tap: { scale: 0.93, transition: { type: 'spring', stiffness: 420, damping: 16 } },
};

function handVariants(fullTurnSec: number): Variants {
  return {
    rest: { rotate: [0, 360], transition: { repeat: Infinity, ease: 'linear', duration: fullTurnSec } },
    hover: { rotate: [0, 360], transition: { repeat: Infinity, ease: 'linear', duration: fullTurnSec / 4 } },
    tap: { rotate: [0, 360], transition: { repeat: Infinity, ease: 'linear', duration: fullTurnSec / 7 } },
  };
}

const minuteHandVariants = handVariants(9);
const hourHandVariants = handVariants(36);
// Framer Motion reads originX/originY from `style` and turns them into the SVG
// transform-origin. 50% / 100% of each hand's own box is the clock centre (48, 48).
const handOrigin = { originX: '50%', originY: '100%' } as unknown as CSSProperties;

const dumbbellVariants: Variants = {
  rest: { y: [0, -5, 0], rotate: 0, transition: { y: { repeat: Infinity, duration: 3.4, ease: 'easeInOut' } } },
  hover: {
    y: [-4, -13, -4],
    rotate: [-7, 7, -7],
    transition: { y: { repeat: Infinity, duration: 1.5, ease: 'easeInOut' }, rotate: { repeat: Infinity, duration: 1.5, ease: 'easeInOut' } },
  },
  tap: { y: 1, scaleY: 0.88, scaleX: 1.06, rotate: 0, transition: { type: 'spring', stiffness: 420, damping: 14 } },
};

const phoneVariants: Variants = {
  rest: { rotate: [0, -2.5, 2.5, 0], y: 0, transition: { rotate: { repeat: Infinity, duration: 5.5, ease: 'easeInOut' } } },
  hover: {
    rotate: [-5, 5, -5],
    y: [0, -3, 0],
    transition: { rotate: { repeat: Infinity, duration: 1.3, ease: 'easeInOut' }, y: { repeat: Infinity, duration: 1.3, ease: 'easeInOut' } },
  },
  tap: { scale: 0.93, rotate: 0, y: 0, transition: { type: 'spring', stiffness: 420, damping: 15 } },
};

const DROPLET_PATH = 'M48 9 C 41 21 21 40 21 60 a 27 27 0 0 0 54 0 C 75 40 55 21 48 9 Z';
const WAVE_PATH =
  'M-24 0 q 6 -4 12 0 t 12 0 t 12 0 t 12 0 t 12 0 t 12 0 t 12 0 t 12 0 t 12 0 t 12 0 t 12 0 V 10 H -24 Z';

function ScheduleArt() {
  return (
    <>
      <circle cx="48" cy="48" r="39" className="si-plate" strokeWidth="3" />
      {[0, 90, 180, 270].map((deg) => (
        <line
          key={deg}
          x1="48"
          y1="14"
          x2="48"
          y2="19"
          transform={`rotate(${deg} 48 48)`}
          className="si-tick"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ))}
      {[45, 135, 225, 315].map((deg) => (
        <line
          key={deg}
          x1="48"
          y1="15"
          x2="48"
          y2="17.5"
          transform={`rotate(${deg} 48 48)`}
          className="si-tick-faint"
          strokeWidth="2"
          strokeLinecap="round"
        />
      ))}
      <motion.g variants={hourHandVariants} className="si-hand" style={handOrigin}>
        <line x1="48" y1="48" x2="48" y2="31" className="si-hand-hour" strokeWidth="4.2" strokeLinecap="round" />
      </motion.g>
      <motion.g variants={minuteHandVariants} className="si-hand" style={handOrigin}>
        <line x1="48" y1="48" x2="48" y2="24" className="si-hand-minute" strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="48" cy="24" r="2.6" className="si-hand-minute-dot" />
      </motion.g>
      <circle cx="48" cy="48" r="4.6" className="si-pin" />
      <circle cx="48" cy="48" r="1.7" className="si-pin-core" />
    </>
  );
}

function WorkoutArt() {
  return (
    <>
      <ellipse cx="48" cy="84" rx="24" ry="3.6" className="si-shadow" />
      <motion.g variants={dumbbellVariants}>
        <rect x="24" y="44" width="48" height="8" rx="4" className="si-bar" />
        <line x1="39" y1="44.5" x2="39" y2="51.5" className="si-grip" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="45" y1="44.5" x2="45" y2="51.5" className="si-grip" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="51" y1="44.5" x2="51" y2="51.5" className="si-grip" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="57" y1="44.5" x2="57" y2="51.5" className="si-grip" strokeWidth="1.4" strokeLinecap="round" />
        <rect x="20" y="32" width="10" height="32" rx="3.2" className="si-plate-weight" />
        <rect x="66" y="32" width="10" height="32" rx="3.2" className="si-plate-weight" />
        <rect x="11" y="38" width="7" height="20" rx="2.6" className="si-plate-outer" />
        <rect x="78" y="38" width="7" height="20" rx="2.6" className="si-plate-outer" />
      </motion.g>
    </>
  );
}

function HydrationArt({ progress }: { progress: number }) {
  const rawId = useId();
  const safe = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `drop-clip-${safe}`;
  const gradId = `drop-grad-${safe}`;
  const pct = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0));
  // Surface level inside the droplet: 93 (below the droplet) at 0% → 8 (the tip) at 100%.
  const fillY = 93 - (pct / 100) * 85;
  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <path d={DROPLET_PATH} />
        </clipPath>
        <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="92">
          <stop offset="0%" stopColor="var(--color-gold-200)" />
          <stop offset="45%" stopColor="var(--color-gold-300)" />
          <stop offset="100%" stopColor="var(--color-blood-400)" />
        </linearGradient>
      </defs>
      <path d={DROPLET_PATH} className="si-drop-empty" strokeWidth="3" />
      <g clipPath={`url(#${clipId})`}>
        <motion.g initial={false} animate={{ y: fillY }} transition={{ type: 'spring', stiffness: 110, damping: 18 }}>
          <rect x="0" y="0" width="96" height="100" fill={`url(#${gradId})`} />
          <g className="si-drop-wave">
            <path d={WAVE_PATH} fill={`url(#${gradId})`} />
          </g>
        </motion.g>
      </g>
      <path d={DROPLET_PATH} className="si-drop-rim" strokeWidth="3" />
      <path d="M37 51 C 36 57 39 63 44 66" className="si-drop-shine" strokeWidth="3.4" strokeLinecap="round" />
    </>
  );
}

function ScreenArt() {
  return (
    <>
      <ellipse cx="48" cy="91" rx="17" ry="2.8" className="si-shadow" />
      <motion.g variants={phoneVariants}>
        <rect x="29" y="7" width="38" height="82" rx="11" className="si-plate" strokeWidth="3" />
        <rect x="35" y="18" width="26" height="58" rx="4.5" className="si-screen" strokeWidth="1.6" />
        <line x1="43" y1="12.8" x2="53" y2="12.8" className="si-speaker" strokeWidth="2" strokeLinecap="round" />
        {/* Hourglass inside the screen */}
        <line x1="40" y1="27" x2="56" y2="27" className="si-glass" strokeWidth="2" strokeLinecap="round" />
        <line x1="40" y1="67" x2="56" y2="67" className="si-glass" strokeWidth="2" strokeLinecap="round" />
        <path d="M41 27 L48 44 L55 27" className="si-glass-line" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M41 67 L48 50 L55 67" className="si-glass-line" strokeWidth="1.6" strokeLinejoin="round" />
        <polygon points="40.5,27.5 55.5,27.5 48,43" className="si-sand-top" />
        <polygon points="48,52 55,66.5 41,66.5" className="si-sand-bottom" />
        <line x1="48" y1="44" x2="48" y2="61" className="si-sand-stream" strokeWidth="1.6" strokeLinecap="round" />
      </motion.g>
    </>
  );
}

export function SetupIcon({ kind, progress = 0, met = false, size = 68 }: SetupIconProps) {
  const glow = met ? 'gold' : 'none';
  return (
    <span className="setup-icon" data-glow={glow} style={{ width: size, height: size }}>
      <motion.svg
        viewBox="0 0 96 96"
        width={size}
        height={size}
        aria-hidden="true"
        focusable="false"
        variants={rootVariants}
      >
        {kind === 'schedule' ? <ScheduleArt /> : null}
        {kind === 'workout' ? <WorkoutArt /> : null}
        {kind === 'hydration' ? <HydrationArt progress={progress} /> : null}
        {kind === 'screen' ? <ScreenArt /> : null}
      </motion.svg>
    </span>
  );
}
