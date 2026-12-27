import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
  ReferenceLine,
} from 'recharts';
import { Calendar } from 'lucide-react';
import { api } from '@/services/api';
import type { BusinessPerformanceResponse, DatePreset } from '@/types/insights';
import { formatCurrency, formatPct } from '@/utils/format';
import { MetricCard } from './MetricCard';
import { ChartContainer } from './ChartContainer';
import { EmptyChartState } from './EmptyChartState';

interface Props {
  bizId: number;
  currencySymbol: string;
}

const PIE_COLORS = [
  'var(--chart-revenue)',
  'var(--chart-profit)',
  'var(--chart-expense)',
  'var(--chart-forecast)',
  'var(--chart-danger)',
  '#83B9BE',
];

function computeRange(preset: DatePreset, customStart: string, customEnd: string) {
  const end = new Date();
  const start = new Date();
  if (preset === 'today') {
    start.setHours(0, 0, 0, 0);
  } else if (preset === '7d') {
    start.setDate(end.getDate() - 7);
  } else if (preset === '30d') {
    start.setDate(end.getDate() - 30);
  } else if (preset === '90d') {
    start.setDate(end.getDate() - 90);
  } else if (preset === '6m') {
    start.setMonth(end.getMonth() - 6);
  } else if (preset === '12m') {
    start.setFullYear(end.getFullYear() - 1);
  } else if (preset === 'custom' && customStart && customEnd) {
    return {
      startIso: new Date(`${customStart}T00:00:00`).toISOString(),
      endIso: new Date(`${customEnd}T23:59:59`).toISOString(),
    };
  }
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export function BusinessPerformance({ bizId, currencySymbol }: Props) {
  const [preset, setPreset] = useState<DatePreset>('30d');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const { startIso, endIso } = useMemo(
    () => computeRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const qs = `start_date=${encodeURIComponent(startIso)}&end_date=${encodeURIComponent(endIso)}`;

  const { data: perf, isLoading, isError } = useQuery<BusinessPerformanceResponse>({
    queryKey: ['insights-performance', bizId, preset, customStart, customEnd],
    queryFn: async () => (await api.get(`/insights/performance?${qs}`)).data,
    enabled: bizId > 0,
  });

  const { data: revenueSeries = [] } = useQuery<any[]>({
    queryKey: ['insights-revenue-series', bizId, preset, customStart, customEnd],
    queryFn: async () => (await api.get(`/analytics/revenue?${qs}`)).data,
    enabled: bizId > 0,
  });

  const { data: categorySales = [] } = useQuery<any[]>({
    queryKey: ['insights-category-sales', bizId, preset, customStart, customEnd],
    queryFn: async () => (await api.get(`/analytics/sales-by-category?${qs}`)).data,
    enabled: bizId > 0,
  });

  const kpis = perf?.kpis;

  const revGrowthSeries = useMemo(() => {
    const prev = perf?.prev_series || [];
    const maxLen = Math.max(revenueSeries.length, prev.length);
    const rows = [];
    for (let i = 0; i < maxLen; i++) {
      const currPt = revenueSeries[i];
      const prevPt = prev[i];
      rows.push({
        label: currPt?.date || `Day ${i + 1}`,
        current_revenue: currPt ? Number(currPt.revenue) : 0,
        previous_revenue: prevPt ? Number(prevPt.revenue) : 0,
        gross_profit: currPt ? Number(currPt.gross_profit) : 0,
        margin_pct:
          currPt && Number(currPt.revenue) > 0
            ? Number(((Number(currPt.gross_profit) / Number(currPt.revenue)) * 100).toFixed(1))
            : 0,
      });
    }
    return rows;
  }, [revenueSeries, perf?.prev_series]);

  const revVsExpSeries = useMemo(() => {
    const expMap = new Map((perf?.expense_daily || []).map((e) => [e.date, Number(e.amount)]));
    const allDates = Array.from(
      new Set([...revenueSeries.map((r) => r.date), ...Array.from(expMap.keys())])
    ).sort();
    const revMap = new Map(revenueSeries.map((r) => [r.date, Number(r.revenue)]));
    return allDates.map((d) => ({
      date: d,
      revenue: revMap.get(d) ?? 0,
      expenses: expMap.get(d) ?? 0,
    }));
  }, [revenueSeries, perf?.expense_daily]);

  const gpVsNetSeries = useMemo(() => {
    if (!kpis) return [];
    return [
      {
        period: 'Previous Period',
        gross_profit: kpis.prev_gross_profit,
        net_operating_profit: Number((kpis.prev_gross_profit - kpis.prev_operating_expenses).toFixed(2)),
      },
      {
        period: 'Current Period',
        gross_profit: kpis.gross_profit,
        net_operating_profit: kpis.net_operating_profit,
      },
    ];
  }, [kpis]);

  const compositionData = useMemo(() => {
    if (!kpis) return [];
    const items = [
      { name: 'COGS (Product Cost)', value: Math.max(0, kpis.cogs) },
      { name: 'Operating Expenses', value: Math.max(0, kpis.operating_expenses) },
    ];
    if (kpis.net_operating_profit > 0) {
      items.push({ name: 'Net Operating Profit', value: kpis.net_operating_profit });
    }
    return items.filter((i) => i.value > 0);
  }, [kpis]);

  const catData = categorySales.map((c) => ({ name: c.category, value: Number(c.revenue) }));
  const prodProfit = perf?.product_profitability || [];
  const monthlyData = perf?.monthly_revenue || [];

  const presets: { id: DatePreset; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: '7d', label: '7 Days' },
    { id: '30d', label: '30 Days' },
    { id: '90d', label: '90 Days' },
    { id: '6m', label: '6 Months' },
    { id: '12m', label: '12 Months' },
    { id: 'custom', label: 'Custom' },
  ];

  return (
    <div className="space-y-6">
      {/* Date Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Calendar className="h-4 w-4" />
          <span>Analysis Period</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => setPreset(p.id)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                preset === p.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted/50 text-muted-foreground hover:text-foreground'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-md border bg-background px-2 py-1 text-xs"
            />
            <span className="text-muted-foreground">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-md border bg-background px-2 py-1 text-xs"
            />
          </div>
        )}
      </div>

      {isLoading && (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Loading business performance analytics...
        </div>
      )}

      {isError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          Failed to load business performance metrics.
        </div>
      )}

      {kpis && (
        <>
          {/* 9 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            <MetricCard
              label="Total Revenue"
              value={formatCurrency(kpis.revenue, currencySymbol)}
              subtext={`Prev: ${formatCurrency(kpis.prev_revenue, currencySymbol)}`}
              delta={kpis.revenue_growth_pct}
            />
            <MetricCard
              label="Gross Profit"
              value={formatCurrency(kpis.gross_profit, currencySymbol)}
              tone={kpis.gross_profit >= 0 ? 'positive' : 'danger'}
              subtext={`Prev: ${formatCurrency(kpis.prev_gross_profit, currencySymbol)}`}
              delta={kpis.profit_growth_pct}
            />
            <MetricCard
              label="Net Operating Profit"
              value={formatCurrency(kpis.net_operating_profit, currencySymbol)}
              tone={kpis.net_operating_profit >= 0 ? 'positive' : 'danger'}
              subtext="Gross Profit − Expenses"
              delta={kpis.net_profit_growth_pct}
            />
            <MetricCard
              label="Gross Margin"
              value={kpis.revenue > 0 ? formatPct(kpis.gross_profit_margin_pct) : 'Unavailable'}
              tone={kpis.gross_profit_margin_pct >= 0 ? 'default' : 'danger'}
              subtext={`COGS: ${formatCurrency(kpis.cogs, currencySymbol)}`}
            />
            <MetricCard
              label="Operating Margin"
              value={kpis.revenue > 0 ? formatPct(kpis.operating_margin_pct) : 'Unavailable'}
              tone={kpis.operating_margin_pct >= 0 ? 'default' : 'danger'}
              subtext={`${kpis.total_orders} orders`}
            />
            <MetricCard
              label="Operating Expenses"
              value={formatCurrency(kpis.operating_expenses, currencySymbol)}
              tone="warning"
              subtext={`Prev: ${formatCurrency(kpis.prev_operating_expenses, currencySymbol)}`}
            />
            <MetricCard
              label="Average Order Value"
              value={formatCurrency(kpis.average_order_value, currencySymbol)}
              subtext={`${kpis.total_orders} completed orders`}
            />
            <MetricCard
              label="Revenue Growth"
              value={kpis.revenue_growth_pct !== null ? formatPct(kpis.revenue_growth_pct) : 'Unavailable'}
              tone={
                kpis.revenue_growth_pct === null
                  ? 'default'
                  : kpis.revenue_growth_pct >= 0
                  ? 'positive'
                  : 'danger'
              }
              subtext="vs previous equivalent period"
            />
            <MetricCard
              label="Profit Growth"
              value={kpis.profit_growth_pct !== null ? formatPct(kpis.profit_growth_pct) : 'Unavailable'}
              tone={
                kpis.profit_growth_pct === null
                  ? 'default'
                  : kpis.profit_growth_pct >= 0
                  ? 'positive'
                  : 'danger'
              }
              subtext="Gross profit vs previous period"
            />
          </div>

          {/* Deterministic Insights */}
          {perf?.insights && perf.insights.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {perf.insights.map((ins, i) => (
                <div key={i} className="rounded-lg border bg-card p-3">
                  <p className="text-xs font-semibold text-foreground">{ins.title}</p>
                  <p className="text-xs text-muted-foreground mt-1">{ins.detail}</p>
                </div>
              ))}
            </div>
          )}

          {/* Charts A & B */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer
              title="Revenue Growth vs Previous Period"
              subtitle={`Current vs immediately preceding equivalent period (${currencySymbol})`}
            >
              {revGrowthSeries.length === 0 ? (
                <EmptyChartState message="No revenue observations in the selected date range." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revGrowthSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="current_revenue"
                      name="Current Revenue"
                      stroke="var(--chart-revenue)"
                      fill="var(--chart-revenue)"
                      fillOpacity={0.2}
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="previous_revenue"
                      name="Previous Period"
                      stroke="var(--chart-expense)"
                      strokeDasharray="4 4"
                      dot={false}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </ChartContainer>

            <ChartContainer
              title="Gross Profit vs Net Operating Profit"
              subtitle="Comparison across current and preceding period"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={gpVsNetSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <ReferenceLine y={0} stroke="var(--chart-grid)" />
                  <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                  <Legend />
                  <Bar dataKey="gross_profit" name="Gross Profit" fill="var(--chart-profit)" radius={[4, 4, 0, 0]} />
                  <Bar
                    dataKey="net_operating_profit"
                    name="Net Operating Profit"
                    fill="var(--chart-revenue)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          {/* Charts C & D */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer
              title="Revenue Composition"
              subtitle={
                kpis.net_operating_profit < 0
                  ? `Operating Loss: ${formatCurrency(kpis.net_operating_profit, currencySymbol)} (expenses exceed gross profit)`
                  : 'COGS, operating expenses, and net operating profit'
              }
            >
              {compositionData.length === 0 ? (
                <EmptyChartState message="No revenue or cost activity recorded for this period." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={compositionData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={2}
                    >
                      {compositionData.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </ChartContainer>

            <ChartContainer
              title="Revenue vs Operating Expenses"
              subtitle="Daily completed sales revenue against non-voided operating expenses"
            >
              {revVsExpSeries.length === 0 ? (
                <EmptyChartState message="No sales or expenses recorded in this period." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revVsExpSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                    <Legend />
                    <Bar dataKey="revenue" name="Revenue" fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Operating Expenses" fill="var(--chart-danger)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartContainer>
          </div>

          {/* Charts E & F */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Profit Margin Trend (%)" subtitle="Daily gross profit margin percentage">
              {revGrowthSeries.length === 0 ? (
                <EmptyChartState message="No sales data to compute margin trend." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={revGrowthSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} unit="%" />
                    <ReferenceLine y={0} stroke="var(--chart-grid)" />
                    <Tooltip formatter={(v: number) => `${v}%`} />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="margin_pct"
                      name="Gross Margin %"
                      stroke="var(--chart-forecast)"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </ChartContainer>

            <ChartContainer
              title="Product-Wise Profitability"
              subtitle="Revenue, COGS, and gross profit by product"
            >
              {prodProfit.length === 0 ? (
                <EmptyChartState message="No product sales in the selected period." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={prodProfit.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                    <Legend />
                    <Bar dataKey="gross_profit" name="Gross Profit" fill="var(--chart-profit)" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="cogs" name="COGS" fill="var(--chart-expense)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartContainer>
          </div>

          {/* Charts G & H */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Category-Wise Revenue" subtitle="Completed sales grouped by product category">
              {catData.length === 0 ? (
                <EmptyChartState message="No categorized sales in the selected period." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={catData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={2}
                    >
                      {catData.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </ChartContainer>

            <ChartContainer title="Monthly Revenue Comparison" subtitle="Last 12 months revenue and gross profit">
              {monthlyData.length === 0 ? (
                <EmptyChartState message="No monthly revenue history recorded yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                    <Legend />
                    <Bar dataKey="revenue" name="Revenue" fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="gross_profit" name="Gross Profit" fill="var(--chart-profit)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartContainer>
          </div>
        </>
      )}
    </div>
  );
}
