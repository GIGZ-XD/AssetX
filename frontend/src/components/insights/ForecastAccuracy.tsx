import { useMemo, useState } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { Activity, BookmarkPlus, FlaskConical } from 'lucide-react';
import { useForecastAccuracy } from '@/hooks/useForecastAccuracy';
import { formatAlgorithmName, formatNumber } from '@/utils/format';
import { MetricCard } from './MetricCard';
import { ChartContainer } from './ChartContainer';
import { EmptyChartState } from './EmptyChartState';

interface Props {
  bizId: number;
}

type AccuracyMode = 'live' | 'backtest';

export function ForecastAccuracy({ bizId }: Props) {
  const [mode, setMode] = useState<AccuracyMode>('live');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [versionFilter, setVersionFilter] = useState<string>('all');

  const {
    snapshotsQuery,
    reconcileQuery,
    backtestQuery,
    productsQuery,
    recordSnapshotsMutation,
  } = useForecastAccuracy(bizId, true);

  const snapshots = snapshotsQuery.data?.snapshots || [];
  const reconcile = reconcileQuery.data;
  const backtest = backtestQuery.data;
  const products = productsQuery.data || [];

  const todayStr = new Date().toISOString().slice(0, 10);
  const pendingSnapshots = useMemo(
    () => snapshots.filter((s) => s.target_date >= todayStr),
    [snapshots, todayStr]
  );

  const availableVersions = useMemo(
    () => Array.from(new Set(snapshots.map((s) => s.model_version))),
    [snapshots]
  );

  const activeRecords = useMemo(() => {
    if (mode === 'live') {
      return (reconcile?.records || [])
        .filter((r) => productFilter === 'all' || String(r.product_id) === productFilter)
        .filter((r) => versionFilter === 'all' || r.model_version === versionFilter)
        .map((r) => ({
          key: `live-${r.snapshot_id}`,
          date: r.target_date,
          product_id: r.product_id,
          product_name: r.product_name,
          predicted: r.predicted_quantity,
          actual: r.actual_quantity,
          abs_error: r.absolute_error,
          signed_error: r.signed_error,
          tag: r.model_version,
          status: 'Evaluated',
        }));
    }
    return (backtest?.records || [])
      .filter((r) => productFilter === 'all' || String(r.product_id) === productFilter)
      .map((r, idx) => ({
        key: `bt-${idx}-${r.date}-${r.product_id}`,
        date: r.date,
        product_id: r.product_id,
        product_name: r.product_name,
        predicted: r.predicted_quantity,
        actual: r.actual_quantity,
        abs_error: r.absolute_error,
        signed_error: r.signed_error,
        tag: r.fold,
        status: 'Simulated Backtest',
      }));
  }, [mode, reconcile?.records, backtest?.records, productFilter, versionFilter]);

  const kpis = useMemo(() => {
    if (activeRecords.length === 0) {
      return {
        evaluated: 0,
        pending: mode === 'live' ? pendingSnapshots.length : 0,
        mae: null as number | null,
        rmse: null as number | null,
        wape: null as number | null,
        bias: null as number | null,
      };
    }
    const n = activeRecords.length;
    const mae = activeRecords.reduce((s, r) => s + r.abs_error, 0) / n;
    const mse = activeRecords.reduce((s, r) => s + r.signed_error * r.signed_error, 0) / n;
    const totalActual = activeRecords.reduce((s, r) => s + Math.abs(r.actual), 0);
    const totalAbsErr = activeRecords.reduce((s, r) => s + r.abs_error, 0);
    const wape = totalActual > 0 ? totalAbsErr / totalActual : null;
    const bias = activeRecords.reduce((s, r) => s + r.signed_error, 0) / n;
    return {
      evaluated: n,
      pending: mode === 'live' ? pendingSnapshots.length : 0,
      mae: Number(mae.toFixed(4)),
      rmse: Number(Math.sqrt(mse).toFixed(4)),
      wape: wape !== null ? Number(wape.toFixed(4)) : null,
      bias: Number(bias.toFixed(4)),
    };
  }, [activeRecords, mode, pendingSnapshots.length]);

  // Chart A, B, F: Daily aggregated series + running MAE
  const dailySeries = useMemo(() => {
    const map = new Map<string, { date: string; predicted: number; actual: number; absErrSum: number; count: number }>();
    for (const r of activeRecords) {
      const cur = map.get(r.date) || { date: r.date, predicted: 0, actual: 0, absErrSum: 0, count: 0 };
      cur.predicted = Number((cur.predicted + r.predicted).toFixed(2));
      cur.actual = Number((cur.actual + r.actual).toFixed(2));
      cur.absErrSum += r.abs_error;
      cur.count += 1;
      map.set(r.date, cur);
    }
    const sorted = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    let cumAbs = 0;
    let cumN = 0;
    return sorted.map((d) => {
      cumAbs += d.absErrSum;
      cumN += d.count;
      return {
        date: d.date,
        predicted: d.predicted,
        actual: d.actual,
        signed_error: Number((d.predicted - d.actual).toFixed(2)),
        running_mae: Number((cumAbs / cumN).toFixed(3)),
      };
    });
  }, [activeRecords]);

  // Chart C: Product-wise error
  const productErrorSeries = useMemo(() => {
    const map = new Map<string, { name: string; errSum: number; count: number }>();
    for (const r of activeRecords) {
      const cur = map.get(r.product_name) || { name: r.product_name, errSum: 0, count: 0 };
      cur.errSum += r.abs_error;
      cur.count += 1;
      map.set(r.product_name, cur);
    }
    return Array.from(map.values())
      .map((p) => ({ name: p.name, mae: Number((p.errSum / p.count).toFixed(3)) }))
      .sort((a, b) => b.mae - a.mae);
  }, [activeRecords]);

  // Chart D: Fold / Horizon performance
  const foldPerf = backtest?.fold_metrics || [];

  // Chart E: Scatter
  const scatterData = useMemo(
    () =>
      activeRecords.slice(0, 150).map((r) => ({
        actual: r.actual,
        predicted: r.predicted,
        name: r.product_name,
      })),
    [activeRecords]
  );

  return (
    <div className="space-y-6">
      {/* Mode Switcher & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMode('live')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'live'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            Live Forecast Tracking
          </button>
          <button
            onClick={() => setMode('backtest')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'backtest'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Historical Backtesting (Simulated)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter accuracy by product"
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </select>

          {mode === 'live' && (
            <>
              <select
                aria-label="Filter by model version"
                value={versionFilter}
                onChange={(e) => setVersionFilter(e.target.value)}
                className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Versions</option>
                {availableVersions.map((v) => (
                  <option key={v} value={v}>
                    v{v}
                  </option>
                ))}
              </select>

              <button
                onClick={() => recordSnapshotsMutation.mutate(7)}
                disabled={recordSnapshotsMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                {recordSnapshotsMutation.isPending ? 'Recording...' : 'Record 7d Snapshots'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mode Banner */}
      <div className="rounded-lg border bg-card px-4 py-2.5 text-xs text-muted-foreground">
        {mode === 'live' ? (
          <span>
            <strong className="text-foreground">Live Forecast Tracking:</strong> Displays only genuine forecast
            snapshots recorded prior to their target sales dates.
          </span>
        ) : (
          <span>
            <strong className="text-foreground">Simulated Historical Evaluation:</strong> Out-of-sample walk-forward
            backtesting for{' '}
            <strong className="text-foreground">
              {backtest?.algorithm ? formatAlgorithmName(backtest.algorithm) : 'Active Model'}
            </strong>
            . Clearly separated from live production forecast tracking.
          </span>
        )}
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricCard label="Evaluated Forecasts" value={String(kpis.evaluated)} />
        <MetricCard label="Pending Forecasts" value={String(kpis.pending)} tone="forecast" />
        <MetricCard label="MAE" value={kpis.mae !== null ? formatNumber(kpis.mae, 4) : '—'} />
        <MetricCard label="RMSE" value={kpis.rmse !== null ? formatNumber(kpis.rmse, 4) : '—'} />
        <MetricCard label="WAPE" value={kpis.wape !== null ? formatNumber(kpis.wape, 4) : '—'} />
        <MetricCard label="Forecast Bias" value={kpis.bias !== null ? formatNumber(kpis.bias, 4) : '—'} />
      </div>

      {/* Empty State when no live forecasts have matured */}
      {mode === 'live' && activeRecords.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-foreground">
            AssetX has started recording forecasts. Actual sales will be compared automatically once the forecast period has completed.
          </p>
          <p className="text-xs text-muted-foreground max-w-xl mx-auto">
            {pendingSnapshots.length > 0
              ? `There are currently ${pendingSnapshots.length} pending future forecast snapshot(s) awaiting completion. Switch to "Historical Backtesting (Simulated)" above to inspect out-of-sample accuracy immediately.`
              : 'Click "Record 7d Snapshots" to lock in today’s predictions, or switch to "Historical Backtesting (Simulated)" to inspect walk-forward accuracy immediately.'}
          </p>
        </div>
      ) : activeRecords.length === 0 ? (
        <EmptyChartState
          title="No historical backtesting records available"
          message="Record at least 7 distinct days of sales history to run walk-forward backtesting."
        />
      ) : (
        <>
          {/* Charts A & B */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer
              title="Predicted vs Actual Demand"
              subtitle="Daily aggregated predicted units against actual completed sales"
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="actual" name="Actual Sales" stroke="var(--chart-revenue)" strokeWidth={2} />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Predicted Demand"
                    stroke="var(--chart-forecast)"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartContainer>

            <ChartContainer
              title="Forecast Error Over Time (Predicted − Actual)"
              subtitle="Positive bars indicate over-forecasting; negative bars indicate under-forecasting"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <ReferenceLine y={0} stroke="var(--chart-grid)" />
                  <Tooltip />
                  <Bar dataKey="signed_error" name="Signed Error" fill="var(--chart-expense)" />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          {/* Charts C & D */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Product-Wise Forecast Error (MAE)" subtitle="Mean absolute unit error per SKU">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={productErrorSeries} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="mae" name="MAE" fill="var(--chart-danger)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>

            <ChartContainer
              title="Validation Performance by Fold"
              subtitle="Walk-forward RMSE and MAE across expanding validation windows"
            >
              {foldPerf.length === 0 ? (
                <EmptyChartState message="No walk-forward folds available." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={foldPerf}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="fold" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="rmse" name="RMSE" fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="mae" name="MAE" fill="var(--chart-profit)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartContainer>
          </div>

          {/* Charts E & F */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer
              title="Predicted vs Actual Scatter"
              subtitle="Points closer to y = x represent higher accuracy"
            >
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis type="number" dataKey="actual" name="Actual" tick={{ fontSize: 11 }} />
                  <YAxis type="number" dataKey="predicted" name="Predicted" tick={{ fontSize: 11 }} />
                  <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                  <Scatter name="Forecast vs Actual" data={scatterData} fill="var(--chart-forecast)" />
                </ScatterChart>
              </ResponsiveContainer>
            </ChartContainer>

            <ChartContainer
              title="Running Forecast Error Trend (Cumulative MAE)"
              subtitle="Cumulative mean absolute error over the evaluation period"
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="running_mae" name="Running MAE" stroke="var(--chart-profit)" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          {/* Detailed Evaluation Table */}
          <div className="rounded-lg border bg-card overflow-x-auto">
            <div className="border-b p-4">
              <h3 className="text-sm font-semibold">
                {mode === 'live' ? 'Live Forecast Reconciliation Log' : 'Simulated Historical Backtest Records'}
              </h3>
            </div>
            <table className="w-full text-xs">
              <thead className="border-b bg-muted/40 text-left text-muted-foreground">
                <tr>
                  <th className="p-3 font-medium">Target Date</th>
                  <th className="p-3 font-medium">Product</th>
                  <th className="p-3 font-medium text-right">Predicted</th>
                  <th className="p-3 font-medium text-right">Actual</th>
                  <th className="p-3 font-medium text-right">Absolute Error</th>
                  <th className="p-3 font-medium">{mode === 'live' ? 'Model Version' : 'Validation Fold'}</th>
                  <th className="p-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {activeRecords.slice(0, 50).map((r) => (
                  <tr key={r.key} className="hover:bg-muted/30">
                    <td className="p-3 tabular-nums">{r.date}</td>
                    <td className="p-3 font-medium">{r.product_name}</td>
                    <td className="p-3 text-right tabular-nums">{formatNumber(r.predicted, 2)}</td>
                    <td className="p-3 text-right tabular-nums">{formatNumber(r.actual, 2)}</td>
                    <td className="p-3 text-right tabular-nums">{formatNumber(r.abs_error, 2)}</td>
                    <td className="p-3 font-mono text-muted-foreground">{r.tag}</td>
                    <td className="p-3">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
