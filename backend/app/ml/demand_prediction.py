from datetime import datetime, timedelta, timezone
import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.ml.data_extraction import extract_daily_sales_dataframe
from app.ml.feature_engineering import FEATURE_COLUMNS, build_features
from app.ml.model_manager import load_active_model
from app.models.product import Product


def _build_step_features(
    product_id: int,
    target_date: pd.Timestamp,
    history_vals: list[float],
    days_since_sale: int,
) -> dict:
    """Compute all 17 V3 features for a single recursive forecast step."""
    dow = int(target_date.day_of_week)
    r7 = float(np.mean(history_vals[-7:]))
    r14 = float(np.mean(history_vals[-14:]))
    r28 = float(np.mean(history_vals[-28:]))
    r7_std = float(np.std(history_vals[-7:], ddof=1)) if len(history_vals[-7:]) > 1 else 0.0
    return {
        "product_id": product_id,
        "day_of_week": dow,
        "day_of_month": int(target_date.day),
        "month": int(target_date.month),
        "is_weekend": 1 if dow >= 5 else 0,
        "dow_sin": float(np.sin(2 * np.pi * dow / 7.0)),
        "dow_cos": float(np.cos(2 * np.pi * dow / 7.0)),
        "lag_1": float(history_vals[-1]),
        "lag_7": float(history_vals[-7]),
        "lag_14": float(history_vals[-14]),
        "lag_28": float(history_vals[-28]),
        "rolling_mean_7": r7,
        "rolling_mean_14": r14,
        "rolling_mean_28": r28,
        "rolling_std_7": r7_std,
        "recent_trend": r7 - r28,
        "days_since_last_sale": int(days_since_sale),
    }


def predict_product_demand(db: Session, business_id: int, horizon_days: int = 7) -> dict:
    """Predict future demand per product using recursive 30-day simulation and V3 features."""
    meta, model = load_active_model(db, business_id)
    if not meta or model is None:
        return {
            "model_available": False,
            "message": "No trained Edge AI model found for this business. Train the model first once sufficient sales history exists.",
            "predictions": [],
        }

    today = pd.Timestamp(datetime.now(timezone.utc).date())
    daily_df = extract_daily_sales_dataframe(db, business_id)
    feat_df = build_features(daily_df, pad_to_date=today)
    products = (
        db.query(Product)
        .filter(Product.business_id == business_id, Product.is_archived.is_(False))
        .all()
    )

    sim_horizon = max(int(horizon_days or 7), 30)
    predictions = []

    for product in products:
        p_hist = (
            feat_df[feat_df["product_id"] == product.id].sort_values("date")
            if not feat_df.empty
            else pd.DataFrame()
        )
        cold_start = p_hist.empty or float(p_hist["quantity"].sum()) == 0.0

        if p_hist.empty:
            history_vals = [0.0] * 28
            days_since = 30
        else:
            history_vals = [float(v) for v in p_hist["quantity"].tail(28).tolist()]
            while len(history_vals) < 28:
                history_vals.insert(0, 0.0)
            nonzero = p_hist[p_hist["quantity"] > 0]
            if nonzero.empty:
                days_since = 30
            else:
                last_sale_date = pd.Timestamp(nonzero["date"].max())
                days_since = max(1, int((today - last_sale_date).days))

        daily_preds = []
        daily_schedule = []
        for d in range(1, sim_horizon + 1):
            target_date = today + timedelta(days=d)
            row = _build_step_features(product.id, target_date, history_vals, days_since)
            X_pred = pd.DataFrame([row])[FEATURE_COLUMNS]
            pred_val = float(np.clip(model.predict(X_pred)[0], 0.0, None))
            daily_preds.append(pred_val)
            daily_schedule.append(
                {"date": str(target_date.date()), "predicted_quantity": round(pred_val, 2)}
            )
            history_vals.append(pred_val)
            if pred_val >= 0.5:
                days_since = 1
            else:
                days_since += 1

        next_1d = round(daily_preds[0], 2) if daily_preds else 0.0
        next_7d = round(sum(daily_preds[:7]), 2)
        next_14d = round(sum(daily_preds[:14]), 2)
        next_30d = round(sum(daily_preds[:30]), 2)

        unit_price = float(product.selling_price)
        unit_cost = float(product.purchase_price)
        unit_margin = unit_price - unit_cost

        predictions.append(
            {
                "product_id": product.id,
                "product_name": product.name,
                "sku": product.sku,
                "current_stock": product.current_stock,
                "cold_start": cold_start,
                "predicted_next_day": next_1d,
                "predicted_next_7_days": next_7d,
                "predicted_next_14_days": next_14d,
                "predicted_next_30_days": next_30d,
                "projected_revenue_7d": round(next_7d * unit_price, 2),
                "projected_revenue_14d": round(next_14d * unit_price, 2),
                "projected_revenue_30d": round(next_30d * unit_price, 2),
                "projected_cogs_7d": round(next_7d * unit_cost, 2),
                "projected_cogs_14d": round(next_14d * unit_cost, 2),
                "projected_cogs_30d": round(next_30d * unit_cost, 2),
                "projected_profit_7d": round(next_7d * unit_margin, 2),
                "projected_profit_14d": round(next_14d * unit_margin, 2),
                "projected_profit_30d": round(next_30d * unit_margin, 2),
                "daily_schedule": daily_schedule,
            }
        )

    totals = {
        "projected_revenue_7d": round(sum(p["projected_revenue_7d"] for p in predictions), 2),
        "projected_revenue_14d": round(sum(p["projected_revenue_14d"] for p in predictions), 2),
        "projected_revenue_30d": round(sum(p["projected_revenue_30d"] for p in predictions), 2),
        "projected_cogs_7d": round(sum(p["projected_cogs_7d"] for p in predictions), 2),
        "projected_cogs_14d": round(sum(p["projected_cogs_14d"] for p in predictions), 2),
        "projected_cogs_30d": round(sum(p["projected_cogs_30d"] for p in predictions), 2),
        "projected_profit_7d": round(sum(p["projected_profit_7d"] for p in predictions), 2),
        "projected_profit_14d": round(sum(p["projected_profit_14d"] for p in predictions), 2),
        "projected_profit_30d": round(sum(p["projected_profit_30d"] for p in predictions), 2),
    }

    return {
        "model_available": True,
        "algorithm": meta.algorithm,
        "model_version": meta.version,
        "trained_at": meta.trained_at.isoformat() if meta.trained_at else None,
        "totals": totals,
        "predictions": predictions,
    }
