import type { ReactNode } from 'react';
import { DripRule } from './DripRule';

interface PageHeaderProps {
  eyebrow: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ eyebrow, title, subtitle, actions }: PageHeaderProps) {
  return (
    <header className="relative mb-7 sm:mb-8">
      <div className="page-bloom" aria-hidden="true" />
      <div className="relative z-10 flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-2.5 min-w-0 text-balance break-words font-display text-3xl font-bold leading-[1.14] text-gold-300 sm:text-4xl xl:text-[2.65rem]">
            {title}
          </h1>
          <DripRule className="mt-2" />
          {subtitle ? <p className="mt-2 max-w-2xl text-sm leading-relaxed text-cream-200 sm:text-[0.95rem]">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2 xl:justify-end">{actions}</div> : null}
      </div>
    </header>
  );
}
