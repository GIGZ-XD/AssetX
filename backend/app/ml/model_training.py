from sqlalchemy.orm import Session

from app.ml.data_extraction import extract_daily_sales_dataframe
from app.ml.feature_engineering import FEATURE_COLUMNS, build_features
from app.ml.model_evaluation import walk_forward_evaluate
from app.ml.model_manager import save_model_atomically

MIN_TRAINING_ROWS = 14
MIN_DISTINCT_DATES = 7


def assess_data_sufficiency(db: Session, business_id: int) -> dict:
    """Assess whether a business has enough historical sales data for V3 walk-forward ML."""
    daily_df = extract_daily_sales_dataframe(db, business_id)
    if daily_df.empty:
        return {
            "sufficient": False,
            "tier": "insufficient",
            "distinct_dates": 0,
            "total_rows": 0,
            "product_count": 0,
            "min_date": None,
            "max_date": None,
            "recommended_action": "Record more daily sales or import historical sales to enable ML forecasting.",
            "message": "No historical sales data available for this business.",
        }

    feat_df = build_features(daily_df)
    distinct_dates = int(feat_df["date"].nunique()) if not feat_df.empty else 0
    total_rows = int(len(feat_df))
    product_count = int(feat_df["product_id"].nunique()) if not feat_df.empty else 0
    min_date = str(feat_df["date"].min().date()) if not feat_df.empty else None
    max_date = str(feat_df["date"].max().date()) if not feat_df.empty else None

    if total_rows < MIN_TRAINING_ROWS or distinct_dates < MIN_DISTINCT_DATES:
        return {
            "sufficient": False,
            "tier": "insufficient",
            "distinct_dates": distinct_dates,
            "total_rows": total_rows,
            "product_count": product_count,
            "min_date": min_date,
            "max_date": max_date,
            "recommended_action": (
                f"Need at least {MIN_DISTINCT_DATES} distinct sales dates and {MIN_TRAINING_ROWS} product-day rows "
                f"(currently {distinct_dates} dates, {total_rows} rows)."
            ),
            "message": f"Insufficient historical sales data ({distinct_dates} distinct dates, {total_rows} rows).",
        }

    if distinct_dates < 28:
        tier = "minimal"
        msg = f"Minimal history ({distinct_dates} distinct dates). Walk-forward validation uses short windows; accuracy improves after 28+ days."
    elif distinct_dates < 60:
        tier = "standard"
        msg = f"Standard history ({distinct_dates} distinct dates). Multi-fold walk-forward validation enabled."
    else:
        tier = "rich"
        msg = f"Rich history ({distinct_dates} distinct dates). Full expanding-window walk-forward validation enabled."

    return {
        "sufficient": True,
        "tier": tier,
        "distinct_dates": distinct_dates,
        "total_rows": total_rows,
        "product_count": product_count,
        "min_date": min_date,
        "max_date": max_date,
        "recommended_action": "Ready for model training and evaluation.",
        "message": msg,
    }


def train_and_select_best_model(db: Session, business_id: int) -> dict:
    """Train and evaluate V3 ML + baseline candidates using walk-forward validation for a business."""
    daily_df = extract_daily_sales_dataframe(db, business_id)
    feat_df = build_features(daily_df)

    distinct_dates = int(feat_df["date"].nunique()) if not feat_df.empty else 0
    if feat_df.empty or len(feat_df) < MIN_TRAINING_ROWS or distinct_dates < MIN_DISTINCT_DATES:
        return {
            "trained": False,
            "message": (
                f"Insufficient historical sales data for ML training "
                f"(need at least {MIN_TRAINING_ROWS} rows across {MIN_DISTINCT_DATES} distinct dates, "
                f"found {len(feat_df)} rows across {distinct_dates} dates)."
            ),
            "training_rows": int(len(feat_df)),
            "distinct_dates": distinct_dates,
        }

    results, best_name, best_model = walk_forward_evaluate(feat_df)
    if best_model is None or not results:
        return {
            "trained": False,
            "message": "Walk-forward evaluation could not produce a valid model on the available date splits.",
            "training_rows": int(len(feat_df)),
            "distinct_dates": distinct_dates,
        }

    best_metrics = next((r for r in results if r["algorithm"] == best_name), results[0])

    # Refit winning model/pipeline on the full historical feature matrix
    best_model.fit(feat_df[FEATURE_COLUMNS], feat_df["quantity"])

    meta = save_model_atomically(
        db=db,
        business_id=business_id,
        model=best_model,
        algorithm=best_name,
        metrics=best_metrics,
        training_rows=int(len(feat_df)),
        candidates=results,
    )

    return {
        "trained": True,
        "message": f"Successfully trained and selected {best_name} via walk-forward validation.",
        "best_algorithm": best_name,
        "version": meta.version,
        "mae": meta.mae,
        "rmse": meta.rmse,
        "r2_score": meta.r2_score,
        "wape": best_metrics.get("wape"),
        "mase": best_metrics.get("mase"),
        "bias": best_metrics.get("bias"),
        "training_rows": meta.training_rows,
        "distinct_dates": distinct_dates,
        "candidates": results,
    }
