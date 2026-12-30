import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  message: string;
  children?: ReactNode;
}

export function EmptyState({ icon: Icon, title, message, children }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gold-300/25 bg-ink-950/30 px-6 py-10 text-center">
      <div className="icon-tile h-12 w-12 rounded-2xl">
        <Icon size={22} aria-hidden="true" />
      </div>
      <h3 className="min-w-0 break-words font-display text-lg font-semibold text-gold-300">{title}</h3>
      <p className="max-w-md text-sm leading-relaxed text-cream-200">{message}</p>
      {children ? <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{children}</div> : null}
    </div>
  );
}
