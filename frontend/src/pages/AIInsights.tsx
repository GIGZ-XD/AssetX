import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { BrainCircuit, RefreshCw, TrendingUp, Boxes, Sparkles, Cpu } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';

type Tab = 'performance' | 'inventory' | 'predictive' | 'models';

const PIE_COLORS = ['var(--chart-revenue)', 'var(--chart-profit)', 'var(--chart-expense)', 'var(--chart-forecast)', 'var(--chart-danger)', '#83B9BE'];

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

  const { data: revenueSeries = [] } = useQuery<any[]>({
    queryKey: ['insights-revenue-series', bizId],
    queryFn: async () => (await api.get('/analytics/revenue?days=30')).data,
  });

  const { data: categorySales = [] } = useQuery<any[]>({
    queryKey: ['insights-category-sales', bizId],
    queryFn: async () => (await api.get('/analytics/sales-by-category')).data,
  });

  const { data: topProducts = [] } = useQuery<any[]>({
    queryKey: ['insights-top-products', bizId],
    queryFn: async () => (await api.get('/analytics/top-products?limit=6')).data,
  });

  const { data: purchasesVsSales = [] } = useQuery<any[]>({
    queryKey: ['insights-pvs', bizId],
    queryFn: async () => (await api.get('/analytics/purchases-vs-sales')).data,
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

  const revChartData = revenueSeries.map((r) => {
    const rev = Number(r.revenue);
    const gp = Number(r.gross_profit);
    return {
      date: r.date,
      revenue: rev,
      gross_profit: gp,
      margin_pct: rev > 0 ? Number(((gp / rev) * 100).toFixed(1)) : 0,
    };
  });

  const catData = categorySales.map((c) => ({
    name: c.category,
    value: Number(c.revenue),
  }));

  const topProdData = topProducts.map((p) => ({
    name: p.name,
    revenue: Number(p.total_revenue),
    units: p.total_sold,
  }));

  const pvsData = purchasesVsSales.map((p) => ({
    date: p.date,
    sales: Number(p.sales_revenue),
    purchases: Number(p.purchase_spending),
  }));

  const invItems = invIntel?.items || [];
  const healthCounts = [
    { name: 'Healthy', value: invItems.filter((i: any) => i.status === 'Healthy').length },
    { name: 'Low Stock', value: invItems.filter((i: any) => i.status === 'Low Stock').length },
    { name: 'Out of Stock', value: invItems.filter((i: any) => i.status === 'Out of Stock').length },
  ].filter((h) => h.value > 0);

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
              <p className="text-xl font-bold mt-1 text-emerald-500">{cur}{Number(kpis?.gross_profit ?? 0).toFixed(2)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Margin: {kpis?.gross_profit_margin_pct ?? 0}%</p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">Operating Expenses (30d)</p>
              <p className="text-xl font-bold mt-1 text-amber-500">{cur}{Number(kpis?.operating_expenses ?? 0).toFixed(2)}</p>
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
                      : 'bg-card'
                  }`}
                >
                  <p className="font-semibold">{ins.title}</p>
                  <p className="text-muted-foreground">{ins.detail}</p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-lg border bg-card p-4">
              <h2 className="font-semibold text-sm mb-3">Revenue & Gross Profit Trend (30 Days)</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} domain={[0, 'auto']} />
                    <Tooltip />
                    <Legend />
                    <Area type="monotone" dataKey="revenue" name={`Revenue (${cur})`} stroke="#2563eb" fill="#2563eb" fillOpacity={0.2} />
                    <Area type="monotone" dataKey="gross_profit" name={`Gross Profit (${cur})`} stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-4">
              <h2 className="font-semibold text-sm mb-3">Gross Profit Margin Trend (%)</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={revChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} />
                    <Tooltip />
                    <Line type="monotone" dataKey="margin_pct" name="Margin (%)" stroke="#8b5cf6" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-4">
              <h2 className="font-semibold text-sm mb-3">Revenue by Category ({cur})</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={catData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                      {catData.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-4">
              <h2 className="font-semibold text-sm mb-3">Top Products by Revenue ({cur})</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topProdData} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="revenue" name={`Revenue (${cur})`} fill="#2563eb" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <h2 className="font-semibold text-sm mb-3">Revenue Split-Up: COGS, Expenses & Net Profit ({cur})</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={perf?.cost_split || []}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={3}
                    >
                      {(perf?.cost_split || []).map((entry: any, i: number) => (
                        <Cell
                          key={i}
                          fill={
                            entry.name === 'Net Operating Profit'
                              ? 'var(--chart-profit)'
                              : entry.name === 'COGS (Product Cost)'
                              ? 'var(--chart-revenue)'
                              : PIE_COLORS[(i + 2) % PIE_COLORS.length]
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-4">
              <h2 className="font-semibold text-sm mb-3">Operating Expense Breakdown ({cur})</h2>
              {(perf?.expense_breakdown || []).length === 0 ? (
                <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
                  No operating expenses recorded in this period.
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={perf.expense_breakdown}
                        dataKey="amount"
                        nameKey="category"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={3}
                      >
                        {perf.expense_breakdown.map((_: any, i: number) => (
                          <Cell key={i} fill={PIE_COLORS[(i + 2) % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <h2 className="font-semibold text-sm mb-3">Purchases vs Sales ({cur})</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pvsData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 'auto']} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="sales" name={`Sales (${cur})`} fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="purchases" name={`Purchases (${cur})`} fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-lg border bg-card p-4">
              <h2 className="font-semibold text-sm mb-3">Stock Health Distribution</h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={healthCounts} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                      {healthCounts.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry.name === 'Healthy' ? '#10b981' : entry.name === 'Low Stock' ? '#f59e0b' : '#ef4444'}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-4">
              <h2 className="font-semibold text-sm mb-3">Inventory Valuation by Product ({cur})</h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={invItems} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="valuation" name={`Valuation (${cur})`} fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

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
                  {invItems.map((it: any) => (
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
        </div>
      )}

      {tab === 'predictive' && (
        <div className="space-y-6">
          {forecast?.model_available && forecast?.totals && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-lg border bg-card p-4">
                <p className="text-xs text-muted-foreground">Projected Revenue (7d)</p>
                <p className="text-xl font-bold mt-1 text-blue-500">{cur}{Number(forecast.totals.projected_revenue_7d).toLocaleString()}</p>
              </div>
              <div className="rounded-lg border bg-card p-4">
                <p className="text-xs text-muted-foreground">Projected Gross Profit (7d)</p>
                <p className="text-xl font-bold mt-1 text-emerald-500">{cur}{Number(forecast.totals.projected_profit_7d).toLocaleString()}</p>
              </div>
              <div className="rounded-lg border bg-card p-4">
                <p className="text-xs text-muted-foreground">Projected Revenue (30d)</p>
                <p className="text-xl font-bold mt-1 text-blue-500">{cur}{Number(forecast.totals.projected_revenue_30d).toLocaleString()}</p>
              </div>
              <div className="rounded-lg border bg-card p-4">
                <p className="text-xs text-muted-foreground">Projected Gross Profit (30d)</p>
                <p className="text-xl font-bold mt-1 text-emerald-500">{cur}{Number(forecast.totals.projected_profit_30d).toLocaleString()}</p>
              </div>
            </div>
          )}

          {forecast?.model_available && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-lg border bg-card p-4">
                <h2 className="font-semibold text-sm mb-3">Predicted Demand (7-Day vs 30-Day Units)</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={forecast.predictions} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="product_name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="predicted_next_7_days" name="Next 7 Days (Units)" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="predicted_next_30_days" name="Next 30 Days (Units)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-lg border bg-card p-4">
                <h2 className="font-semibold text-sm mb-3">30-Day Projected Revenue vs Gross Profit ({cur})</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={forecast.predictions} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="product_name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="projected_revenue_30d" name={`Projected Revenue (${cur})`} fill="#2563eb" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="projected_profit_30d" name={`Projected Profit (${cur})`} fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-lg border bg-card p-4">
                <h2 className="font-semibold text-sm mb-3">30-Day Projected Revenue Share by Product ({cur})</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={forecast.predictions}
                        dataKey="projected_revenue_30d"
                        nameKey="product_name"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={3}
                      >
                        {forecast.predictions.map((_: any, i: number) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-lg border bg-card p-4">
                <h2 className="font-semibold text-sm mb-3">7-Day Projected Revenue vs Gross Profit ({cur})</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={forecast.predictions} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="product_name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="projected_revenue_7d" name={`7-Day Revenue (${cur})`} fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="projected_profit_7d" name={`7-Day Profit (${cur})`} fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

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
