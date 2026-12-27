from datetime import datetime, timezone
from pathlib import Path
import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.tree import DecisionTreeRegressor
from sqlalchemy.orm import Session

from app.core.config import settings
from app.ml.data_extraction import extract_daily_sales_dataframe
from app.ml.feature_engineering import FEATURE_COLUMNS, build_features
from app.models.ml_metadata import ModelMetadata

MIN_TRAINING_ROWS = 14


def train_and_select_best_model(db: Session, business_id: int) -> dict:
    """Train 4 local Scikit-learn models on chronological split for a specific business."""
    daily_df = extract_daily_sales_dataframe(db, business_id)
    feat_df = build_features(daily_df)

    if feat_df.empty or len(feat_df) < MIN_TRAINING_ROWS:
        return {
            "trained": False,
            "message": f"Insufficient historical sales data for ML training (need at least {MIN_TRAINING_ROWS} daily records, found {len(feat_df)}).",
            "training_rows": len(feat_df),
        }

    split_idx = int(len(feat_df) * 0.8)
    train_df = feat_df.iloc[:split_idx]
    test_df = feat_df.iloc[split_idx:]

    X_train, y_train = train_df[FEATURE_COLUMNS], train_df["quantity"]
    X_test, y_test = test_df[FEATURE_COLUMNS], test_df["quantity"]

    candidates = {
        "LinearRegression": LinearRegression(),
        "DecisionTreeRegressor": DecisionTreeRegressor(max_depth=6, random_state=42),
        "RandomForestRegressor": RandomForestRegressor(n_estimators=100, max_depth=8, random_state=42, n_jobs=-1),
        "GradientBoostingRegressor": GradientBoostingRegressor(n_estimators=100, max_depth=4, random_state=42),
    }

    best_name = None
    best_model = None
    best_metrics = None
    all_results = []

    for name, model in candidates.items():
        model.fit(X_train, y_train)
        preds = np.clip(model.predict(X_test), 0, None)
        mae = float(mean_absolute_error(y_test, preds))
        rmse = float(np.sqrt(mean_squared_error(y_test, preds)))
        r2 = float(r2_score(y_test, preds)) if len(y_test) > 1 else 0.0
        all_results.append({"algorithm": name, "mae": round(mae, 4), "rmse": round(rmse, 4), "r2": round(r2, 4)})

        if best_metrics is None or rmse < best_metrics["rmse"]:
            best_name = name
            best_model = model
            best_metrics = {"mae": mae, "rmse": rmse, "r2": r2}

    # Refit best model on full dataset for production forecasting
    best_model.fit(feat_df[FEATURE_COLUMNS], feat_df["quantity"])

    version = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    biz_dir = Path(settings.MODELS_DIR) / f"business_{business_id}"
    biz_dir.mkdir(parents=True, exist_ok=True)
    model_path = biz_dir / f"demand_model_{version}.joblib"
    joblib.dump(best_model, model_path)

    # Deactivate previous models for this business only
    db.query(ModelMetadata).filter(
        ModelMetadata.business_id == business_id,
        ModelMetadata.model_name == "demand_forecaster",
    ).update({"is_active": False})

    meta = ModelMetadata(
        business_id=business_id,
        model_name="demand_forecaster",
        algorithm=best_name,
        version=version,
        file_path=str(model_path),
        mae=round(best_metrics["mae"], 4),
        rmse=round(best_metrics["rmse"], 4),
        r2_score=round(best_metrics["r2"], 4),
        training_rows=len(feat_df),
        is_active=True,
        notes=f"Evaluated 4 models; selected {best_name} by lowest validation RMSE.",
    )
    db.add(meta)
    db.commit()
    db.refresh(meta)

    return {
        "trained": True,
        "message": f"Successfully trained and selected {best_name}.",
        "best_algorithm": best_name,
        "version": version,
        "mae": meta.mae,
        "rmse": meta.rmse,
        "r2_score": meta.r2_score,
        "training_rows": meta.training_rows,
        "candidates": all_results,
    }
