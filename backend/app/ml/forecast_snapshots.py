from datetime import datetime, timezone
import numpy as np
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ml.data_extraction import extract_daily_sales_dataframe
from app.ml.demand_prediction import predict_product_demand
from app.models.forecast_snapshot import ForecastSnapshot
from app.models.product import Product


def _to_date_str(val) -> str:
    if isinstance(val, datetime):
        return val.date().isoformat()
    if hasattr(val, "isoformat"):
        return val.isoformat()[:10]
    return str(val)[:10]


def save_forecast_snapshots(db: Session, business_id: int, horizon_days: int = 7) -> dict:
    """Persist immutable daily predictions deduplicated per (business_id, product_id, target_date, model_version)."""
    forecast = predict_product_demand(db, business_id, horizon_days=horizon_days)
    if not forecast.get("model_available"):
        return {
            "model_available": False,
            "saved": 0,
            "skipped_duplicates": 0,
            "message": forecast.get("message", "No active model available."),
        }

    model_version = forecast["model_version"]
    saved = 0
    skipped = 0
    horizon = max(1, min(int(horizon_days or 7), 30))

    for pred in forecast["predictions"]:
        product_id = pred["product_id"]
        for entry in pred.get("daily_schedule", [])[:horizon]:
            date_str = entry["date"]
            t_dt = datetime.fromisoformat(date_str).replace(tzinfo=timezone.utc)
            exists = (
                db.query(ForecastSnapshot.id)
                .filter(
                    ForecastSnapshot.business_id == business_id,
                    ForecastSnapshot.product_id == product_id,
                    func.date(ForecastSnapshot.target_date) == date_str,
                    ForecastSnapshot.model_version == model_version,
                )
                .first()
            )
            if exists:
                skipped += 1
                continue

            db.add(
                ForecastSnapshot(
                    business_id=business_id,
                    product_id=product_id,
                    target_date=t_dt,
                    predicted_quantity=float(entry["predicted_quantity"]),
                    model_version=model_version,
                )
            )
            saved += 1

    db.commit()
    return {
        "model_available": True,
        "model_version": model_version,
        "saved": saved,
        "skipped_duplicates": skipped,
        "message": f"Saved {saved} new forecast snapshot(s) ({skipped} already recorded for version {model_version}).",
    }


def list_forecast_snapshots(db: Session, business_id: int, limit: int = 100) -> list[dict]:
    """List recent forecast snapshots for a business with product names."""
    rows = (
        db.query(ForecastSnapshot, Product.name)
        .join(Product, Product.id == ForecastSnapshot.product_id)
        .filter(ForecastSnapshot.business_id == business_id)
        .order_by(ForecastSnapshot.target_date.desc(), ForecastSnapshot.id.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": snap.id,
            "product_id": snap.product_id,
            "product_name": product_name,
            "target_date": _to_date_str(snap.target_date),
            "predicted_quantity": round(float(snap.predicted_quantity), 2),
            "model_version": snap.model_version,
            "created_at": snap.created_at.isoformat() if snap.created_at else None,
        }
        for snap, product_name in rows
    ]


def reconcile_forecast_snapshots(db: Session, business_id: int) -> dict:
    """Compare past forecast snapshots (target_date < today) against actual completed sales."""
    today_dt = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    snapshots = (
        db.query(ForecastSnapshot, Product.name)
        .join(Product, Product.id == ForecastSnapshot.product_id)
        .filter(
            ForecastSnapshot.business_id == business_id,
            ForecastSnapshot.target_date < today_dt,
        )
        .order_by(ForecastSnapshot.target_date.desc(), ForecastSnapshot.product_id.asc())
        .all()
    )

    if not snapshots:
        return {
            "reconciled_count": 0,
            "mae": None,
            "rmse": None,
            "bias": None,
            "records": [],
            "message": "No completed past forecast snapshots available to reconcile yet.",
        }

    daily_df = extract_daily_sales_dataframe(db, business_id)
    actual_map: dict[tuple[int, str], float] = {}
    if not daily_df.empty:
        for _, row in daily_df.iterrows():
            key = (int(row["product_id"]), str(row["date"].date()))
            actual_map[key] = float(row["quantity"])

    records = []
    y_true = []
    y_pred = []
    for snap, product_name in snapshots:
        d_str = _to_date_str(snap.target_date)
        actual_qty = actual_map.get((snap.product_id, d_str), 0.0)
        pred_qty = float(snap.predicted_quantity)
        err = pred_qty - actual_qty
        y_true.append(actual_qty)
        y_pred.append(pred_qty)
        records.append(
            {
                "snapshot_id": snap.id,
                "product_id": snap.product_id,
                "product_name": product_name,
                "target_date": d_str,
                "model_version": snap.model_version,
                "predicted_quantity": round(pred_qty, 2),
                "actual_quantity": round(actual_qty, 2),
                "absolute_error": round(abs(err), 2),
                "signed_error": round(err, 2),
            }
        )

    yt = np.array(y_true, dtype=float)
    yp = np.array(y_pred, dtype=float)
    mae = float(np.mean(np.abs(yt - yp)))
    rmse = float(np.sqrt(np.mean((yt - yp) ** 2)))
    bias = float(np.mean(yp - yt))

    return {
        "reconciled_count": len(records),
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "bias": round(bias, 4),
        "records": records,
        "message": f"Reconciled {len(records)} past forecast snapshot(s) against actual completed sales.",
    }
