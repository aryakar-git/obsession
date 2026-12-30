/** Brand emblem: a blood droplet held inside a gold ring. Pure decoration. */
export function BrandMark({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" focusable="false">
      <circle cx="22" cy="22" r="20" stroke="var(--color-gold-300)" strokeWidth="1.5" opacity="0.88" />
      <circle cx="22" cy="22" r="16.5" stroke="var(--color-blood-500)" strokeWidth="1" opacity="0.62" />
      <path
        d="M22 7.5 C26.5 14 31 18.9 31 25 A9 9 0 1 1 13 25 C13 18.9 17.5 14 22 7.5 Z"
        fill="var(--color-blood-600)"
      />
      <path
        d="M22 14.5 C24.7 18.4 27 21.2 27 25 A5 5 0 1 1 17 25 C17 21.2 19.3 18.4 22 14.5 Z"
        fill="var(--color-blood-400)"
      />
      <circle cx="19.4" cy="25.2" r="1.7" fill="var(--color-gold-300)" />
    </svg>
  );
}
