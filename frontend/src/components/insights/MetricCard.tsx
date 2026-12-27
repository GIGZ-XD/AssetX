import { ReactNode } from 'react';
import { MetricTooltip } from './MetricTooltip';

interface MetricCardProps {
  label: string;
  value: string;
  subtext?: string;
  tone?: 'default' | 'positive' | 'warning' | 'danger' | 'forecast';
  tooltip?: string;
  delta?: number | null;
  icon?: ReactNode;
}

export function MetricCard({
  label,
  value,
  subtext,
  tone = 'default',
  tooltip,
  delta,
  icon,
}: MetricCardProps) {
  const toneClass =
    tone === 'positive'
      ? 'text-emerald-600 dark:text-[#79B89A]'
      : tone === 'warning'
      ? 'text-amber-600 dark:text-[#D9B477]'
      : tone === 'danger'
      ? 'text-red-600 dark:text-[#D98282]'
      : tone === 'forecast'
      ? 'text-violet-600 dark:text-[#B09BD6]'
      : 'text-foreground';

  return (
    <div className="rounded-lg border bg-card p-4 flex flex-col justify-between gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <span>{label}</span>
          {tooltip && <MetricTooltip label={label} description={tooltip} />}
        </div>
        {icon && <span className="text-muted-foreground">{icon}</span>}
      </div>
      <div className={`text-xl font-bold tracking-tight ${toneClass}`}>{value}</div>
      {(subtext || delta !== undefined) && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{subtext ?? ''}</span>
          {delta !== undefined && delta !== null && (
            <span
              className={
                delta >= 0
                  ? 'font-medium text-emerald-600 dark:text-[#79B89A]'
                  : 'font-medium text-red-600 dark:text-[#D98282]'
              }
            >
              {delta >= 0 ? '+' : ''}
              {delta.toFixed(1)}%
            </span>
          )}
        </div>
      )}
    </div>
  );
}
