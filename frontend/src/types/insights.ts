export type InsightsTab =
  | 'performance'
  | 'inventory'
  | 'predictive'
  | 'models'
  | 'accuracy';

export type DatePreset = 'today' | '7d' | '30d' | '90d' | '6m' | '12m' | 'custom';

export interface PerformanceKPIs {
  revenue: number;
  prev_revenue: number;
  revenue_growth_pct: number | null;
  cogs: number;
  gross_profit: number;
  prev_gross_profit: number;
  profit_growth_pct: number | null;
  gross_profit_margin_pct: number;
  operating_expenses: number;
  prev_operating_expenses: number;
  net_operating_profit: number;
  net_profit_growth_pct: number | null;
  operating_margin_pct: number;
  total_orders: number;
  average_order_value: number;
}

export interface BusinessPerformanceResponse {
  business_id: number;
  currency_symbol: string;
  kpis: PerformanceKPIs;
  expense_breakdown: { category: string; amount: number }[];
  cost_split: { name: string; value: number }[];
  prev_series: { date: string; revenue: number; gross_profit: number }[];
  expense_daily: { date: string; amount: number }[];
  monthly_revenue: { month: string; revenue: number; gross_profit: number }[];
  product_profitability: {
    product_id: number;
    name: string;
    units_sold: number;
    revenue: number;
    cogs: number;
    gross_profit: number;
    margin_pct: number;
  }[];
  insights: { severity: string; title: string; detail: string }[];
}

export interface InventoryIntelligenceItem {
  product_id: number;
  name: string;
  sku: string;
  category_id?: number | null;
  supplier_id?: number | null;
  purchase_price: number;
  selling_price: number;
  current_stock: number;
  min_stock_threshold: number;
  valuation: number;
  sold_last_30d: number;
  daily_velocity: number;
  estimated_days_remaining: number | null;
  status: 'Out of Stock' | 'Low Stock' | 'Healthy';
}

export interface RestockRecommendation {
  product_id: number;
  product_name: string;
  sku: string;
  current_stock: number;
  min_stock_threshold: number;
  pending_purchase_qty: number;
  predicted_7d_demand: number;
  average_daily_demand: number;
  lead_time_days: number;
  safety_stock: number;
  reorder_point: number;
  estimated_days_remaining: number | null;
  estimated_stockout_date: string | null;
  recommendation: string;
  suggested_order_qty: number;
  estimated_purchase_cost: number;
  reason: string;
}

export interface DailyForecastPoint {
  date: string;
  predicted_quantity: number;
}

export interface ProductForecast {
  product_id: number;
  product_name: string;
  sku: string;
  current_stock: number;
  cold_start: boolean;
  predicted_next_day: number;
  predicted_next_7_days: number;
  predicted_next_14_days: number;
  predicted_next_30_days: number;
  projected_revenue_7d: number;
  projected_revenue_14d: number;
  projected_revenue_30d: number;
  projected_cogs_7d: number;
  projected_cogs_14d: number;
  projected_cogs_30d: number;
  projected_profit_7d: number;
  projected_profit_14d: number;
  projected_profit_30d: number;
  daily_schedule: DailyForecastPoint[];
}

export interface ForecastResponse {
  model_available: boolean;
  message?: string;
  algorithm?: string;
  model_version?: string;
  trained_at?: string;
  totals?: {
    projected_revenue_7d: number;
    projected_revenue_14d: number;
    projected_revenue_30d: number;
    projected_cogs_7d: number;
    projected_cogs_14d: number;
    projected_cogs_30d: number;
    projected_profit_7d: number;
    projected_profit_14d: number;
    projected_profit_30d: number;
  };
  predictions: ProductForecast[];
}

export interface HistoricalDemandPoint {
  date: string;
  product_id: number;
  product_name: string;
  quantity: number;
}

export interface AIStatusResponse {
  model_ready: boolean;
  business_id: number;
  message?: string;
  algorithm?: string;
  version?: string;
  mae?: number;
  rmse?: number;
  r2_score?: number;
  wape?: number | null;
  mase?: number | null;
  bias?: number | null;
  schema_version?: string;
  feature_count?: number;
  candidate_count?: number;
  validation_method?: string;
  training_duration_ms?: number | null;
  min_date?: string | null;
  max_date?: string | null;
  training_rows?: number;
  trained_at?: string;
}

export interface DataSufficiencyResponse {
  sufficient: boolean;
  tier: string;
  distinct_dates: number;
  total_rows: number;
  product_count: number;
  min_date: string | null;
  max_date: string | null;
  recommended_action: string;
  message: string;
}

export interface ModelCandidateMetric {
  algorithm: string;
  mae: number;
  rmse: number;
  r2: number;
  wape: number;
  mase: number | null;
  bias: number;
  training_time_ms: number;
  folds: number;
}

export interface ModelHistoryItem {
  version: string;
  algorithm: string;
  mae: number;
  rmse: number;
  r2_score: number;
  wape: number | null;
  mase: number | null;
  bias: number | null;
  training_rows: number;
  is_active: boolean;
  artifact_available: boolean;
  trained_at: string | null;
}

export interface SnapshotItem {
  id: number;
  product_id: number;
  product_name: string;
  target_date: string;
  predicted_quantity: number;
  model_version: string;
  created_at: string | null;
}

export interface ReconcileRecord {
  snapshot_id: number;
  product_id: number;
  product_name: string;
  target_date: string;
  model_version: string;
  predicted_quantity: number;
  actual_quantity: number;
  absolute_error: number;
  signed_error: number;
}

export interface ReconcileResponse {
  reconciled_count: number;
  mae: number | null;
  rmse: number | null;
  bias: number | null;
  records: ReconcileRecord[];
  message: string;
}

export interface BacktestFoldMetric {
  fold: string;
  train_days: number;
  val_days: number;
  val_start: string;
  val_end: string;
  mae: number;
  rmse: number;
  r2: number;
  wape: number;
  mase: number | null;
  bias: number;
}

export interface BacktestRecord {
  date: string;
  product_id: number;
  product_name: string;
  fold: string;
  predicted_quantity: number;
  actual_quantity: number;
  absolute_error: number;
  signed_error: number;
}

export interface BacktestResponse {
  available: boolean;
  algorithm?: string;
  fold_metrics: BacktestFoldMetric[];
  summary: {
    mae: number;
    rmse: number;
    r2: number;
    wape: number;
    mase: number | null;
    bias: number;
  } | null;
  records: BacktestRecord[];
}
