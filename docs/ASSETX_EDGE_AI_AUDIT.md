# ASSETX — FOCUSED EDGE AI TECHNICAL AUDIT

**Project:** AssetX – Edge AI Driven Asset Inventory Management System  
**Scope:** `backend/app/ml/`, `backend/app/api/v1/ai.py`, `backend/tests/test_ml.py`  
**Audit Date:** 2026-12-27  
**Mode:** Read-only code audit (no application files modified)

---

## 1. File-by-File Inspection

| File | Exists? | Actual Responsibility |
|---|---|---|
| `backend/app/ml/data_extraction.py` | Yes | `extract_daily_sales_dataframe(db)`: Queries `Sale` + `SaleItem` + `Product` (`Sale.status == "completed"`), normalizes `sale_date` to midnight, sums `quantity` per `(date, product_id, product_name)`. |
| `backend/app/ml/data_preprocessing.py` | **No** | Not implemented as a separate module; date reindexing and zero-filling are inside `feature_engineering.py`. |
| `backend/app/ml/feature_engineering.py` | Yes | `build_features(daily_df)`: Reindexes each `product_id` to a continuous daily `pd.date_range`, fills missing days with `0`, computes `day_of_week`, `month`, `lag_1`, `lag_7`, `rolling_mean_7`. |
| `backend/app/ml/model_training.py` | Yes | `train_and_select_best_model(db)`: Checks `MIN_TRAINING_ROWS = 14`, runs 80/20 chronological split, trains 4 Scikit-learn regressors, selects lowest validation RMSE, refits on full data, saves `.joblib` and `ModelMetadata`. |
| `backend/app/ml/demand_prediction.py` | Yes | `predict_product_demand(db, horizon_days=7)`: Loads active `.joblib` model, iteratively predicts `horizon_days` ahead per product, returns 1-day, 7-day, and 30-day totals. |
| `backend/app/ml/inventory_recommendation.py` | Yes | `generate_restock_recommendations(db)`: Combines `current_stock`, `min_stock_threshold`, `pending_purchase_qty`, `supplier.lead_time_days`, and `predicted_7d_demand` into 4 actionable statuses. |
| `backend/app/ml/model_evaluation.py` | **No** | Not implemented as a separate module; MAE/RMSE/R² evaluation is inline in `model_training.py`. |
| `backend/app/ml/model_manager.py` | **No** | Not implemented as a separate module; `.joblib` saving/loading and `ModelMetadata` updates are inline in `model_training.py` and `demand_prediction.py`. |
| `backend/app/api/v1/ai.py` | Yes | Exposes `GET /ai/status`, `POST /ai/train`, `GET /ai/forecast`, `GET /ai/recommendations`. |
| `backend/tests/test_ml.py` | Yes | Seeds 30 days of synthetic sales for 1 product (`Milk 1L`), tests `/ai/train`, `/ai/forecast`, and `/ai/recommendations`. |

---

## 2. Investigation of the 17 Core Questions

