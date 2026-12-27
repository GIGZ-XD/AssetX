import { useState } from 'react';
import { ChevronDown, ChevronRight, ShoppingCart } from 'lucide-react';
import type { RestockRecommendation } from '@/types/insights';
import { formatCurrency, formatNumber } from '@/utils/format';

interface RestockingTableProps {
  recommendations: RestockRecommendation[];
  currencySymbol: string;
  onRequestCreatePO: (rec: RestockRecommendation) => void;
}

const URGENCY_FILTERS = [
  'All',
  'Restock immediately',
  'Restock soon',
  'Stock sufficient',
  'No immediate action required',
] as const;

export function RestockingTable({
  recommendations,
  currencySymbol,
  onRequestCreatePO,
}: RestockingTableProps) {
  const [urgencyFilter, setUrgencyFilter] = useState<string>('All');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const filtered =
    urgencyFilter === 'All'
      ? recommendations
      : recommendations.filter((r) => r.recommendation === urgencyFilter);

  const badgeClass = (rec: string) => {
    if (rec === 'Restock immediately') {
      return 'bg-red-500/15 text-red-600 dark:text-[#D98282] border border-red-500/30';
    }
    if (rec === 'Restock soon') {
      return 'bg-amber-500/15 text-amber-600 dark:text-[#D9B477] border border-amber-500/30';
    }
    if (rec === 'Stock sufficient') {
      return 'bg-emerald-500/15 text-emerald-600 dark:text-[#79B89A] border border-emerald-500/30';
    }
    return 'bg-muted text-muted-foreground border';
  };

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <h3 className="text-sm font-semibold">Intelligent Restocking Recommendations</h3>
          <p className="text-xs text-muted-foreground">
            Click any row to inspect the reorder-point formula and actual values
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {URGENCY_FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setUrgencyFilter(f)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                urgencyFilter === f
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted/50 text-muted-foreground hover:text-foreground'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="border-b bg-muted/40 text-left text-muted-foreground">
            <tr>
              <th className="p-3 font-medium">Product</th>
              <th className="p-3 font-medium text-right">Stock</th>
              <th className="p-3 font-medium text-right">7d Demand</th>
              <th className="p-3 font-medium text-right">Safety Stock</th>
              <th className="p-3 font-medium text-right">Reorder Pt</th>
              <th className="p-3 font-medium text-right">Pending PO</th>
              <th className="p-3 font-medium text-right">Days Left</th>
              <th className="p-3 font-medium">Stockout Date</th>
              <th className="p-3 font-medium text-right">Order Qty</th>
              <th className="p-3 font-medium text-right">Est. Cost</th>
              <th className="p-3 font-medium">Recommendation</th>
              <th className="p-3 font-medium">Reason</th>
              <th className="p-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={13} className="p-6 text-center text-muted-foreground">
                  No products match the selected urgency filter.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const isExpanded = expandedId === r.product_id;
                return (
                  <>
                    <tr
                      key={r.product_id}
                      onClick={() => setExpandedId(isExpanded ? null : r.product_id)}
                      className="cursor-pointer hover:bg-muted/30 transition-colors"
                    >
                      <td className="p-3 font-medium text-foreground whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                          <span>{r.product_name}</span>
                        </span>
                      </td>
                      <td className="p-3 text-right tabular-nums">{r.current_stock}</td>
                      <td className="p-3 text-right tabular-nums">{formatNumber(r.predicted_7d_demand, 2)}</td>
                      <td className="p-3 text-right tabular-nums">{formatNumber(r.safety_stock, 1)}</td>
                      <td className="p-3 text-right tabular-nums">{formatNumber(r.reorder_point, 1)}</td>
                      <td className="p-3 text-right tabular-nums">{r.pending_purchase_qty}</td>
                      <td className="p-3 text-right tabular-nums">
                        {r.estimated_days_remaining !== null ? `${r.estimated_days_remaining}d` : '—'}
                      </td>
                      <td className="p-3 whitespace-nowrap">{r.estimated_stockout_date || '—'}</td>
                      <td className="p-3 text-right font-semibold tabular-nums">{r.suggested_order_qty}</td>
                      <td className="p-3 text-right tabular-nums">
                        {formatCurrency(r.estimated_purchase_cost, currencySymbol)}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass(r.recommendation)}`}>
                          {r.recommendation}
                        </span>
                      </td>
                      <td className="p-3 max-w-xs truncate text-muted-foreground" title={r.reason}>
                        {r.reason}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {r.suggested_order_qty > 0 && (
                          <button
                            onClick={() => onRequestCreatePO(r)}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:opacity-90"
                          >
                            <ShoppingCart className="h-3 w-3" />
                            Create PO
                          </button>
                        )}
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr key={`${r.product_id}-exp`} className="bg-muted/20">
                        <td colSpan={13} className="p-3 text-xs">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <div>
                              <span className="font-semibold text-foreground">Effective Stock & Demand:</span>
                              <p className="text-muted-foreground mt-0.5">
                                Effective Stock = Current ({r.current_stock}) + Pending PO ({r.pending_purchase_qty}) ={' '}
                                <strong>{r.current_stock + r.pending_purchase_qty}</strong> units. Avg Daily Demand ={' '}
                                {formatNumber(r.predicted_7d_demand, 2)} / 7 ={' '}
                                <strong>{formatNumber(r.average_daily_demand, 2)}</strong> units/day.
                              </p>
                            </div>
                            <div>
                              <span className="font-semibold text-foreground">Safety Stock & Reorder Point:</span>
                              <p className="text-muted-foreground mt-0.5">
                                Safety Stock = max(Min Threshold {r.min_stock_threshold}, 2 × {formatNumber(r.average_daily_demand, 2)}) ={' '}
                                <strong>{formatNumber(r.safety_stock, 2)}</strong>. Reorder Point = ({formatNumber(r.average_daily_demand, 2)} ×{' '}
                                {r.lead_time_days}d lead) + {formatNumber(r.safety_stock, 2)} ={' '}
                                <strong>{formatNumber(r.reorder_point, 2)}</strong>.
                              </p>
                            </div>
                            <div>
                              <span className="font-semibold text-foreground">Suggested Order Calculation:</span>
                              <p className="text-muted-foreground mt-0.5">
                                Target 14d Cover + Safety Stock − Effective Stock ={' '}
                                <strong>{r.suggested_order_qty}</strong> units (Est. Cost:{' '}
                                <strong>{formatCurrency(r.estimated_purchase_cost, currencySymbol)}</strong>).
                              </p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
