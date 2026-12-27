import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { DollarSign, TrendingUp, ShoppingBag, Receipt, AlertTriangle, Info } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type {
  CategorySalesItem,
  DashboardSummary,
  ProductPerformanceItem,
  PurchaseVsSalesPoint,
  RevenuePoint,
  StockMovementPoint,
} from '@/types';

type PresetRange = '7d' | '30d' | '90d' | 'custom';

function toIsoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export default function Dashboard() {
  const { business } = useAuth();
  const bizId = business?.id ?? 0;
  const cur = business?.currency_symbol || '$';

  const [preset, setPreset] = useState<PresetRange>('30d');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toIsoDate(d);
  });
  const [customEnd, setCustomEnd] = useState(() => toIsoDate(new Date()));
  const [topMetric, setTopMetric] = useState<'units' | 'revenue'>('units');

  const { startIso, endIso } = useMemo(() => {
    const end = preset === 'custom' ? new Date(`${customEnd}T23:59:59Z`) : new Date();
    const start =
      preset === 'custom'
        ? new Date(`${customStart}T00:00:00Z`)
        : (() => {
            const d = new Date(end);
            const days = preset === '7d' ? 7 : preset === '90d' ? 90 : 30;
            d.setDate(d.getDate() - days);
            return d;
          })();
    return { startIso: start.toISOString(), endIso: end.toISOString() };
  }, [preset, customStart, customEnd]);

  const params = { start_date: startIso, end_date: endIso };

  const { data: summary, isLoading } = useQuery<DashboardSummary>({
    queryKey: ['dashboard-summary', bizId, startIso, endIso],
    queryFn: async () => (await api.get('/analytics/dashboard', { params })).data,
  });

  const { data: revenueSeries = [] } = useQuery<RevenuePoint[]>({
    queryKey: ['revenue-series', bizId, startIso, endIso],
    queryFn: async () => (await api.get('/analytics/revenue', { params })).data,
  });

  const { data: categorySales = [] } = useQuery<CategorySalesItem[]>({
    queryKey: ['sales-by-category', bizId, startIso, endIso],
    queryFn: async () => (await api.get('/analytics/sales-by-category', { params })).data,
  });

  const { data: topProducts = [] } = useQuery<ProductPerformanceItem[]>({
    queryKey: ['top-products', bizId, startIso, endIso],
    queryFn: async () => (await api.get('/analytics/top-products', { params: { ...params, limit: 8 } })).data,
  });

  const { data: stockMovements = [] } = useQuery<StockMovementPoint[]>({
    queryKey: ['stock-movements-series', bizId, startIso, endIso],
    queryFn: async () => (await api.get('/analytics/stock-movements', { params })).data,
  });

  const { data: purchasesVsSales = [] } = useQuery<PurchaseVsSalesPoint[]>({
    queryKey: ['purchases-vs-sales', bizId, startIso, endIso],
    queryFn: async () => (await api.get('/analytics/purchases-vs-sales', { params })).data,
  });

  const revChartData = revenueSeries.map((r) => ({
    ...r,
    revenue: Number(r.revenue),
    gross_profit: Number(r.gross_profit),
  }));

  const catChartData = categorySales.map((c) => ({
    ...c,
    revenue: Number(c.revenue),
  }));

  const topChartData = topProducts.map((p) => ({
    ...p,
    total_revenue: Number(p.total_revenue),
  }));

  const pvsChartData = purchasesVsSales.map((p) => ({
    ...p,
    sales_revenue: Number(p.sales_revenue),
    purchase_spending: Number(p.purchase_spending),
  }));

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading dashboard...</div>;
  }

  const cards = [
    {
      label: 'Revenue',
      value: `${cur}${Number(summary?.total_revenue ?? 0).toFixed(2)}`,
      sub: `Today: ${cur}${Number(summary?.today_revenue ?? 0).toFixed(2)}`,
      icon: DollarSign,
    },
    {
      label: 'Gross Profit (Est.)',
      value: `${cur}${Number(summary?.gross_profit ?? 0).toFixed(2)}`,
      sub: 'Based on current product cost',
      icon: TrendingUp,
    },
    {
      label: 'Order Count',
      value: summary?.total_sales_count ?? 0,
      sub: `${summary?.total_products ?? 0} active products`,
      icon: ShoppingBag,
    },
    {
      label: 'Avg Order Value',
      value: `${cur}${Number(summary?.average_order_value ?? 0).toFixed(2)}`,
      sub: `Valuation: ${cur}${Number(summary?.total_inventory_valuation ?? 0).toFixed(2)}`,
      icon: Receipt,
    },
    {
      label: 'Low / Out of Stock',
      value: `${summary?.low_stock_count ?? 0} / ${summary?.out_of_stock_count ?? 0}`,
      sub: 'Items needing attention',
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {business?.name || 'Business'} — Real-time analytics & inventory health
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['7d', '30d', '90d', 'custom'] as PresetRange[]).map((r) => (
            <button
              key={r}
              onClick={() => setPreset(r)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium border ${
                preset === r ? 'bg-primary text-primary-foreground border-primary' : 'bg-card hover:bg-accent'
              }`}
            >
              {r === '7d' ? 'Last 7 Days' : r === '30d' ? 'Last 30 Days' : r === '90d' ? 'Last 90 Days' : 'Custom'}
            </button>
          ))}
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-md border bg-card px-2 py-1"
              />
              <span>to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-md border bg-card px-2 py-1"
              />
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{c.label}</span>
              <c.icon className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="mt-2 text-xl font-bold">{c.value}</div>
            <p className="mt-1 text-[11px] text-muted-foreground">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Revenue & Gross Profit Trend */}
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <h2 className="text-base font-semibold mb-1">Revenue & Gross Profit Trend ({cur})</h2>
          <p className="text-xs text-muted-foreground mb-3">
            Gross profit is estimated from current product purchase cost.
          </p>
          {revChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
              No completed sales in selected period.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={revChartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 'auto']} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="revenue" name={`Revenue (${cur})`} stroke="var(--chart-revenue)" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="gross_profit" name={`Gross Profit (${cur})`} stroke="var(--chart-profit)" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Sales by Category */}
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <h2 className="text-base font-semibold mb-1">Sales by Category ({cur})</h2>
          <p className="text-xs text-muted-foreground mb-3">Revenue breakdown across product categories</p>
          {catChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
              No category sales in selected period.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={catChartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 'auto']} />
                  <Tooltip />
                  <Bar dataKey="revenue" name={`Revenue (${cur})`} fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 3. Top-Selling Products */}
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold">Top-Selling Products</h2>
              <p className="text-xs text-muted-foreground">Ranked by units sold or revenue</p>
            </div>
            <div className="flex rounded-md border bg-background p-0.5 text-xs">
              <button
                onClick={() => setTopMetric('units')}
                className={`px-2.5 py-1 rounded ${topMetric === 'units' ? 'bg-primary text-primary-foreground' : ''}`}
              >
                Units
              </button>
              <button
                onClick={() => setTopMetric('revenue')}
                className={`px-2.5 py-1 rounded ${topMetric === 'revenue' ? 'bg-primary text-primary-foreground' : ''}`}
              >
                Revenue ({cur})
              </button>
            </div>
          </div>
          {topChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
              No product sales in selected period.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topChartData} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey={topMetric === 'units' ? 'total_sold' : 'total_revenue'}
                    name={topMetric === 'units' ? 'Units Sold' : `Revenue (${cur})`}
                    fill="var(--chart-forecast)"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4. Stock Movement */}
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <h2 className="text-base font-semibold mb-1">Stock Movement (Units)</h2>
          <p className="text-xs text-muted-foreground mb-3">Daily inventory additions vs reductions</p>
          {stockMovements.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
              No stock movements in selected period.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stockMovements} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="additions" name="Additions (+)" fill="var(--chart-profit)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="reductions" name="Reductions (-)" fill="var(--chart-danger)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 5. Purchases vs Sales */}
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <h2 className="text-base font-semibold mb-1">Purchases vs Sales ({cur})</h2>
          <p className="text-xs text-muted-foreground mb-3">
            Cash outflow on purchases compared to completed sales revenue
          </p>
          {pvsChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
              No purchase or sales activity in selected period.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pvsChartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 'auto']} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="sales_revenue" name={`Sales Revenue (${cur})`} fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="purchase_spending" name={`Purchase Spending (${cur})`} fill="var(--chart-expense)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 6. Forecast vs Actual Demand */}
        <div className="rounded-lg border bg-card p-4 shadow-sm flex flex-col justify-center">
          <div className="flex items-start gap-3 p-4 rounded-md bg-muted/50 border">
            <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <h2 className="font-semibold">Forecast vs Actual Demand</h2>
              <p className="text-xs text-muted-foreground">
                Point-in-time historical forecast snapshots are not yet persisted in SQLite, so past predicted-vs-actual accuracy is not fabricated here. Use the <strong>Edge AI Insights</strong> page to view live 1/7/30-day demand forecasts and validation RMSE/MAE.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
