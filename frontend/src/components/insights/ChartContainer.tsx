import { ReactNode } from 'react';

interface ChartContainerProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  height?: number;
  children: ReactNode;
}

export function ChartContainer({
  title,
  subtitle,
  actions,
  height = 280,
  children,
}: ChartContainerProps) {
  return (
    <div className="rounded-lg border bg-card p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-card-foreground">{title}</h3>
          {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      <div style={{ height }} className="w-full min-w-0">
        {children}
      </div>
    </div>
  );
}
