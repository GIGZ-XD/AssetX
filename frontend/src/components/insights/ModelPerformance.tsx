import { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { Cpu, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useModelPerformance } from '@/hooks/useModelPerformance';
import { formatAlgorithmName, formatNumber, isStatisticalBaseline } from '@/utils/format';
import { MetricCard } from './MetricCard';
import { ChartContainer } from './ChartContainer';
import { EmptyChartState } from './EmptyChartState';
import { ModelComparisonTable } from './ModelComparisonTable';
import { ModelHistory } from './ModelHistory';

interface Props {
  bizId: number;
}

type ErrorMetricKey = 'rmse' | 'mae' | 'wape' | 'mase';

export function ModelPerformance({ bizId }: Props) {
  const [errorMetric, setErrorMetric] = useState<ErrorMetricKey>('rmse');
  const {
    statusQuery,
    sufficiencyQuery,
    comparisonQuery,
    historyQuery,
    backtestQuery,
    trainMutation,
    rollbackMutation,
  } = useModelPerformance(bizId, true);

  const status = statusQuery.data;
  const sufficiency = sufficiencyQuery.data;
  const candidates = comparisonQuery.data?.candidates || [];
  const versions = historyQuery.data?.versions || [];
  const foldMetrics = backtestQuery.data?.fold_metrics || [];

  const candidateChartData = useMemo(
    () =>
      candidates.map((c) => ({
        name: formatAlgorithmName(c.algorithm),
        rmse: c.rmse,
        mae: c.mae,
        wape: c.wape,
        mase: c.mase ?? 0,
        r2: c.r2,
        training_time_ms: c.training_time_ms,
      })),
    [candidates]
  );

  const mlVsBaselineData = useMemo(() => {
    const ml = candidates.filter((c) => !isStatisticalBaseline(c.algorithm));
    const base = candidates.filter((c) => isStatisticalBaseline(c.algorithm));
    if (ml.length === 0 || base.length === 0) return [];
    const bestMl = ml.reduce((a, b) => (a.rmse <= b.rmse ? a : b));
    const bestBase = base.reduce((a, b) => (a.rmse <= b.rmse ? a : b));
    return [
      {
        group: `Best ML (${formatAlgorithmName(bestMl.algorithm)})`,
        rmse: bestMl.rmse,
        mae: bestMl.mae,
      },
      {
        group: `Best Baseline (${formatAlgorithmName(bestBase.algorithm)})`,
        rmse: bestBase.rmse,
        mae: bestBase.mae,
      },
    ];
  }, [candidates]);

  const versionTrendData = useMemo(
    () =>
      [...versions]
        .reverse()
        .map((v) => ({
          version: v.version.slice(-6),
          rmse: v.rmse,
          mae: v.mae,
        })),
    [versions]
  );

  const selectionExplanation = useMemo(() => {
    if (!status?.model_ready || !status.algorithm) return null;
    const winnerName = formatAlgorithmName(status.algorithm);
    const seasonal = candidates.find((c) => c.algorithm === 'Baseline_SeasonalNaive7');
    const prevDay = candidates.find((c) => c.algorithm === 'Baseline_PrevDay');
    const baselineRef = seasonal || prevDay;

    let baselineSentence = '';
    if (baselineRef && status.rmse !== undefined) {
      const diff = baselineRef.rmse - status.rmse;
      if (diff > 0) {
        baselineSentence = ` It outperformed ${formatAlgorithmName(baselineRef.algorithm)} (RMSE ${formatNumber(baselineRef.rmse, 4)}) by ${formatNumber(diff, 4)} RMSE units across expanding-window validation folds.`;
      } else if (status.algorithm === baselineRef.algorithm) {
        baselineSentence = ` A statistical baseline outperformed all ML pipelines on this dataset and was selected fairly without forcing a complex model.`;
      }
    }

    return `${winnerName} achieved the lowest validation RMSE (${formatNumber(status.rmse, 4)}) and MAE (${formatNumber(status.mae, 4)}) with WAPE ${status.wape !== null && status.wape !== undefined ? formatNumber(status.wape, 4) : '—'} and MASE ${status.mase !== null && status.mase !== undefined ? formatNumber(status.mase, 4) : '—'} across ${candidates.length || 11} evaluated candidates.${baselineSentence}`;
  }, [status, candidates]);

  return (
    <div className="space-y-6">
      {/* Header + Train Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div className="flex items-center gap-3">
          <Cpu className="h-5 w-5 text-primary" />
          <div>
            <h2 className="text-sm font-semibold">Edge AI Model Performance & Governance</h2>
            <p className="text-xs text-muted-foreground">
              CPU-only Scikit-learn pipeline with date-grouped expanding-window walk-forward validation
            </p>
          </div>
        </div>
        <button
          onClick={() => trainMutation.mutate()}
          disabled={trainMutation.isPending}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${trainMutation.isPending ? 'animate-spin' : ''}`} />
          {trainMutation.isPending ? 'Training & Validating...' : 'Train / Retrain Models'}
        </button>
      </div>

      {trainMutation.data && (
        <div
          className={`rounded-lg border p-3 text-xs ${
            trainMutation.data.trained
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-[#79B89A]'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-[#D9B477]'
          }`}
        >
          {trainMutation.data.message}
        </div>
      )}

      {/* Model Metadata Summary */}
      <div className="rounded-lg border bg-card p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
        <div>
          <span className="text-muted-foreground block">Active Algorithm</span>
          <span className="font-semibold text-foreground">
            {status?.model_ready ? formatAlgorithmName(status.algorithm || '') : 'Not trained'}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Model Version</span>
          <span className="font-mono font-semibold text-foreground">{status?.version || '—'}</span>
        </div>
        <div>
          <span className="text-muted-foreground block">Training Date</span>
          <span className="font-medium text-foreground">
            {status?.trained_at ? new Date(status.trained_at).toLocaleString() : '—'}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Training Duration</span>
          <span className="font-medium text-foreground">
            {status?.training_duration_ms ? `${status.training_duration_ms} ms` : '—'}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Training Rows</span>
          <span className="font-medium text-foreground">{status?.training_rows ?? sufficiency?.total_rows ?? 0}</span>
        </div>
        <div>
          <span className="text-muted-foreground block">Historical Date Range</span>
          <span className="font-medium text-foreground">
            {status?.min_date && status?.max_date
              ? `${status.min_date} to ${status.max_date}`
              : sufficiency?.min_date
              ? `${sufficiency.min_date} to ${sufficiency.max_date}`
              : '—'}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Feature Count</span>
          <span className="font-medium text-foreground">{status?.feature_count ?? 17} V3 features</span>
        </div>
        <div>
          <span className="text-muted-foreground block">Candidate Count</span>
          <span className="font-medium text-foreground">{status?.candidate_count ?? 11} candidates</span>
        </div>
        <div>
          <span className="text-muted-foreground block">Validation Method</span>
          <span className="font-medium text-foreground">
            {status?.validation_method || 'Expanding-window walk-forward'}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Data Sufficiency</span>
          <span className="font-semibold uppercase text-foreground">
            {sufficiency ? `${sufficiency.tier} (${sufficiency.distinct_dates}d)` : '—'}
          </span>
        </div>
      </div>

      {/* 6 KPI Cards with Tooltips */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricCard
          label="MAE"
          value={status?.model_ready ? formatNumber(status.mae, 4) : '—'}
          tooltip="Mean Absolute Error: average absolute unit difference between predicted and actual daily demand."
        />
        <MetricCard
          label="RMSE"
          value={status?.model_ready ? formatNumber(status.rmse, 4) : '—'}
          tooltip="Root Mean Squared Error: penalizes large forecasting misses more heavily than MAE; primary selection criterion."
        />
        <MetricCard
          label="R² Score"
          value={status?.model_ready ? formatNumber(status.r2_score, 4) : '—'}
          tone={status?.r2_score !== undefined && status.r2_score < 0 ? 'danger' : 'positive'}
          tooltip="Coefficient of determination relative to a constant mean predictor. Negative values indicate worse than predicting the mean."
        />
        <MetricCard
          label="WAPE"
          value={
            status?.wape !== null && status?.wape !== undefined ? formatNumber(status.wape, 4) : 'Unavailable'
          }
          tooltip="Weighted Absolute Percentage Error: sum(|actual - predicted|) / sum(|actual|). Balanced across low- and high-volume SKUs."
        />
        <MetricCard
          label="MASE"
          value={
            status?.mase !== null && status?.mase !== undefined ? formatNumber(status.mase, 4) : 'Unavailable'
          }
          tone={status?.mase !== null && status?.mase !== undefined && status.mase < 1 ? 'positive' : 'default'}
          tooltip="Mean Absolute Scaled Error relative to an in-sample naive 1-step forecast. Values below 1.0 beat the naive benchmark."
        />
        <MetricCard
          label="Forecast Bias"
          value={
            status?.bias !== null && status?.bias !== undefined ? formatNumber(status.bias, 4) : 'Unavailable'
          }
          tooltip="Mean signed error (predicted - actual). Positive bias indicates over-forecasting; negative indicates under-forecasting."
        />
      </div>

      {/* Why was this model selected? */}
      {selectionExplanation && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-[#79B89A] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">Why was this model selected?</h3>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{selectionExplanation}</p>
          </div>
        </div>
      )}

      {/* Candidate Comparison Table */}
      <ModelComparisonTable candidates={candidates} activeAlgorithm={status?.algorithm} />

      {/* Charts A & B */}
      {candidates.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ChartContainer
            title="Algorithm Error Comparison"
            subtitle="Lower values indicate better out-of-sample walk-forward accuracy"
            height={320}
            actions={
              <select
                aria-label="Select error metric"
                value={errorMetric}
                onChange={(e) => setErrorMetric(e.target.value as ErrorMetricKey)}
                className="rounded-md border bg-background px-2 py-1 text-xs"
              >
                <option value="rmse">RMSE</option>
                <option value="mae">MAE</option>
                <option value="wape">WAPE</option>
                <option value="mase">MASE</option>
              </select>
            }
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={candidateChartData} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar
                  dataKey={errorMetric}
                  name={errorMetric.toUpperCase()}
                  fill="var(--chart-revenue)"
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>

          <ChartContainer
            title="R² Comparison Across Candidates"
            subtitle="Supports negative R² values (0 line marks constant-mean baseline)"
            height={320}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={candidateChartData} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 10 }} />
                <ReferenceLine x={0} stroke="var(--chart-danger)" />
                <Tooltip />
                <Bar dataKey="r2" name="R²" fill="var(--chart-profit)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>
        </div>
      )}

      {/* Charts C & D */}
      {candidates.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ChartContainer
            title="Training & Validation Time Comparison (ms)"
            subtitle="Total CPU time across all walk-forward folds"
            height={300}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={candidateChartData} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis type="number" tick={{ fontSize: 11 }} unit="ms" />
                <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: number) => `${v} ms`} />
                <Bar
                  dataKey="training_time_ms"
                  name="Duration (ms)"
                  fill="var(--chart-expense)"
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>

          <ChartContainer
            title="Best ML Pipeline vs Best Statistical Baseline"
            subtitle="Direct benchmark against naive/moving-average baselines"
            height={300}
          >
            {mlVsBaselineData.length === 0 ? (
              <EmptyChartState message="Train a V3 model to compare ML pipelines against statistical baselines." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mlVsBaselineData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="group" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="rmse" name="RMSE" fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="mae" name="MAE" fill="var(--chart-forecast)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartContainer>
        </div>
      )}

      {/* Charts E & F */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartContainer
          title="Walk-Forward Validation Across Folds"
          subtitle="Out-of-sample MAE and RMSE per expanding-window validation fold"
        >
          {foldMetrics.length === 0 ? (
            <EmptyChartState message="Insufficient historical dates to display fold-by-fold validation." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={foldMetrics}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="fold" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="rmse" name="Fold RMSE" fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="mae" name="Fold MAE" fill="var(--chart-profit)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartContainer>

        <ChartContainer
          title="Performance History Across Training Versions"
          subtitle="RMSE and MAE across saved model versions"
        >
          {versionTrendData.length === 0 ? (
            <EmptyChartState message="No historical training versions recorded yet." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={versionTrendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="version" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="rmse" name="RMSE" stroke="var(--chart-revenue)" strokeWidth={2} />
                <Line type="monotone" dataKey="mae" name="MAE" stroke="var(--chart-profit)" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </ChartContainer>
      </div>

      {/* Model History & Rollback */}
      <ModelHistory
        versions={versions}
        onRollback={(ver) => rollbackMutation.mutate(ver)}
        isRollingBack={rollbackMutation.isPending}
      />
    </div>
  );
}
