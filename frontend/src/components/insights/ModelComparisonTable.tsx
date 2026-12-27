import type { ModelCandidateMetric } from '@/types/insights';
import { formatAlgorithmName, formatNumber, isStatisticalBaseline } from '@/utils/format';

interface ModelComparisonTableProps {
  candidates: ModelCandidateMetric[];
  activeAlgorithm?: string;
}

export function ModelComparisonTable({ candidates, activeAlgorithm }: ModelComparisonTableProps) {
  if (!candidates || candidates.length === 0) {
    return (
      <div className="rounded-lg border bg-card p-6 text-center text-xs text-muted-foreground">
        No candidate comparison data recorded for this model yet. Click &ldquo;Train / Retrain Models&rdquo; to evaluate all 11 V3 candidates.
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-card overflow-x-auto">
      <div className="border-b p-4">
        <h3 className="text-sm font-semibold">Candidate Model Comparison (Walk-Forward Validation)</h3>
        <p className="text-xs text-muted-foreground">
          All evaluated CPU-compatible ML pipelines and statistical baselines sorted by validation RMSE
        </p>
      </div>
      <table className="w-full text-xs">
        <thead className="border-b bg-muted/40 text-left text-muted-foreground">
          <tr>
            <th className="p-3 font-medium">Algorithm</th>
            <th className="p-3 font-medium">Model Type</th>
            <th className="p-3 font-medium text-right">MAE</th>
            <th className="p-3 font-medium text-right">RMSE</th>
            <th className="p-3 font-medium text-right">R²</th>
            <th className="p-3 font-medium text-right">WAPE</th>
            <th className="p-3 font-medium text-right">MASE</th>
            <th className="p-3 font-medium text-right">Bias</th>
            <th className="p-3 font-medium text-right">Train Time</th>
            <th className="p-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {candidates.map((c) => {
            const isSelected = c.algorithm === activeAlgorithm;
            const isBase = isStatisticalBaseline(c.algorithm);
            return (
              <tr
                key={c.algorithm}
                className={isSelected ? 'bg-primary/10 font-medium' : 'hover:bg-muted/30'}
              >
                <td className="p-3 text-foreground whitespace-nowrap">
                  {formatAlgorithmName(c.algorithm)}
                </td>
                <td className="p-3 whitespace-nowrap text-muted-foreground">
                  {isBase ? 'Statistical Baseline' : 'ML Pipeline'}
                </td>
                <td className="p-3 text-right tabular-nums">{formatNumber(c.mae, 4)}</td>
                <td className="p-3 text-right tabular-nums">{formatNumber(c.rmse, 4)}</td>
                <td className="p-3 text-right tabular-nums">{formatNumber(c.r2, 4)}</td>
                <td className="p-3 text-right tabular-nums">{formatNumber(c.wape, 4)}</td>
                <td className="p-3 text-right tabular-nums">
                  {c.mase !== null && c.mase !== undefined ? formatNumber(c.mase, 4) : '—'}
                </td>
                <td className="p-3 text-right tabular-nums">{formatNumber(c.bias, 4)}</td>
                <td className="p-3 text-right tabular-nums">{formatNumber(c.training_time_ms, 1)} ms</td>
                <td className="p-3 whitespace-nowrap">
                  {isSelected ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-[#79B89A]">
                      Selected
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Evaluated</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
