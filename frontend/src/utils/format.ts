export function formatCurrency(value: number | null | undefined, symbol = '₹'): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  const num = Number(value);
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return num < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function formatNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(value));
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return 'Unavailable';
  }
  return `${Number(value).toFixed(decimals)}%`;
}

export function formatAlgorithmName(algo: string): string {
  const map: Record<string, string> = {
    LinearRegression: 'Linear Regression',
    Ridge: 'Ridge Regression',
    DecisionTreeRegressor: 'Decision Tree',
    RandomForestRegressor: 'Random Forest',
    ExtraTreesRegressor: 'Extra Trees',
    GradientBoostingRegressor: 'Gradient Boosting',
    HistGradientBoostingRegressor: 'Histogram Gradient Boosting',
    Baseline_PrevDay: 'Previous Day',
    Baseline_MA7: 'Moving Average 7',
    Baseline_MA14: 'Moving Average 14',
    Baseline_SeasonalNaive7: 'Seasonal Naive',
  };
  return map[algo] || algo;
}

export function isStatisticalBaseline(algo: string): boolean {
  return algo.startsWith('Baseline_');
}