1. **Is `product_id` treated as a continuous numerical feature?**  
   **Yes.** `FEATURE_COLUMNS = ["product_id", "day_of_week", "month", "lag_1", "lag_7", "rolling_mean_7"]`. `LinearRegression` treats `product_id` as a linear continuous variable (implying product #10 has 10× the effect of product #1), which is mathematically invalid for nominal IDs.
2. **Is training performed globally across products or separately?**  
   **Globally.** One single model is trained on all products concatenated together.
3. **Is the chronological 80/20 split implemented correctly?**  
   **Mostly yes, with a boundary caveat.** `feat_df` is sorted by `date`, and `split_idx = int(len(feat_df) * 0.8)`. However, if multiple products share the exact same date at the 80% boundary, the split can cut across products on the same day rather than splitting strictly by a cutoff date.
4. **Is there any data leakage during preprocessing or feature engineering?**  
   **No.** `lag_1`, `lag_7`, and `rolling_mean_7` all use `.shift(1)` (or `.shift(7)`) before `.rolling()`, so target `quantity` at time `t` is never included in features at time `t`.
5. **Are `lag_1`, `lag_7`, and `rolling_mean_7` calculated correctly?**  
   **Yes**, because `build_features` reindexes each product to a continuous daily `pd.date_range(min, max, freq="D")` before shifting.
6. **How are zero-sales days handled?**  
   Missing days between a product's first and last sale are filled with `quantity = 0`. However, days *before* a product's first sale or *after* its last sale (up to today) are **not** padded.
7. **How are future predictions generated for 1, 7, and 30 days?**  
   `predict_product_demand` loops `d` from `1` to `horizon_days` (default `7`), predicting one day at a time. `next_1d` is day 1; `next_7d` is the sum of days 1–7; `next_30d` is `sum(daily_preds) * (30.0 / horizon_days)` when `horizon_days < 30` (a linear extrapolation rather than a 30-day rollout).
8. **Are future lag features updated recursively or incorrectly reused?**  
   **Partially recursive, partially stale.** `lag_1 = pred_val` is updated each step, but `lag_7` and `rolling_mean_7` remain frozen at their historical values throughout the entire forecast horizon.
9. **Is RMSE calculated across all products together or individually?**  
   **Across all products together** in a single `mean_squared_error(y_test, preds)` call.
10. **Can high-volume products dominate model selection?**  
    **Yes.** Because RMSE is scale-dependent and computed globally, a high-volume product (e.g., 500 units/day) dominates squared error over slow-moving items (1–2 units/day).
11. **Is 14 training rows a sensible minimum?**  
    **No, it is too low.** With 14 total rows across multiple products, `80/20` leaves only 11 training rows and 3 test rows, which is insufficient for `RandomForestRegressor` or `GradientBoostingRegressor` to generalize.
12. **Is the model evaluated against actual unseen future sales?**  
    **Only during training** on the 20% holdout. There is no post-deployment backtesting or drift tracking comparing past predictions against actual subsequent sales.
13. **Does model persistence handle old and new versions?**  
    **Yes.** Each training run saves a timestamped `demand_model_<version>.joblib`, marks previous `ModelMetadata` rows `is_active = False`, and inserts the new active row. Old `.joblib` files are never deleted from disk, however.
14. **Are restocking recommendations mathematically sensible?**  
    **Generally sensible, with a minor edge case.** Using `effective_stock = current_stock + pending_purchase_qty` and comparing against `predicted_7d + lead_time_demand` is practical. However, `suggested_qty` uses `predicted_7d * 2` (a fixed 14-day target cover) regardless of `lead_time_days`.
15. **Are pending purchases and supplier lead times accounted for?**  
    **Yes.** `pending_qty` sums `PurchaseItem.quantity` where `Purchase.status == "pending"`, and `lead_time_days` is fetched from `Supplier` (defaulting to `3`).
16. **What happens when a product has no historical sales?**  
    In `predict_product_demand`, `p_hist.empty` sets `lag_1 = 0.0, lag_7 = 0.0, rolling_mean_7 = 0.0`, and the model still predicts a non-negative number (often > 0 for tree/linear intercepts) even though the product has zero sales history.
17. **Are predictions deterministic and reproducible?**  
    **Yes.** `DecisionTreeRegressor`, `RandomForestRegressor`, and `GradientBoostingRegressor` all set `random_state=42`.

---

## 3. Identified Issues & Recommended Corrections

### Issue 1: `product_id` Treated as Continuous Numerical Feature
- **Location:** `backend/app/ml/feature_engineering.py` (`FEATURE_COLUMNS`)
- **Current Implementation:** Raw integer `product_id` is passed directly to all 4 regressors.
- **Problem:** `LinearRegression` assumes a linear relationship between `product_id` and sales volume; tree models can overfit to arbitrary ID ordering.
- **Severity:** **High**
- **Correction:** Replace raw `product_id` with `OneHotEncoder(handle_unknown="ignore")` inside a Scikit-learn `ColumnTransformer` / `Pipeline`, or use per-product target encoding computed strictly on the training split.

### Issue 2: Stale `lag_7` and `rolling_mean_7` During Multi-Day Recursive Forecasting
- **Location:** `backend/app/ml/demand_prediction.py` (`predict_product_demand`)
- **Current Implementation:** Only `lag_1` is updated inside the `for d in range(1, horizon_days + 1)` loop; `lag_7` and `rolling_mean_7` stay fixed at day `t=0` values.
- **Problem:** Multi-day forecasts (7-day, 30-day) fail to reflect predicted trajectory changes in `rolling_mean_7` and `lag_7`.
- **Severity:** **Medium**
- **Correction:** Maintain a rolling `collections.deque` (or list) of the last 7+ values per product and recompute `lag_1`, `lag_7`, and `rolling_mean_7` at each step `d`.

### Issue 3: Linear Extrapolation for 30-Day Forecast
- **Location:** `backend/app/ml/demand_prediction.py` (`predict_product_demand`)
- **Current Implementation:** When `horizon_days=7`, `predicted_next_30_days = sum(daily_preds) * (30.0 / 7)`.
- **Problem:** Ignores weekday/weekend differences and monthly boundaries over the remaining 23 days.
- **Severity:** **Low**
- **Correction:** Run the recursive loop for `max(horizon_days, 30)` days and slice `[:1]`, `[:7]`, and `[:30]`.

### Issue 4: Minimum Training Rows Too Low (`MIN_TRAINING_ROWS = 14`)
- **Location:** `backend/app/ml/model_training.py` (`MIN_TRAINING_ROWS`)
- **Current Implementation:** Allows training with as few as 14 total rows (11 train, 3 test).
- **Problem:** Validation RMSE on 3 rows is statistically noisy and can select an overfit model.
- **Severity:** **Medium**
- **Correction:** Increase `MIN_TRAINING_ROWS` to at least `30` (or `>= 14` days *per active product*) and fall back to a simple moving-average baseline when data is sparse.

### Issue 5: Trailing Zero-Sales Days Not Padded
- **Location:** `backend/app/ml/feature_engineering.py` (`build_features`)
- **Current Implementation:** Reindexes from `g["date"].min()` to `g["date"].max()`.
- **Problem:** If a product stopped selling 20 days ago, its last recorded `lag_1` is from 20 days ago rather than `0`.
- **Severity:** **Medium**
- **Correction:** Reindex up to `pd.Timestamp.now(tz="UTC").normalize()` (or the latest global sale date) so recent zero-sales days are represented.

---

## 4. Recommended Improved Edge AI Architecture (CPU-Only)

For a small local retailer on CPU-only hardware:
1. **Two-Tier Forecasting:**
   - **Cold-start / Sparse (< 30 days of sales):** Use a transparent statistical baseline (7-day / 14-day weighted moving average) instead of ML.
   - **Mature (>= 30 days):** Use a Scikit-learn `Pipeline` with `OneHotEncoder(handle_unknown="ignore")` for `product_id` + `HistGradientBoostingRegressor` (fast, native missing-value support, supports `loss="quantile"` for upper/lower prediction intervals).
2. **Normalized Evaluation:** Evaluate models using **WMAPE** (Weighted Mean Absolute Percentage Error) or per-product MAE alongside global RMSE so high-volume items do not mask errors on slow-moving stock.
3. **Model Lifecycle:** Automatically prune old `.joblib` files in `local_data/models/`, keeping only the last 3 versions.
