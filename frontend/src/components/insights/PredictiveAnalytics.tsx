import { useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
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
import { Sparkles, Info } from 'lucide-react';
import { useForecasts } from '@/hooks/useForecasts';
import { formatAlgorithmName, formatCurrency, formatNumber } from '@/utils/format';
import { MetricCard } from './MetricCard';
import { ChartContainer } from './ChartContainer';
import { EmptyChartState } from './EmptyChartState';
import { ForecastChart, type CombinedDemandPoint } from './ForecastChart';

interface Props {
  bizId: number;
  currencySymbol: string;
}

const HORIZONS = [1, 7, 14, 30] as const;
const PIE_COLORS = [
  'var(--chart-revenue)',
  'var(--chart-profit)',
  'var(--chart-forecast)',
  'var(--chart-expense)',
  'var(--chart-danger)',
  '#83B9BE',
];

export function PredictiveAnalytics({ bizId, currencySymbol }: Props) {
  const [horizonDays, setHorizonDays] = useState<number>(7);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedProductId, setSelectedProductId] = useState<string>('all');

  const {
    forecastQuery,
    historicalQuery,
    sufficiencyQuery,
    recommendationsQuery,
    productsQuery,
    categoriesQuery,
  } = useForecasts(bizId, horizonDays, true);

  const forecast = forecastQuery.data;
  const histSeries = historicalQuery.data?.series || [];
  const sufficiency = sufficiencyQuery.data;
  const recs = recommendationsQuery.data || [];
  const products = productsQuery.data || [];
  const categories = categoriesQuery.data || [];

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const recMap = useMemo(() => new Map(recs.map((r) => [r.product_id, r])), [recs]);

  const filteredPredictions = useMemo(() => {
    const preds = forecast?.predictions || [];
    return preds.filter((p) => {
      const prodObj = productMap.get(p.product_id);
      if (selectedCategoryId !== 'all') {
        if (!prodObj || String(prodObj.category_id ?? '') !== selectedCategoryId) return false;
      }
      if (selectedProductId !== 'all' && String(p.product_id) !== selectedProductId) {
        return false;
      }
      return true;
    });
  }, [forecast?.predictions, productMap, selectedCategoryId, selectedProductId]);

  const kpis = useMemo(() => {
    let units = 0;
    let rev = 0;
    let cogs = 0;
    let profit = 0;
    let stockoutRisk = 0;
    let replenishCost = 0;

    for (const p of filteredPredictions) {
      const prodObj = productMap.get(p.product_id);
      const unitPrice = prodObj ? Number(prodObj.selling_price) : 0;
      const unitCost = prodObj ? Number(prodObj.purchase_price) : 0;
      const slice = (p.daily_schedule || []).slice(0, horizonDays);
      const hUnits = slice.reduce((s, d) => s + Number(d.predicted_quantity || 0), 0);

      units += hUnits;
      if (horizonDays === 7) {
        rev += p.projected_revenue_7d;
        cogs += p.projected_cogs_7d;
        profit += p.projected_profit_7d;
      } else if (horizonDays === 14) {
        rev += p.projected_revenue_14d;
        cogs += p.projected_cogs_14d;
        profit += p.projected_profit_14d;
      } else if (horizonDays === 30) {
        rev += p.projected_revenue_30d;
        cogs += p.projected_cogs_30d;
        profit += p.projected_profit_30d;
      } else {
        rev += hUnits * unitPrice;
        cogs += hUnits * unitCost;
        profit += hUnits * (unitPrice - unitCost);
      }

      const rec = recMap.get(p.product_id);
      if (rec) {
        if (rec.recommendation === 'Restock immediately' || rec.recommendation === 'Restock soon') {
          stockoutRisk += 1;
        }
        replenishCost += rec.estimated_purchase_cost || 0;
      }
    }

    return {
      units: Number(units.toFixed(2)),
      rev: Number(rev.toFixed(2)),
      cogs: Number(cogs.toFixed(2)),
      profit: Number(profit.toFixed(2)),
      stockoutRisk,
      replenishCost: Number(replenishCost.toFixed(2)),
    };
  }, [filteredPredictions, horizonDays, productMap, recMap]);

  const todayStr = new Date().toISOString().slice(0, 10);

  // Chart A: Historical vs Future Demand
  const combinedDemandData: CombinedDemandPoint[] = useMemo(() => {
    const allowedIds = new Set(filteredPredictions.map((p) => p.product_id));
    const histMap = new Map<string, number>();
    for (const h of histSeries) {
      if (allowedIds.size > 0 && !allowedIds.has(h.product_id)) continue;
      if (selectedProductId !== 'all' && String(h.product_id) !== selectedProductId) continue;
      histMap.set(h.date, (histMap.get(h.date) || 0) + Number(h.quantity));
    }

    const futMap = new Map<string, number>();
    for (const p of filteredPredictions) {
      for (const pt of (p.daily_schedule || []).slice(0, horizonDays)) {
        futMap.set(pt.date, (futMap.get(pt.date) || 0) + Number(pt.predicted_quantity));
      }
    }

    const allDates = Array.from(new Set([...histMap.keys(), ...futMap.keys()])).sort();
    return allDates.map((d) => ({
      date: d,
      actual: histMap.has(d) ? Number((histMap.get(d) ?? 0).toFixed(2)) : null,
      forecast: futMap.has(d) ? Number((futMap.get(d) ?? 0).toFixed(2)) : null,
    }));
  }, [histSeries, filteredPredictions, horizonDays, selectedProductId]);

  // Charts B & C: Daily Projected Revenue & Gross Profit Trend
  const dailyFinancialForecast = useMemo(() => {
    const map = new Map<string, { date: string; revenue: number; profit: number; cogs: number }>();
    for (const p of filteredPredictions) {
      const prodObj = productMap.get(p.product_id);
      const price = prodObj ? Number(prodObj.selling_price) : 0;
      const cost = prodObj ? Number(prodObj.purchase_price) : 0;
      for (const pt of (p.daily_schedule || []).slice(0, horizonDays)) {
        const cur = map.get(pt.date) || { date: pt.date, revenue: 0, profit: 0, cogs: 0 };
        const q = Number(pt.predicted_quantity);
        cur.revenue = Number((cur.revenue + q * price).toFixed(2));
        cur.cogs = Number((cur.cogs + q * cost).toFixed(2));
        cur.profit = Number((cur.profit + q * (price - cost)).toFixed(2));
        map.set(pt.date, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredPredictions, horizonDays, productMap]);

  // Charts D & E: Product demand & revenue contribution
  const productComparisonData = useMemo(() => {
    return filteredPredictions
      .map((p) => {
        const prodObj = productMap.get(p.product_id);
        const price = prodObj ? Number(prodObj.selling_price) : 0;
        const hUnits = (p.daily_schedule || [])
          .slice(0, horizonDays)
          .reduce((s, d) => s + Number(d.predicted_quantity), 0);
        return {
          name: p.product_name,
          units: Number(hUnits.toFixed(2)),
          revenue: Number((hUnits * price).toFixed(2)),
        };
      })
      .sort((a, b) => b.units - a.units);
  }, [filteredPredictions, horizonDays, productMap]);

  // Chart F: Projected Inventory Depletion
  const depletionTarget = useMemo(() => {
    if (selectedProductId !== 'all') {
      return filteredPredictions.find((p) => String(p.product_id) === selectedProductId) || null;
    }
    return filteredPredictions[0] || null;
  }, [filteredPredictions, selectedProductId]);

  const depletionSeries = useMemo(() => {
    if (!depletionTarget) return [];
    const rec = recMap.get(depletionTarget.product_id);
    const pending = rec ? rec.pending_purchase_qty : 0;
    let remaining = depletionTarget.current_stock + pending;
    return (depletionTarget.daily_schedule || []).slice(0, horizonDays).map((pt) => {
      remaining = Number((remaining - Number(pt.predicted_quantity)).toFixed(2));
      return {
        date: pt.date,
        projected_stock: remaining,
        min_threshold: rec ? rec.min_stock_threshold : 0,
      };
    });
  }, [depletionTarget, recMap, horizonDays]);

  const selectedProductLabel =
    selectedProductId === 'all'
      ? 'All Filtered Products'
      : productMap.get(Number(selectedProductId))?.name || 'Selected Product';

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Forecast Horizon:</span>
          {HORIZONS.map((h) => (
            <button
              key={h}
              onClick={() => setHorizonDays(h)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                horizonDays === h
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted/50 text-muted-foreground hover:text-foreground'
              }`}
            >
              {h} {h === 1 ? 'Day' : 'Days'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by category"
            value={selectedCategoryId}
            onChange={(e) => {
              setSelectedCategoryId(e.target.value);
              setSelectedProductId('all');
            }}
            className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Select product"
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Products</option>
            {products
              .filter(
                (p) =>
                  selectedCategoryId === 'all' || String(p.category_id ?? '') === selectedCategoryId
              )
              .map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>
      </div>

      {/* Assumptions & Data Sufficiency */}
      <div className="rounded-lg border bg-card p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Sparkles className="h-4 w-4 text-violet-500 dark:text-[#B09BD6]" />
          <span>
            {forecast?.model_available ? (
              <>
                Model: <strong className="text-foreground">{formatAlgorithmName(forecast.algorithm || '')}</strong>{' '}
                (v{forecast.model_version}) — Projections use recursive multi-step simulation. Historical lines show
                actual completed sales.
              </>
            ) : (
              forecast?.message || 'No trained model available for this business yet.'
            )}
          </span>
        </div>
        {sufficiency && (
          <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] text-muted-foreground">
            <Info className="h-3 w-3" />
            Data Tier: <strong className="text-foreground uppercase">{sufficiency.tier}</strong> ({sufficiency.distinct_dates} dates)
          </span>
        )}
      </div>

      {forecastQuery.isLoading ? (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Loading Edge AI demand projections...
        </div>
      ) : !forecast?.model_available ? (
        <EmptyChartState
          title="No trained Edge AI model for this business"
          message="Open the Model Performance tab and click 'Train / Retrain Models' once sufficient sales history exists."
        />
      ) : (
        <>
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            <MetricCard
              label={`Predicted Units (${horizonDays}d)`}
              value={formatNumber(kpis.units, 1)}
              tone="forecast"
              subtext="Projected demand"
            />
            <MetricCard
              label={`Projected Revenue (${horizonDays}d)`}
              value={formatCurrency(kpis.rev, currencySymbol)}
              subtext="Projection at current price"
            />
            <MetricCard
              label={`Projected COGS (${horizonDays}d)`}
              value={formatCurrency(kpis.cogs, currencySymbol)}
              tone="warning"
              subtext="Estimated unit cost"
            />
            <MetricCard
              label={`Projected Gross Profit (${horizonDays}d)`}
              value={formatCurrency(kpis.profit, currencySymbol)}
              tone={kpis.profit >= 0 ? 'positive' : 'danger'}
              subtext="Projected Revenue − COGS"
            />
            <MetricCard
              label="Products at Stockout Risk"
              value={String(kpis.stockoutRisk)}
              tone={kpis.stockoutRisk > 0 ? 'danger' : 'positive'}
              subtext="Below reorder point"
            />
            <MetricCard
              label="Est. Replenishment Cost"
              value={formatCurrency(kpis.replenishCost, currencySymbol)}
              subtext="Suggested restock budget"
            />
          </div>

          {/* Chart A: Historical vs Future Demand */}
          <ForecastChart
            data={combinedDemandData}
            todayDate={todayStr}
            productLabel={selectedProductLabel}
            horizonDays={horizonDays}
          />

          {/* Charts B & C */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer
              title={`Projected Revenue Trend (${horizonDays} Days)`}
              subtitle="Daily projected sales revenue (projection)"
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyFinancialForecast}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Projected Revenue"
                    stroke="var(--chart-revenue)"
                    fill="var(--chart-revenue)"
                    fillOpacity={0.2}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </ChartContainer>

            <ChartContainer
              title={`Projected Gross Profit Trend (${horizonDays} Days)`}
              subtitle="Daily projected gross profit (projection)"
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyFinancialForecast}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="profit"
                    name="Projected Gross Profit"
                    stroke="var(--chart-profit)"
                    fill="var(--chart-profit)"
                    fillOpacity={0.2}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          {/* Charts D & E */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer
              title={`Predicted Demand by Product (${horizonDays} Days)`}
              subtitle="Projected units sold per product"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={productComparisonData} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="units" name="Predicted Units" fill="var(--chart-forecast)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>

            <ChartContainer
              title={`Projected Revenue Contribution (${horizonDays} Days)`}
              subtitle="Share of projected revenue by product"
            >
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={productComparisonData.filter((d) => d.revenue > 0)}
                    dataKey="revenue"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={2}
                  >
                    {productComparisonData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          {/* Chart F: Projected Inventory Depletion */}
          <ChartContainer
            title={`Projected Inventory Depletion — ${depletionTarget?.product_name || 'Product'}`}
            subtitle="Expected stock trajectory including pending purchases minus predicted demand (negative values indicate stockout shortfall)"
          >
            {depletionSeries.length === 0 ? (
              <EmptyChartState message="Select a product to view projected inventory depletion." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={depletionSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <ReferenceLine y={0} stroke="var(--chart-danger)" strokeDasharray="3 3" />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="projected_stock"
                    name="Projected Remaining Stock"
                    stroke="var(--chart-revenue)"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="min_threshold"
                    name="Minimum Threshold"
                    stroke="var(--chart-expense)"
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </ChartContainer>
        </>
      )}
    </div>
  );
}
