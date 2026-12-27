import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { ModelHistoryItem } from '@/types/insights';
import { formatAlgorithmName, formatNumber } from '@/utils/format';

interface ModelHistoryProps {
  versions: ModelHistoryItem[];
  onRollback: (version: string) => void;
  isRollingBack: boolean;
}

export function ModelHistory({ versions, onRollback, isRollingBack }: ModelHistoryProps) {
  const [confirmVersion, setConfirmVersion] = useState<ModelHistoryItem | null>(null);

  return (
    <div className="rounded-lg border bg-card">
      <div className="border-b p-4">
        <h3 className="text-sm font-semibold">Model Version History & Rollback</h3>
        <p className="text-xs text-muted-foreground">
          Last 3 validated model artifacts are retained on disk per business for safe rollback
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="border-b bg-muted/40 text-left text-muted-foreground">
            <tr>
              <th className="p-3 font-medium">Version</th>
              <th className="p-3 font-medium">Algorithm</th>
              <th className="p-3 font-medium text-right">MAE</th>
              <th className="p-3 font-medium text-right">RMSE</th>
              <th className="p-3 font-medium text-right">R²</th>
              <th className="p-3 font-medium text-right">Rows</th>
              <th className="p-3 font-medium">Trained At</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {versions.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-6 text-center text-muted-foreground">
                  No model training history recorded for this business yet.
                </td>
              </tr>
            ) : (
              versions.map((v) => (
                <tr key={v.version} className={v.is_active ? 'bg-primary/10' : 'hover:bg-muted/30'}>
                  <td className="p-3 font-mono">{v.version}</td>
                  <td className="p-3 font-medium">{formatAlgorithmName(v.algorithm)}</td>
                  <td className="p-3 text-right tabular-nums">{formatNumber(v.mae, 4)}</td>
                  <td className="p-3 text-right tabular-nums">{formatNumber(v.rmse, 4)}</td>
                  <td className="p-3 text-right tabular-nums">{formatNumber(v.r2_score, 4)}</td>
                  <td className="p-3 text-right tabular-nums">{v.training_rows}</td>
                  <td className="p-3 text-muted-foreground">
                    {v.trained_at ? new Date(v.trained_at).toLocaleString() : '—'}
                  </td>
                  <td className="p-3">
                    {v.is_active ? (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-[#79B89A]">
                        Active
                      </span>
                    ) : v.artifact_available ? (
                      <span className="text-muted-foreground">Retained</span>
                    ) : (
                      <span className="text-muted-foreground opacity-60">Pruned</span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    {!v.is_active && v.artifact_available && (
                      <button
                        onClick={() => setConfirmVersion(v)}
                        disabled={isRollingBack}
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium hover:bg-muted"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Rollback
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {confirmVersion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border bg-card p-5 shadow-xl space-y-4">
            <h3 className="text-base font-semibold">Confirm Model Rollback</h3>
            <p className="text-xs text-muted-foreground">
              Roll back the active Edge AI forecaster to version{' '}
              <strong className="font-mono text-foreground">{confirmVersion.version}</strong> (
              <strong>{formatAlgorithmName(confirmVersion.algorithm)}</strong>, RMSE{' '}
              {formatNumber(confirmVersion.rmse, 4)})?
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmVersion(null)}
                className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  onRollback(confirmVersion.version);
                  setConfirmVersion(null);
                }}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
              >
                Confirm Rollback
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
