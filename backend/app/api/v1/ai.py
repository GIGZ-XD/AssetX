import json
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.database.connection import get_db
from app.ml.data_extraction import extract_daily_sales_dataframe
from app.ml.demand_prediction import predict_product_demand
from app.ml.feature_engineering import FEATURE_COLUMNS, build_features
from app.ml.forecast_snapshots import (
    list_forecast_snapshots,
    reconcile_forecast_snapshots,
    save_forecast_snapshots,
)
from app.ml.inventory_recommendation import generate_restock_recommendations
from app.ml.model_evaluation import compute_historical_backtest
from app.ml.model_manager import list_model_history, rollback_model_version
from app.ml.model_training import assess_data_sufficiency, train_and_select_best_model
from app.models.business import Business
from app.models.ml_metadata import ModelMetadata

router = APIRouter(prefix="/ai", tags=["Edge AI"])


def _parse_notes(notes: str | None) -> dict:
    if not notes:
        return {}
    try:
        parsed = json.loads(notes)
        return parsed if isinstance(parsed, dict) else {}
    except (ValueError, TypeError):
        return {}


@router.get("/status")
def get_ai_status(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    meta = (
        db.query(ModelMetadata)
        .filter(
            ModelMetadata.business_id == biz.id,
            ModelMetadata.model_name == "demand_forecaster",
            ModelMetadata.is_active.is_(True),
        )
        .order_by(ModelMetadata.trained_at.desc(), ModelMetadata.id.desc())
        .first()
    )
    if not meta:
        return {"model_ready": False, "business_id": biz.id, "message": "No trained model yet for this business."}
    notes_data = _parse_notes(meta.notes)
    candidates = notes_data.get("candidates", [])
    winner_row = next((c for c in candidates if c.get("algorithm") == meta.algorithm), None)
    suf = assess_data_sufficiency(db, biz.id)
    return {
        "model_ready": True,
        "business_id": biz.id,
        "algorithm": meta.algorithm,
        "version": meta.version,
        "mae": meta.mae,
        "rmse": meta.rmse,
        "r2_score": meta.r2_score,
        "wape": notes_data.get("wape"),
        "mase": notes_data.get("mase"),
        "bias": notes_data.get("bias"),
        "schema_version": notes_data.get("schema_version", "v2"),
        "feature_count": len(FEATURE_COLUMNS),
        "candidate_count": len(candidates) if candidates else 11,
        "validation_method": "Expanding-window walk-forward",
        "training_duration_ms": winner_row.get("training_time_ms") if winner_row else None,
        "min_date": suf.get("min_date"),
        "max_date": suf.get("max_date"),
        "training_rows": meta.training_rows,
        "trained_at": meta.trained_at.isoformat(),
    }


@router.get("/sufficiency")
def get_data_sufficiency(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    return assess_data_sufficiency(db, biz.id)


@router.post("/train")
def train_models(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    return train_and_select_best_model(db, biz.id)


@router.get("/comparison")
def get_model_comparison(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    meta = (
        db.query(ModelMetadata)
        .filter(
            ModelMetadata.business_id == biz.id,
            ModelMetadata.model_name == "demand_forecaster",
            ModelMetadata.is_active.is_(True),
        )
        .order_by(ModelMetadata.trained_at.desc(), ModelMetadata.id.desc())
        .first()
    )
    if not meta:
        return {"model_ready": False, "business_id": biz.id, "candidates": []}
    notes_data = _parse_notes(meta.notes)
    return {
        "model_ready": True,
        "business_id": biz.id,
        "active_algorithm": meta.algorithm,
        "version": meta.version,
        "candidates": notes_data.get("candidates", []),
    }


@router.get("/history")
def get_model_history(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    return {"business_id": biz.id, "versions": list_model_history(db, biz.id)}


@router.post("/rollback/{version}")
def rollback_model(
    version: str,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    result = rollback_model_version(db, biz.id, version)
    if not result.get("rolled_back"):
        raise HTTPException(status_code=404, detail=result.get("message", "Model version not found."))
    return result


@router.get("/forecast")
def get_demand_forecast(
    horizon_days: int = 7,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return predict_product_demand(db, biz.id, horizon_days=horizon_days)


@router.get("/recommendations")
def get_recommendations(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    return generate_restock_recommendations(db, biz.id)


@router.get("/snapshots")
def get_snapshots(
    limit: int = 100,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return {"business_id": biz.id, "snapshots": list_forecast_snapshots(db, biz.id, limit=limit)}


@router.post("/snapshots")
def create_snapshots(
    horizon_days: int = 7,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return save_forecast_snapshots(db, biz.id, horizon_days=horizon_days)


@router.post("/snapshots/reconcile")
def reconcile_snapshots(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    return reconcile_forecast_snapshots(db, biz.id)


@router.get("/historical-demand")
def get_historical_demand(
    days: int = 60,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    daily_df = extract_daily_sales_dataframe(db, biz.id)
    if daily_df.empty:
        return {"business_id": biz.id, "series": []}
    cutoff = datetime.now(timezone.utc).date() - timedelta(days=max(1, min(days, 365)))
    filtered = daily_df[daily_df["date"].dt.date >= cutoff].sort_values(["date", "product_id"])
    return {
        "business_id": biz.id,
        "series": [
            {
                "date": str(row["date"].date()),
                "product_id": int(row["product_id"]),
                "product_name": str(row["product_name"]),
                "quantity": float(row["quantity"]),
            }
            for _, row in filtered.iterrows()
        ],
    }


@router.get("/backtest")
def get_historical_backtest(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    meta = (
        db.query(ModelMetadata)
        .filter(
            ModelMetadata.business_id == biz.id,
            ModelMetadata.model_name == "demand_forecaster",
            ModelMetadata.is_active.is_(True),
        )
        .order_by(ModelMetadata.trained_at.desc(), ModelMetadata.id.desc())
        .first()
    )
    daily_df = extract_daily_sales_dataframe(db, biz.id)
    if daily_df.empty:
        return {"available": False, "fold_metrics": [], "records": [], "summary": None}
    feat_df = build_features(daily_df)
    algo = meta.algorithm if meta else None
    return compute_historical_backtest(feat_df, algorithm_name=algo)
