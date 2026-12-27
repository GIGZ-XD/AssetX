# AssetX Edge AI Forecasting Engine V3 — Architecture

## 1. Overview
AssetX Edge AI Forecasting Engine V3 is a 100% local, CPU-only demand forecasting and inventory restocking subsystem built on **Scikit-learn**, **Pandas**, **NumPy**, and **Joblib**, strictly scoped per business (`business_id`).

## 2. Pipeline Architecture
```
SQLite (Sales, SaleItems, Products, Suppliers, Purchases)
  │
  ▼
data_extraction.py :: extract_daily_sales_dataframe(db, business_id)
  │  (completed sales only, business-isolated)
  ▼
feature_engineering.py :: build_features(daily_df, pad_to_date)
  │  (zero-pads missing dates; 17 leak-free features)
  ▼
model_evaluation.py :: walk_forward_evaluate(feat_df)
  │  (date-grouped expanding-window walk-forward validation across 11 candidates)
  ▼
model_training.py :: train_and_select_best_model(db, business_id)
  │  (refits winning pipeline on full feature matrix)
  ▼
model_manager.py :: save_model_atomically(...)
  │  (atomic .tmp -> os.replace; retains last 3 versions per business)
  ▼
demand_prediction.py :: predict_product_demand(db, business_id, horizon_days)
  │  (30-day recursive simulation + revenue/COGS/profit projections)
  ├──► forecast_snapshots.py :: save_forecast_snapshots / reconcile_forecast_snapshots
  └──► inventory_recommendation.py :: generate_restock_recommendations
```

## 3. V3 Feature Set (`FEATURE_COLUMNS`)
1. **Categorical Product Identity:** `product_id` encoded via `OneHotEncoder(handle_unknown="ignore", sparse_output=False)` inside a `ColumnTransformer` + `Pipeline`.
2. **Calendar & Cyclical Features:** `day_of_week`, `day_of_month`, `month`, `is_weekend`, `dow_sin`, `dow_cos`.
3. **Strictly Past Lagged Demand (shifted >= 1 day):** `lag_1`, `lag_7`, `lag_14`, `lag_28`.
4. **Strictly Past Rolling Statistics (`shift(1)` before rolling):** `rolling_mean_7`, `rolling_mean_14`, `rolling_mean_28`, `rolling_std_7`, `recent_trend` (`rolling_mean_7 - rolling_mean_28`), `days_since_last_sale`.

## 4. Candidate Models (11 Total)
- **ML Pipelines (7):** `LinearRegression`, `Ridge`, `DecisionTreeRegressor`, `RandomForestRegressor`, `ExtraTreesRegressor`, `GradientBoostingRegressor`, `HistGradientBoostingRegressor`.
- **Statistical Baselines (4):** `Baseline_PrevDay`, `Baseline_MA7`, `Baseline_MA14`, `Baseline_SeasonalNaive7`.

## 5. API Endpoints (`backend/app/api/v1/ai.py`)
- `GET /api/v1/ai/status` — Active model metadata (`algorithm`, `version`, `mae`, `rmse`, `r2_score`, `wape`, `mase`, `bias`, `schema_version`).
- `GET /api/v1/ai/sufficiency` — Data sufficiency tier (`insufficient`, `minimal`, `standard`, `rich`).
- `POST /api/v1/ai/train` — Run walk-forward training and persist winning model.
- `GET /api/v1/ai/comparison` — Candidate evaluation leaderboard for the active model.
- `GET /api/v1/ai/history` — Version history and artifact availability for the business.
- `POST /api/v1/ai/rollback/{version}` — Roll back active model to a retained version.
- `GET /api/v1/ai/forecast?horizon_days=7` — Recursive 1/7/14/30-day demand, revenue, COGS, and gross profit projections.
- `GET /api/v1/ai/recommendations` — Safety stock, reorder point, stockout estimate, suggested order quantity, and purchase cost.
- `GET /api/v1/ai/snapshots` / `POST /api/v1/ai/snapshots` — List or persist deduplicated daily forecast snapshots.
- `POST /api/v1/ai/snapshots/reconcile` — Reconcile past forecast snapshots against actual completed sales.
