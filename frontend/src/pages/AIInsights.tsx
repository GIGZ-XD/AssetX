import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BrainCircuit, RefreshCw, TrendingUp, Boxes, Cpu, Sparkles } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';

type Tab = 'performance' | 'inventory' | 'predictive' | 'models';

export default function AIInsights() {
  const { business } = useAuth();
  const bizId = business?.id ?? 0;
  const cur = business?.currency_symbol || '₹';
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('performance');

  const { data: perf } = useQuery({
    queryKey: ['insights-performance', bizId],
    queryFn: async () => (await api.get('/insights/performance')).data,
  });

  const { data: invIntel } = useQuery({
    queryKey: ['insights-inventory', bizId],
    queryFn: async () => (await api.get('/insights/inventory-intelligence')).data,
  });

  const { data: status } = useQuery({
    queryKey: ['ai-status', bizId],
    queryFn: async () => (await api.get('/ai/status')).data,
  });

  const { data: forecast } = useQuery({
    queryKey: ['ai-forecast', bizId],
    queryFn: async () => (await api.get('/ai/forecast?horizon_days=30')).data,
  });

  const { data: recommendations = [] } = useQuery<any[]>({
    queryKey: ['ai-recommendations', bizId],
    queryFn: async () => (await api.get('/ai/recommendations')).data,
  });

  const trainMutation = useMutation({
    mutationFn: async () => (await api.post('/ai/train')).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-status'] });
      qc.invalidateQueries({ queryKey: ['ai-forecast'] });
      qc.invalidateQueries({ queryKey: ['ai-recommendations'] });
    },
  });

  const kpis = perf?.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BrainCircuit className="h-6 w-6 text-primary" />
            AI & Business Insights
          </h1>
          <p className="text-sm text-muted-foreground">
            {business?.name} — Financial performance, inventory intelligence, and local Scikit-learn forecasting
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-lg border bg-card p-1 text-xs">
          {[
            { id: 'performance', label: 'Business Performance', icon: TrendingUp },
            { id: 'inventory', label: 'Inventory Intelligence', icon: Boxes },
            { id: 'predictive', label: 'Predictive Analytics', icon: Sparkles },
            { id: 'models', label: 'Model Performance', icon: Cpu },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as Tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                tab === t.id ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'performance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Sales Revenue (30d)</p>
              <p className="text-xl font-bold mt-1">{cur}{Number(kpis?.revenue ?? 0).toFixed(2)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">
                Prev: {cur}{Number(kpis?.prev_revenue ?? 0).toFixed(2)}
                {kpis?.revenue_growth_pct !== null && kpis?.revenue_growth_pct !== undefined
                  ? ` (${kpis.revenue_growth_pct >= 0 ? '+' : ''}${kpis.revenue_growth_pct}%)`
                  : ''}
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Gross Profit (30d)</p>
              <p className="text-xl font-bold mt-1 text-emerald-600">{cur}{Number(kpis?.gross_profit ?? 0).toFixed(2)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Margin: {kpis?.gross_profit_margin_pct ?? 0}%</p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Operating Expenses (30d)</p>
              <p className="text-xl font-bold mt-1 text-amber-600">{cur}{Number(kpis?.operating_expenses ?? 0).toFixed(2)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Prev: {cur}{Number(kpis?.prev_operating_expenses ?? 0).toFixed(2)}</p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Net Operating Profit</p>
              <p className="text-xl font-bold mt-1">{cur}{Number(kpis?.net_operating_profit ?? 0).toFixed(2)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Gross Profit - Expenses</p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Orders & AOV</p>
              <p className="text-xl font-bold mt-1">{kpis?.total_orders ?? 0}</p>
              <p className="text-[11px] text-muted-foreground mt-1">AOV: {cur}{Number(kpis?.average_order_value ?? 0).toFixed(2)}</p>
            </div>
          </div>

          {perf?.insights?.length > 0 && (
            <div className="rounded-lg border bg-card p-4 space-y-2">
              <h2 className="font-semibold text-sm">Automatic Business Insights</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {perf.insights.map((ins: any, idx: number) => (
                  <div
                    key={idx}
                    className={`rounded-md border p-3 text-xs space-y-1 ${
                      ins.severity === 'critical'
                        ? 'border-destructive/40 bg-destructive/10'
                        : ins.severity === 'warning'
                        ? 'border-amber-500/40 bg-amber-500/10'
                        : ins.severity === 'positive'
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'bg-muted/40'
                    }`}
                  >
                    <p className="font-semibold">{ins.title}</p>
                    <p className="text-muted-foreground">{ins.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'inventory' && (
        <div className="rounded-lg border bg-card p-4 space-y-3">
          <h2 className="font-semibold">Inventory Intelligence (30-Day Velocity & Days Remaining)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-left">
                <tr>
                  <th className="p-2.5 font-medium">Product</th>
                  <th className="p-2.5 font-medium">SKU</th>
                  <th className="p-2.5 font-medium">Stock</th>
                  <th className="p-2.5 font-medium">Valuation</th>
                  <th className="p-2.5 font-medium">Sold (30d)</th>
                  <th className="p-2.5 font-medium">Daily Velocity</th>
                  <th className="p-2.5 font-medium">Est. Days Left</th>
                  <th className="p-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {(invIntel?.items || []).map((it: any) => (
                  <tr key={it.product_id} className="border-b last:border-0">
                    <td className="p-2.5 font-medium">{it.name}</td>
                    <td className="p-2.5 text-muted-foreground">{it.sku}</td>
                    <td className="p-2.5">{it.current_stock}</td>
                    <td className="p-2.5">{cur}{Number(it.valuation).toFixed(2)}</td>
                    <td className="p-2.5">{it.sold_last_30d}</td>
                    <td className="p-2.5">{it.daily_velocity}/day</td>
                    <td className="p-2.5">{it.estimated_days_remaining !== null ? `${it.estimated_days_remaining}d` : 'N/A'}</td>
                    <td className="p-2.5">{it.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'predictive' && (
        <div className="space-y-6">
          <div className="rounded-lg border bg-card p-4 space-y-3">
            <h2 className="font-semibold">Restocking Recommendations</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50 text-left">
                  <tr>
                    <th className="p-2.5 font-medium">Product</th>
                    <th className="p-2.5 font-medium">Stock</th>
                    <th className="p-2.5 font-medium">7-Day Demand</th>
                    <th className="p-2.5 font-medium">Recommendation</th>
                    <th className="p-2.5 font-medium">Suggested Qty</th>
                    <th className="p-2.5 font-medium">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {recommendations.map((r) => (
                    <tr key={r.product_id} className="border-b last:border-0">
                      <td className="p-2.5 font-medium">{r.product_name}</td>
                      <td className="p-2.5">{r.current_stock}</td>
                      <td className="p-2.5">{r.predicted_7d_demand}</td>
                      <td className="p-2.5">{r.recommendation}</td>
                      <td className="p-2.5 font-semibold">{r.suggested_order_qty}</td>
                      <td className="p-2.5 text-muted-foreground text-xs">{r.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {forecast?.model_available && (
            <div className="rounded-lg border bg-card p-4 space-y-3">
              <h2 className="font-semibold">Recursive Demand Forecast (1, 7, 14 & 30 Days)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/50 text-left">
                    <tr>
                      <th className="p-2.5 font-medium">Product</th>
                      <th className="p-2.5 font-medium">Next Day</th>
                      <th className="p-2.5 font-medium">Next 7 Days</th>
                      <th className="p-2.5 font-medium">Next 14 Days</th>
                      <th className="p-2.5 font-medium">Next 30 Days</th>
                    </tr>
                  </thead>
                  <tbody>
                    {forecast.predictions.map((p: any) => (
                      <tr key={p.product_id} className="border-b last:border-0">
                        <td className="p-2.5 font-medium">{p.product_name}</td>
                        <td className="p-2.5">{p.predicted_next_day}</td>
                        <td className="p-2.5">{p.predicted_next_7_days}</td>
                        <td className="p-2.5">{p.predicted_next_14_days}</td>
                        <td className="p-2.5">{p.predicted_next_30_days}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'models' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Local Scikit-learn Model Performance</h2>
            <button
              onClick={() => trainMutation.mutate()}
              disabled={trainMutation.isPending}
              className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${trainMutation.isPending ? 'animate-spin' : ''}`} />
              {trainMutation.isPending ? 'Training...' : 'Train / Retrain Models'}
            </button>
          </div>
          {trainMutation.data && (
            <div className="rounded-lg border bg-card p-3 text-sm">{trainMutation.data.message}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Active Algorithm</p>
              <p className="text-lg font-semibold mt-1">{status?.model_ready ? status.algorithm : 'Not Trained'}</p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Validation MAE / RMSE</p>
              <p className="text-lg font-semibold mt-1">{status?.model_ready ? `${status.mae} / ${status.rmse}` : '-'}</p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Training Rows</p>
              <p className="text-lg font-semibold mt-1">{status?.training_rows ?? 0}</p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Last Trained</p>
              <p className="text-sm font-medium mt-1">{status?.trained_at ? new Date(status.trained_at).toLocaleString() : 'Never'}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
