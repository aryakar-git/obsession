import { ChevronDown } from 'lucide-react';
import type { SelectHTMLAttributes } from 'react';

/** Styled native select with a gold chevron. All native props pass through. */
export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`select-wrap ${className}`}>
      <select className="select" {...props}>
        {children}
      </select>
      <ChevronDown size={15} className="select-chevron" aria-hidden="true" />
    </span>
  );
}
