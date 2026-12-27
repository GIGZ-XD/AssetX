from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.database.connection import get_db
from app.ml.demand_prediction import predict_product_demand
from app.ml.inventory_recommendation import generate_restock_recommendations
from app.ml.model_training import train_and_select_best_model
from app.models.business import Business
from app.models.ml_metadata import ModelMetadata

router = APIRouter(prefix="/ai", tags=["Edge AI"])


@router.get("/status")
def get_ai_status(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    meta = (
        db.query(ModelMetadata)
        .filter(
            ModelMetadata.business_id == biz.id,
            ModelMetadata.model_name == "demand_forecaster",
            ModelMetadata.is_active.is_(True),
        )
        .order_by(ModelMetadata.trained_at.desc())
        .first()
    )
    if not meta:
        return {"model_ready": False, "business_id": biz.id, "message": "No trained model yet for this business."}
    return {
        "model_ready": True,
        "business_id": biz.id,
        "algorithm": meta.algorithm,
        "version": meta.version,
        "mae": meta.mae,
        "rmse": meta.rmse,
        "r2_score": meta.r2_score,
        "training_rows": meta.training_rows,
        "trained_at": meta.trained_at.isoformat(),
    }


@router.post("/train")
def train_models(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    return train_and_select_best_model(db, biz.id)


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
