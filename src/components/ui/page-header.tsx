import * as React from 'react';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-wrap gap-3 justify-between items-center pb-1', className)}>
      <div>
        <h1 className="page-title-interactive text-xl sm:text-[26px] font-bold tracking-tight text-neutral-900 m-0">
          <span className="page-title-text">{title}</span>
          <span className="page-title-accent" aria-hidden="true" />
        </h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
