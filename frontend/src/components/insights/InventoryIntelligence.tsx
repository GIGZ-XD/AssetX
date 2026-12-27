import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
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
import { Boxes, AlertTriangle, CheckCircle2, XCircle, ShoppingCart } from 'lucide-react';
import { api } from '@/services/api';
import { useInventoryInsights } from '@/hooks/useInventoryInsights';
import type { RestockRecommendation } from '@/types/insights';
import { formatCurrency } from '@/utils/format';
import { MetricCard } from './MetricCard';
import { ChartContainer } from './ChartContainer';
import { EmptyChartState } from './EmptyChartState';
import { RestockingTable } from './RestockingTable';

interface Props {
  bizId: number;
  currencySymbol: string;
}

export function InventoryIntelligence({ bizId, currencySymbol }: Props) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { inventoryQuery, recommendationsQuery, productsQuery, suppliersQuery } =
    useInventoryInsights(bizId, true);

  const [poTarget, setPoTarget] = useState<RestockRecommendation | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [poQty, setPoQty] = useState<number>(0);
  const [poMessage, setPoMessage] = useState<string | null>(null);

  const items = inventoryQuery.data?.items || [];
  const recs = recommendationsQuery.data || [];
  const products = productsQuery.data || [];
  const suppliers = suppliersQuery.data || [];

  const createPOMutation = useMutation({
    mutationFn: async (payload: {
      supplier_id: number;
      product_id: number;
      quantity: number;
      unit_cost: number;
    }) =>
      (
        await api.post('/purchases', {
          supplier_id: payload.supplier_id,
          status: 'pending',
          items: [
            {
              product_id: payload.product_id,
              quantity: payload.quantity,
              unit_cost: payload.unit_cost,
            },
          ],
        })
      ).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchases'] });
      qc.invalidateQueries({ queryKey: ['ai-recommendations', bizId] });
      qc.invalidateQueries({ queryKey: ['insights-inventory', bizId] });
      setPoMessage(`Pending purchase order created for ${poTarget?.product_name} (${poQty} units).`);
      setPoTarget(null);
    },
  });

  const kpis = useMemo(() => {
    const valuation = items.reduce((s, i) => s + Number(i.valuation || 0), 0);
    const healthy = items.filter((i) => i.status === 'Healthy').length;
    const low = items.filter((i) => i.status === 'Low Stock').length;
    const out = items.filter((i) => i.status === 'Out of Stock').length;
    const predictedStockouts = recs.filter(
      (r) => r.recommendation === 'Restock immediately' || r.recommendation === 'Restock soon'
    ).length;
    const estExpenditure = recs.reduce((s, r) => s + Number(r.estimated_purchase_cost || 0), 0);
    return { valuation, healthy, low, out, predictedStockouts, estExpenditure };
  }, [items, recs]);

  const healthDist = useMemo(
    () =>
      [
        { name: 'Healthy', value: kpis.healthy, color: 'var(--chart-profit)' },
        { name: 'Low Stock', value: kpis.low, color: 'var(--chart-expense)' },
        { name: 'Out of Stock', value: kpis.out, color: 'var(--chart-danger)' },
      ].filter((d) => d.value > 0),
    [kpis]
  );

  const stockVsDemand = useMemo(
    () =>
      recs.slice(0, 10).map((r) => ({
        name: r.product_name,
        current_stock: r.current_stock,
        predicted_7d: r.predicted_7d_demand,
      })),
    [recs]
  );

  const daysRemainingData = useMemo(
    () =>
      recs
        .filter((r) => r.estimated_days_remaining !== null)
        .sort((a, b) => (a.estimated_days_remaining ?? 999) - (b.estimated_days_remaining ?? 999))
        .slice(0, 10)
        .map((r) => ({
          name: r.product_name,
          days: r.estimated_days_remaining ?? 0,
        })),
    [recs]
  );

  const reorderCompare = useMemo(
    () =>
      recs.slice(0, 10).map((r) => ({
        name: r.product_name,
        current_stock: r.current_stock,
        reorder_point: r.reorder_point,
        safety_stock: r.safety_stock,
      })),
    [recs]
  );

  const expenditureByProduct = useMemo(
    () =>
      recs
        .filter((r) => r.estimated_purchase_cost > 0)
        .sort((a, b) => b.estimated_purchase_cost - a.estimated_purchase_cost)
        .slice(0, 10)
        .map((r) => ({
          name: r.product_name,
          cost: r.estimated_purchase_cost,
        })),
    [recs]
  );

  const stockoutTimeline = useMemo(() => {
    const map = new Map<string, { date: string; count: number; products: string }>();
    for (const r of recs) {
      if (!r.estimated_stockout_date) continue;
      const existing = map.get(r.estimated_stockout_date);
      if (existing) {
        existing.count += 1;
        existing.products = `${existing.products}, ${r.product_name}`;
      } else {
        map.set(r.estimated_stockout_date, {
          date: r.estimated_stockout_date,
          count: 1,
          products: r.product_name,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [recs]);

  const openPOModal = (rec: RestockRecommendation) => {
    const prod = products.find((p) => p.id === rec.product_id);
    setSelectedSupplierId(
      prod?.supplier_id ? String(prod.supplier_id) : suppliers[0] ? String(suppliers[0].id) : ''
    );
    setPoQty(rec.suggested_order_qty);
    setPoTarget(rec);
  };

  const targetProduct = poTarget ? products.find((p) => p.id === poTarget.product_id) : null;
  const unitCost = targetProduct ? Number(targetProduct.purchase_price) : 0;

  return (
    <div className="space-y-6">
      {poMessage && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-[#79B89A]">
          <span>{poMessage}</span>
          <button onClick={() => setPoMessage(null)} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <MetricCard
          label="Inventory Valuation"
          value={formatCurrency(kpis.valuation, currencySymbol)}
          icon={<Boxes className="h-4 w-4" />}
          subtext={`${items.length} active SKUs`}
        />
        <MetricCard
          label="Healthy Stock"
          value={String(kpis.healthy)}
          tone="positive"
          icon={<CheckCircle2 className="h-4 w-4" />}
          subtext="Above min threshold"
        />
        <MetricCard
          label="Low Stock"
          value={String(kpis.low)}
          tone={kpis.low > 0 ? 'warning' : 'default'}
          icon={<AlertTriangle className="h-4 w-4" />}
          subtext="At or below threshold"
        />
        <MetricCard
          label="Out of Stock"
          value={String(kpis.out)}
          tone={kpis.out > 0 ? 'danger' : 'default'}
          icon={<XCircle className="h-4 w-4" />}
          subtext="Zero units available"
        />
        <MetricCard
          label="Predicted Stockouts"
          value={String(kpis.predictedStockouts)}
          tone={kpis.predictedStockouts > 0 ? 'warning' : 'positive'}
          subtext="Below reorder point"
        />
        <MetricCard
          label="Est. Replenishment"
          value={formatCurrency(kpis.estExpenditure, currencySymbol)}
          tone="forecast"
          subtext="Recommended PO total"
        />
      </div>

      {/* Charts A & B */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartContainer title="Inventory Health Distribution" subtitle="SKU breakdown by stock status">
          {healthDist.length === 0 ? (
            <EmptyChartState message="No active products found in this business." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={healthDist}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={2}
                >
                  {healthDist.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartContainer>

        <ChartContainer
          title="Current Stock vs Predicted 7-Day Demand"
          subtitle="Available inventory compared against Edge AI 7-day demand forecast"
        >
          {stockVsDemand.length === 0 ? (
            <EmptyChartState message="Train an Edge AI model to compare stock against predicted demand." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stockVsDemand} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="current_stock" name="Current Stock" fill="var(--chart-revenue)" radius={[0, 4, 4, 0]} />
                <Bar dataKey="predicted_7d" name="Predicted 7d Demand" fill="var(--chart-forecast)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartContainer>
      </div>

      {/* Charts C & D */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartContainer
          title="Days of Inventory Remaining"
          subtitle="Sorted by urgency (lowest estimated cover days first)"
        >
          {daysRemainingData.length === 0 ? (
            <EmptyChartState message="No positive demand forecast available to estimate cover days." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daysRemainingData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis type="number" tick={{ fontSize: 11 }} unit="d" />
                <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => `${v} days`} />
                <Bar dataKey="days" name="Estimated Days Cover" fill="var(--chart-expense)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartContainer>

        <ChartContainer
          title="Current Stock vs Reorder Point & Safety Stock"
          subtitle="Products below reorder point require replenishment"
        >
          {reorderCompare.length === 0 ? (
            <EmptyChartState message="No restocking metrics available." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reorderCompare}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="current_stock" name="Current Stock" fill="var(--chart-revenue)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="reorder_point" name="Reorder Point" fill="var(--chart-expense)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="safety_stock" name="Safety Stock" fill="var(--chart-danger)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartContainer>
      </div>

      {/* Charts E & F */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartContainer
          title="Estimated Restocking Expenditure by Product"
          subtitle={`Suggested order cost at current purchase price (${currencySymbol})`}
        >
          {expenditureByProduct.length === 0 ? (
            <EmptyChartState
              title="No immediate replenishment spend required"
              message="All products currently cover their reorder points."
            />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={expenditureByProduct} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => formatCurrency(v, currencySymbol)} />
                <Bar dataKey="cost" name="Est. Purchase Cost" fill="var(--chart-profit)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartContainer>

        <ChartContainer
          title="Predicted Stockout Timeline"
          subtitle="Number of products projected to exhaust stock by date"
        >
          {stockoutTimeline.length === 0 ? (
            <EmptyChartState message="No projected stockout dates available." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stockoutTimeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(value: number, _name: string, props: any) => [
                    `${value} product(s): ${props?.payload?.products || ''}`,
                    'Projected Stockouts',
                  ]}
                />
                <Bar dataKey="count" name="Products Reaching Zero" fill="var(--chart-danger)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartContainer>
      </div>

      {/* Intelligent Restocking Table */}
      <RestockingTable
        recommendations={recs}
        currencySymbol={currencySymbol}
        onRequestCreatePO={openPOModal}
      />

      {/* Explicit Confirmation Modal for Purchase Order Creation */}
      {poTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border bg-card p-5 shadow-xl space-y-4">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-primary" />
              <h3 className="text-base font-semibold">Confirm Purchase Order</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Review and confirm creating a <strong>pending</strong> purchase order for{' '}
              <strong>{poTarget.product_name}</strong> ({poTarget.sku}).
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Supplier</label>
                <select
                  value={selectedSupplierId}
                  onChange={(e) => setSelectedSupplierId(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-xs"
                >
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.lead_time_days}d lead time)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Order Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={poQty}
                    onChange={(e) => setPoQty(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-md border bg-background px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Estimated Total</label>
                  <div className="rounded-md border bg-muted/40 px-3 py-2 font-semibold">
                    {formatCurrency(poQty * unitCost, currencySymbol)}
                  </div>
                </div>
              </div>
            </div>
            {createPOMutation.isError && (
              <p className="text-xs text-destructive">Failed to create purchase order. Please check supplier selection.</p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPoTarget(null)}
                className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setPoTarget(null);
                  navigate('/purchases');
                }}
                className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Open Purchases Page
              </button>
              <button
                type="button"
                disabled={!selectedSupplierId || poQty < 1 || createPOMutation.isPending}
                onClick={() =>
                  createPOMutation.mutate({
                    supplier_id: Number(selectedSupplierId),
                    product_id: poTarget.product_id,
                    quantity: poQty,
                    unit_cost: unitCost,
                  })
                }
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {createPOMutation.isPending ? 'Creating...' : 'Confirm & Create PO'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
