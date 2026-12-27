import { BarChart3 } from 'lucide-react';
import { ReactNode } from 'react';

interface EmptyChartStateProps {
  title?: string;
  message: string;
  action?: ReactNode;
}

export function EmptyChartState({
  title = 'No data available',
  message,
  action,
}: EmptyChartStateProps) {
  return (
    <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-md border border-dashed bg-muted/20 p-6 text-center">
      <BarChart3 className="h-7 w-7 text-muted-foreground mb-2 opacity-70" />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="text-xs text-muted-foreground max-w-md mt-1">{message}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
