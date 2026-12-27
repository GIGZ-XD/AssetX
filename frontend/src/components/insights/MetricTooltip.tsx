import { Info } from 'lucide-react';

interface MetricTooltipProps {
  label: string;
  description: string;
}

export function MetricTooltip({ label, description }: MetricTooltipProps) {
  return (
    <span className="group relative inline-flex items-center cursor-help" aria-label={label}>
      <Info className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground transition-colors" />
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-60 -translate-x-1/2 rounded-md border bg-popover px-3 py-2 text-xs font-normal text-popover-foreground shadow-md group-hover:block dark:bg-[#29292E] dark:text-[#FAF7F5] dark:border-[#48484F]"
      >
        <span className="block font-semibold mb-0.5">{label}</span>
        {description}
      </span>
    </span>
  );
}
