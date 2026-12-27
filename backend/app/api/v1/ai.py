from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.ml.demand_prediction import predict_product_demand
from app.ml.inventory_recommendation import generate_restock_recommendations
from app.ml.model_training import train_and_select_best_model
from app.models.ml_metadata import ModelMetadata
from app.models.user import User

router = APIRouter(prefix="/ai", tags=["Edge AI"])


@router.get("/status")
def get_ai_status(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    meta = (
        db.query(ModelMetadata)
        .filter(ModelMetadata.model_name == "demand_forecaster", ModelMetadata.is_active.is_(True))
        .order_by(ModelMetadata.trained_at.desc())
        .first()
    )
    if not meta:
        return {"model_ready": False, "message": "No trained model yet."}
    return {
        "model_ready": True,
        "algorithm": meta.algorithm,
        "version": meta.version,
        "mae": meta.mae,
        "rmse": meta.rmse,
        "r2_score": meta.r2_score,
        "training_rows": meta.training_rows,
        "trained_at": meta.trained_at.isoformat(),
    }


@router.post("/train")
def train_models(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return train_and_select_best_model(db)


@router.get("/forecast")
def get_demand_forecast(
    horizon_days: int = 7,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return predict_product_demand(db, horizon_days=horizon_days)


@router.get("/recommendations")
def get_recommendations(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return generate_restock_recommendations(db)
