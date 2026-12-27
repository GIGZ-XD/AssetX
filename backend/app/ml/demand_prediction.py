from datetime import datetime, timedelta, timezone
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.ml.data_extraction import extract_daily_sales_dataframe
from app.ml.feature_engineering import FEATURE_COLUMNS, build_features
from app.models.ml_metadata import ModelMetadata
from app.models.product import Product


def predict_product_demand(db: Session, business_id: int, horizon_days: int = 7) -> dict:
    """Predict future demand per product using the business's active Joblib model."""
    meta = (
        db.query(ModelMetadata)
        .filter(
            ModelMetadata.business_id == business_id,
            ModelMetadata.model_name == "demand_forecaster",
            ModelMetadata.is_active.is_(True),
        )
        .order_by(ModelMetadata.trained_at.desc())
        .first()
    )
    if not meta or not Path(meta.file_path).exists():
        return {
            "model_available": False,
            "message": "No trained Edge AI model found for this business. Train the model first once sufficient sales history exists.",
            "predictions": [],
        }

    model = joblib.load(meta.file_path)
    daily_df = extract_daily_sales_dataframe(db, business_id)
    feat_df = build_features(daily_df)
    products = db.query(Product).filter(Product.business_id == business_id, Product.is_archived.is_(False)).all()

    today = pd.Timestamp(datetime.now(timezone.utc).date())
    predictions = []

    for product in products:
        p_hist = feat_df[feat_df["product_id"] == product.id].sort_values("date")
        if p_hist.empty:
            lag_1 = 0.0
            lag_7 = 0.0
            rolling_7 = 0.0
        else:
            lag_1 = float(p_hist["quantity"].iloc[-1])
            lag_7 = float(p_hist["quantity"].iloc[-7]) if len(p_hist) >= 7 else lag_1
            rolling_7 = float(p_hist["quantity"].tail(7).mean())

        daily_preds = []
        for d in range(1, horizon_days + 1):
            target_date = today + timedelta(days=d)
            X_pred = pd.DataFrame(
                [
                    {
                        "product_id": product.id,
                        "day_of_week": target_date.dayofweek,
                        "month": target_date.month,
                        "lag_1": lag_1,
                        "lag_7": lag_7,
                        "rolling_mean_7": rolling_7,
                    }
                ]
            )[FEATURE_COLUMNS]
            pred_val = float(np.clip(model.predict(X_pred)[0], 0, None))
            daily_preds.append(pred_val)
            lag_1 = pred_val

        next_1d = round(daily_preds[0], 2) if daily_preds else 0.0
        next_7d = round(sum(daily_preds[:7]), 2)
        next_30d = round(sum(daily_preds) * (30.0 / horizon_days), 2) if horizon_days < 30 else round(sum(daily_preds[:30]), 2)

        predictions.append(
            {
                "product_id": product.id,
                "product_name": product.name,
                "sku": product.sku,
                "current_stock": product.current_stock,
                "predicted_next_day": next_1d,
                "predicted_next_7_days": next_7d,
                "predicted_next_30_days": next_30d,
            }
        )

    return {
        "model_available": True,
        "algorithm": meta.algorithm,
        "model_version": meta.version,
        "trained_at": meta.trained_at.isoformat(),
        "predictions": predictions,
    }
