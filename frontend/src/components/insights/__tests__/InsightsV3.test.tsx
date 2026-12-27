import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ModelComparisonTable } from '../ModelComparisonTable';
import { ForecastChart } from '../ForecastChart';
import { BusinessPerformance } from '../BusinessPerformance';
import { PredictiveAnalytics } from '../PredictiveAnalytics';
import { ForecastAccuracy } from '../ForecastAccuracy';
import { ModelPerformance } from '../ModelPerformance';
import { api } from '@/services/api';

vi.mock('@/services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('AssetX Edge AI Visualization V3', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders model comparison table with ML pipelines and statistical baselines', () => {
    renderWithProviders(
      <ModelComparisonTable
        activeAlgorithm="RandomForestRegressor"
        candidates={[
          {
            algorithm: 'RandomForestRegressor',
            mae: 1.7675,
            rmse: 2.2865,
            r2: 0.7847,
            wape: 0.217,
            mase: 0.3002,
            bias: 0.058,
            training_time_ms: 307.5,
            folds: 3,
          },
          {
            algorithm: 'Baseline_SeasonalNaive7',
            mae: 1.9333,
            rmse: 2.6183,
            r2: 0.7176,
            wape: 0.2374,
            mase: null as unknown as number,
            bias: -0.2556,
            training_time_ms: 4.5,
            folds: 3,
          },
        ]}
      />
    );

    expect(screen.getByText('Random Forest')).toBeInTheDocument();
    expect(screen.getByText('Seasonal Naive')).toBeInTheDocument();
    expect(screen.getByText('Selected')).toBeInTheDocument();
    expect(screen.getByText('Statistical Baseline')).toBeInTheDocument();
    expect(screen.getByText('ML Pipeline')).toBeInTheDocument();
    // Missing MASE renders as '—'
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('renders ForecastChart with historical and future series or empty state', () => {
    const { rerender } = renderWithProviders(
      <ForecastChart
        data={[
          { date: '2026-12-26', actual: 10, forecast: null },
          { date: '2026-12-28', actual: null, forecast: 12 },
        ]}
        todayDate="2026-12-27"
        productLabel="Milk (1 L)"
        horizonDays={7}
      />
    );
    expect(
      screen.getByText('Historical vs Future Demand — Milk (1 L) (7-Day Horizon)')
    ).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ForecastChart data={[]} todayDate="2026-12-27" productLabel="Milk (1 L)" horizonDays={7} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByText('No historical or forecast series available')).toBeInTheDocument();
  });

  it('renders empty live forecast history message in ForecastAccuracy', async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.startsWith('/ai/snapshots')) return { data: { business_id: 1, snapshots: [] } };
      if (url === '/ai/backtest') return { data: { available: false, fold_metrics: [], records: [], summary: null } };
      if (url === '/products') return { data: [] };
      return { data: {} };
    });
    vi.mocked(api.post).mockResolvedValue({
      data: { reconciled_count: 0, mae: null, rmse: null, bias: null, records: [], message: 'None' },
    });

    renderWithProviders(<ForecastAccuracy bizId={1} />);
    await waitFor(() => {
      expect(
        screen.getByText(
          /AssetX has started recording forecasts\. Actual sales will be compared automatically once the forecast period has completed\./i
        )
      ).toBeInTheDocument();
    });
  });

  it('handles negative financial values, loading, and error states in BusinessPerformance', async () => {
    // Loading state
    vi.mocked(api.get).mockImplementation(() => new Promise(() => {}));
    const { unmount } = renderWithProviders(<BusinessPerformance bizId={1} currencySymbol="₹" />);
    expect(screen.getByText(/Loading business performance analytics/i)).toBeInTheDocument();
    unmount();

    // Error state
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Network error'));
    const { unmount: unmountErr } = renderWithProviders(
      <BusinessPerformance bizId={1} currencySymbol="₹" />
    );
    await waitFor(() => {
      expect(screen.getByText(/Failed to load business performance metrics/i)).toBeInTheDocument();
    });
    unmountErr();

    // Negative operating profit
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.startsWith('/insights/performance')) {
        return {
          data: {
            business_id: 1,
            currency_symbol: '₹',
            kpis: {
              revenue: 1000,
              prev_revenue: 0,
              revenue_growth_pct: null,
              cogs: 700,
              gross_profit: 300,
              prev_gross_profit: 0,
              profit_growth_pct: null,
              gross_profit_margin_pct: 30,
              operating_expenses: 500,
              prev_operating_expenses: 0,
              net_operating_profit: -200,
              net_profit_growth_pct: null,
              operating_margin_pct: -20,
              total_orders: 4,
              average_order_value: 250,
            },
            expense_breakdown: [{ category: 'Rent', amount: 500 }],
            cost_split: [],
            prev_series: [],
            expense_daily: [],
            monthly_revenue: [],
            product_profitability: [],
            insights: [],
          },
        };
      }
      return { data: [] };
    });

    renderWithProviders(<BusinessPerformance bizId={1} currencySymbol="₹" />);
    await waitFor(() => {
      expect(screen.getByText('-₹200.00')).toBeInTheDocument();
      expect(screen.getByText('-20.0%')).toBeInTheDocument();
    });
  });

  it('handles missing metrics in ModelPerformance and business switching', async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/ai/status') {
        return {
          data: {
            model_ready: true,
            business_id: 2,
            algorithm: 'LinearRegression',
            version: '20261227141706',
            mae: 0.85,
            rmse: 1.54,
            r2_score: 0.9,
            wape: null,
            mase: null,
            bias: null,
            training_rows: 274,
            trained_at: '2026-12-27T14:17:06Z',
          },
        };
      }
      if (url === '/ai/sufficiency') {
        return {
          data: {
            sufficient: true,
            tier: 'rich',
            distinct_dates: 91,
            total_rows: 274,
            product_count: 4,
            min_date: '2026-09-28',
            max_date: '2026-12-27',
            recommended_action: 'Ready',
            message: 'Rich',
          },
        };
      }
      if (url === '/ai/comparison') return { data: { model_ready: true, candidates: [] } };
      if (url === '/ai/history') return { data: { business_id: 2, versions: [] } };
      return { data: { available: false, fold_metrics: [], records: [], summary: null } };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ModelPerformance bizId={1} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(3);
    });

    const callsBeforeSwitch = vi.mocked(api.get).mock.calls.length;
    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ModelPerformance bizId={2} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeSwitch);
    });
  });

  it('supports forecast horizon selection and product selection in PredictiveAnalytics', async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.startsWith('/ai/forecast')) {
        return {
          data: {
            model_available: true,
            algorithm: 'RandomForestRegressor',
            model_version: 'v3',
            predictions: [
              {
                product_id: 1,
                product_name: 'Rice',
                sku: 'RICE-001',
                current_stock: 100,
                cold_start: false,
                predicted_next_day: 10,
                predicted_next_7_days: 70,
                predicted_next_14_days: 140,
                predicted_next_30_days: 300,
                projected_revenue_7d: 3500,
                projected_revenue_14d: 7000,
                projected_revenue_30d: 15000,
                projected_cogs_7d: 2800,
                projected_cogs_14d: 5600,
                projected_cogs_30d: 12000,
                projected_profit_7d: 700,
                projected_profit_14d: 1400,
                projected_profit_30d: 3000,
                daily_schedule: Array.from({ length: 30 }, (_, i) => ({
                  date: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
                  predicted_quantity: 10,
                })),
              },
              {
                product_id: 2,
                product_name: 'Milk',
                sku: 'MILK-001',
                current_stock: 20,
                cold_start: false,
                predicted_next_day: 5,
                predicted_next_7_days: 35,
                predicted_next_14_days: 70,
                predicted_next_30_days: 150,
                projected_revenue_7d: 1050,
                projected_revenue_14d: 2100,
                projected_revenue_30d: 4500,
                projected_cogs_7d: 700,
                projected_cogs_14d: 1400,
                projected_cogs_30d: 3000,
                projected_profit_7d: 350,
                projected_profit_14d: 700,
                projected_profit_30d: 1500,
                daily_schedule: Array.from({ length: 30 }, (_, i) => ({
                  date: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
                  predicted_quantity: 5,
                })),
              },
            ],
          },
        };
      }
      if (url.startsWith('/ai/historical-demand')) return { data: { business_id: 1, series: [] } };
      if (url === '/ai/sufficiency') {
        return {
          data: {
            sufficient: true,
            tier: 'rich',
            distinct_dates: 94,
            total_rows: 375,
            product_count: 2,
            min_date: '2026-09-25',
            max_date: '2026-12-27',
            recommended_action: 'Ready',
            message: 'Rich',
          },
        };
      }
      if (url === '/ai/recommendations') return { data: [] };
      if (url === '/products') {
        return {
          data: [
            { id: 1, name: 'Rice', sku: 'RICE-001', purchase_price: 40, selling_price: 50, current_stock: 100, min_stock_threshold: 10, unit: 'kg', is_archived: false },
            { id: 2, name: 'Milk', sku: 'MILK-001', purchase_price: 20, selling_price: 30, current_stock: 20, min_stock_threshold: 5, unit: 'L', is_archived: false },
          ],
        };
      }
      if (url === '/products/categories') return { data: [] };
      return { data: {} };
    });

    renderWithProviders(<PredictiveAnalytics bizId={1} currencySymbol="₹" />);
    await waitFor(() => {
      expect(screen.getByText('Predicted Units (7d)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '14 Days' }));
    await waitFor(() => {
      expect(screen.getByText('Predicted Units (14d)')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Select product'), { target: { value: '1' } });
    await waitFor(() => {
      expect(screen.getByText(/Projected Inventory Depletion — Rice/i)).toBeInTheDocument();
    });
  });
});
