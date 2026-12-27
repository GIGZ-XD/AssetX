import { useQuery } from '@tanstack/react-query';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Package, DollarSign, AlertTriangle, ShoppingBag } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { DashboardSummary, ProductPerformanceItem, RevenuePoint } from '@/types';

export default function Dashboard() {
  const { business } = useAuth();
  const cur = business?.currency_symbol || '$';

  const { data: summary, isLoading } = useQuery<DashboardSummary>({
    queryKey: ['dashboard-summary'],
    queryFn: async () => (await api.get('/analytics/dashboard')).data,
  });

  const { data: revenueSeries = [] } = useQuery<RevenuePoint[]>({
    queryKey: ['revenue-series'],
    queryFn: async () => (await api.get('/analytics/revenue?days=30')).data,
  });

  const chartData = revenueSeries.map((r) => ({
    ...r,
    revenue: Number(r.revenue),
  }));

  const { data: topProducts = [] } = useQuery<ProductPerformanceItem[]>({
    queryKey: ['top-products'],
    queryFn: async () => (await api.get('/analytics/top-products?limit=5')).data,
  });

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading dashboard...</div>;
  }

  const cards = [
    {
      label: 'Total Products',
      value: summary?.total_products ?? 0,
      sub: `${summary?.total_stock_quantity ?? 0} units in stock`,
      icon: Package,
    },
    {
      label: 'Inventory Valuation',
      value: `${cur}${Number(summary?.total_inventory_valuation ?? 0).toFixed(2)}`,
      sub: 'Based on purchase cost',
      icon: DollarSign,
    },
    {
      label: 'Total Revenue',
      value: `${cur}${Number(summary?.total_revenue ?? 0).toFixed(2)}`,
      sub: `Today: ${cur}${Number(summary?.today_revenue ?? 0).toFixed(2)}`,
      icon: ShoppingBag,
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Real-time overview of your local inventory and sales</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">{c.label}</span>
              <c.icon className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="mt-2 text-2xl font-bold">{c.value}</div>
            <p className="mt-1 text-xs text-muted-foreground">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border bg-card p-4 shadow-sm">
          <h2 className="text-base font-semibold mb-4">Revenue Trend (Last 30 Days)</h2>
          {revenueSeries.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
              No completed sales yet. Complete a sale in Billing / POS to see revenue trends.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 12, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} domain={[0, 'auto']} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#2563eb"
                    fill="#3b82f6"
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <h2 className="text-base font-semibold mb-4">Top Selling Products</h2>
          {topProducts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No product sales recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {topProducts.map((p) => (
                <div key={p.product_id} className="flex items-center justify-between text-sm border-b pb-2 last:border-0">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{p.name}</p>
                    <p className="text-xs text-muted-foreground">SKU: {p.sku} · Stock: {p.current_stock}</p>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <p className="font-semibold">{p.total_sold} sold</p>
                    <p className="text-xs text-muted-foreground">{cur}{Number(p.total_revenue).toFixed(2)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
