import json
import os
from datetime import datetime, timezone
from pathlib import Path
import joblib
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.ml_metadata import ModelMetadata

FEATURE_SCHEMA_VERSION = "v3"


def get_business_model_dir(business_id: int) -> Path:
    d = Path(settings.MODELS_DIR) / f"business_{business_id}"
    d.mkdir(parents=True, exist_ok=True)
    return d


def save_model_atomically(
    db: Session,
    business_id: int,
    model: object,
    algorithm: str,
    metrics: dict,
    training_rows: int,
    candidates: list[dict],
) -> ModelMetadata:
    version = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    biz_dir = get_business_model_dir(business_id)
    final_path = biz_dir / f"demand_model_{version}.joblib"
    if final_path.exists():
        version = f"{version}_{datetime.now(timezone.utc).strftime('%f')[:3]}"
        final_path = biz_dir / f"demand_model_{version}.joblib"
    tmp_path = biz_dir / f"demand_model_{version}.joblib.tmp"

    joblib.dump({"model": model, "schema_version": FEATURE_SCHEMA_VERSION}, tmp_path)
    os.replace(tmp_path, final_path)

    db.query(ModelMetadata).filter(
        ModelMetadata.business_id == business_id,
        ModelMetadata.model_name == "demand_forecaster",
    ).update({"is_active": False})

    meta = ModelMetadata(
        business_id=business_id,
        model_name="demand_forecaster",
        algorithm=algorithm,
        version=version,
        file_path=str(final_path),
        mae=metrics["mae"],
        rmse=metrics["rmse"],
        r2_score=metrics["r2"],
        training_rows=training_rows,
        is_active=True,
        notes=json.dumps({
            "schema_version": FEATURE_SCHEMA_VERSION,
            "wape": metrics.get("wape"),
            "mase": metrics.get("mase"),
            "bias": metrics.get("bias"),
            "candidates": candidates,
        }),
    )
    db.add(meta)
    db.commit()
    db.refresh(meta)

    # Retain last 3 validated model artifacts on disk per business
    all_metas = (
        db.query(ModelMetadata)
        .filter(ModelMetadata.business_id == business_id, ModelMetadata.model_name == "demand_forecaster")
        .order_by(ModelMetadata.trained_at.desc(), ModelMetadata.id.desc())
        .all()
    )
    for old in all_metas[3:]:
        p = Path(old.file_path)
        if p.exists():
            try:
                p.unlink()
            except OSError:
                pass

    return meta


def load_active_model(db: Session, business_id: int) -> tuple[ModelMetadata | None, object | None]:
    meta = (
        db.query(ModelMetadata)
        .filter(
            ModelMetadata.business_id == business_id,
            ModelMetadata.model_name == "demand_forecaster",
            ModelMetadata.is_active.is_(True),
        )
        .order_by(ModelMetadata.trained_at.desc(), ModelMetadata.id.desc())
        .first()
    )
    if not meta or not Path(meta.file_path).exists():
        return None, None
    loaded = joblib.load(meta.file_path)
    if isinstance(loaded, dict) and "model" in loaded:
        return meta, loaded["model"]
    return meta, loaded


def list_model_history(db: Session, business_id: int, limit: int = 20) -> list[dict]:
    metas = (
        db.query(ModelMetadata)
        .filter(
            ModelMetadata.business_id == business_id,
            ModelMetadata.model_name == "demand_forecaster",
        )
        .order_by(ModelMetadata.trained_at.desc(), ModelMetadata.id.desc())
        .limit(limit)
        .all()
    )
    history = []
    for m in metas:
        parsed_notes = {}
        if m.notes:
            try:
                parsed_notes = json.loads(m.notes)
            except (ValueError, TypeError):
                parsed_notes = {}
        history.append(
            {
                "version": m.version,
                "algorithm": m.algorithm,
                "mae": m.mae,
                "rmse": m.rmse,
                "r2_score": m.r2_score,
                "wape": parsed_notes.get("wape"),
                "mase": parsed_notes.get("mase"),
                "bias": parsed_notes.get("bias"),
                "training_rows": m.training_rows,
                "is_active": bool(m.is_active),
                "artifact_available": bool(m.file_path and Path(m.file_path).exists()),
                "trained_at": m.trained_at.isoformat() if m.trained_at else None,
            }
        )
    return history


def rollback_model_version(db: Session, business_id: int, version: str) -> dict:
    target = (
        db.query(ModelMetadata)
        .filter(
            ModelMetadata.business_id == business_id,
            ModelMetadata.model_name == "demand_forecaster",
            ModelMetadata.version == version,
        )
        .first()
    )
    if not target:
        return {"rolled_back": False, "message": f"Model version '{version}' not found for this business."}
    if not target.file_path or not Path(target.file_path).exists():
        return {"rolled_back": False, "message": f"Model artifact for version '{version}' is no longer on disk."}

    db.query(ModelMetadata).filter(
        ModelMetadata.business_id == business_id,
        ModelMetadata.model_name == "demand_forecaster",
    ).update({"is_active": False})
    target.is_active = True
    db.commit()
    db.refresh(target)
    return {
        "rolled_back": True,
        "version": target.version,
        "algorithm": target.algorithm,
        "mae": target.mae,
        "rmse": target.rmse,
        "r2_score": target.r2_score,
        "message": f"Rolled back active model to version {target.version} ({target.algorithm}).",
    }
