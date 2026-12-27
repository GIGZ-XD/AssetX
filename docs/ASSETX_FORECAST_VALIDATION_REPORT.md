# AssetX Edge AI V3 — Forecast Validation & Restocking Report

## 1. Walk-Forward Validation Methodology
- **Date-grouped expanding windows:** Distinct dates are sorted chronologically and divided into up to 3 expanding-window folds (or a fallback chronological date split when history < 21 dates). All products on the same date remain in the same partition, eliminating cross-product same-date leakage.
- **Zero target leakage:** All lag (`lag_1`, `lag_7`, `lag_14`, `lag_28`) and rolling (`rolling_mean_7`, `rolling_mean_14`, `rolling_mean_28`, `rolling_std_7`, `recent_trend`, `days_since_last_sale`) features are computed strictly from observations prior to the target date (`shift(1)`).
- **Categorical encoding:** `product_id` is one-hot encoded inside a `ColumnTransformer` + `Pipeline` (`OneHotEncoder(handle_unknown="ignore", sparse_output=False)`) fitted only on each training fold.

## 2. Isolated Forecasts & Restocking Outputs

### Business 1 — My Store (`RandomForestRegressor`)
- **7-Day Portfolio Projection:** Revenue `8365.14`, COGS `6462.75`, Gross Profit `1902.39`.
- **30-Day Portfolio Projection:** Revenue `34164.39`, COGS `26288.30`, Gross Profit `7876.09`.

| Product | Stock | Next 1d | Next 7d | Next 14d | Next 30d | Reorder Point | Est. Days Left | Recommendation | Suggested Qty |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|
| Biscuits | 88 | 13.33 | 93.73 | 188.60 | 406.55 | 66.95 | 6.6 | Restock soon | 127 |
| Milk (1 L) | 35 | 10.98 | 65.92 | 133.90 | 299.42 | 47.09 | 3.7 | Restock soon | 116 |
| Rice | 127 | 9.99 | 67.98 | 134.55 | 281.49 | 48.56 | 13.1 | Stock sufficient | 0 |
| Cooking Oil (1 L) | 20 | 0.83 | 11.70 | 17.17 | 37.30 | 10.01 | 12.0 | Stock sufficient | 0 |

### Business 2 — ByteHub Electronics (`LinearRegression`)
- **7-Day Portfolio Projection:** Revenue `45997.02`, COGS `26815.60`, Gross Profit `19181.42`.
- **30-Day Portfolio Projection:** Revenue `193360.05`, COGS `112165.60`, Gross Profit `81194.45`.

| Product | Stock | Next 1d | Next 7d | Next 14d | Next 30d | Reorder Point | Est. Days Left | Recommendation | Suggested Qty |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|
| Duracell AA pack | 10 | 21.03 | 200.91 | 529.16 | 995.13 | 143.51 | 0.3 | Restock soon | 450 |
| USB-C Cables | 53 | 3.99 | 28.94 | 72.69 | 210.71 | 20.67 | 12.8 | Stock sufficient | 0 |
| 20W Phone Chargers | 51 | 2.85 | 14.78 | 14.78 | 14.78 | 10.56 | 24.2 | Stock sufficient | 0 |
| Wireless Mice | 26 | 1.55 | 4.66 | 4.66 | 4.66 | 4.00 | 39.1 | Stock sufficient | 0 |

## 3. Known Scope & Limitations
- Recursive multi-step predictions clamp negative outputs at `0.0`; for products with intermittent sales under linear models (`20W Phone Chargers`, `Wireless Mice`), recursive decay can flatten to `0.0` after ~7 days.
- Stockout-aware demand censoring is not active because historical daily inventory-availability logs are not stored for every past date.
