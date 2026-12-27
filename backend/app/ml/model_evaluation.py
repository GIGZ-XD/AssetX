import time
import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from sklearn.tree import DecisionTreeRegressor

from app.ml.feature_engineering import CATEGORICAL_FEATURES, FEATURE_COLUMNS


class StatisticalBaseline(BaseEstimator, RegressorMixin):
    """Lightweight statistical baseline compatible with Scikit-learn Pipeline/predict."""

    def __init__(self, col_name: str = "rolling_mean_7"):
        self.col_name = col_name

    def fit(self, X, y=None):
        return self

    def predict(self, X):
        if isinstance(X, pd.DataFrame):
            return np.clip(X[self.col_name].to_numpy(dtype=float), 0, None)
        return np.zeros(len(X), dtype=float)


def build_candidate_pipelines() -> dict[str, object]:
    """Return all statistical baselines and CPU-friendly ML Pipeline candidates."""
    def make_pipe(estimator):
        pre = ColumnTransformer(
            transformers=[
                ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURES),
            ],
            remainder="passthrough",
        )
        return Pipeline([("preprocessor", pre), ("regressor", estimator)])

    return {
        "Baseline_PrevDay": StatisticalBaseline("lag_1"),
        "Baseline_MA7": StatisticalBaseline("rolling_mean_7"),
        "Baseline_MA14": StatisticalBaseline("rolling_mean_14"),
        "Baseline_SeasonalNaive7": StatisticalBaseline("lag_7"),
        "LinearRegression": make_pipe(LinearRegression()),
        "Ridge": make_pipe(Ridge(alpha=1.0)),
        "DecisionTreeRegressor": make_pipe(DecisionTreeRegressor(max_depth=6, random_state=42)),
        "RandomForestRegressor": make_pipe(RandomForestRegressor(n_estimators=80, max_depth=8, random_state=42, n_jobs=-1)),
        "ExtraTreesRegressor": make_pipe(ExtraTreesRegressor(n_estimators=80, max_depth=8, random_state=42, n_jobs=-1)),
        "GradientBoostingRegressor": make_pipe(GradientBoostingRegressor(n_estimators=80, max_depth=4, random_state=42)),
        "HistGradientBoostingRegressor": make_pipe(HistGradientBoostingRegressor(max_iter=80, max_depth=6, random_state=42)),
    }


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray, train_y: np.ndarray | None = None) -> dict:
    y_pred = np.clip(y_pred, 0, None)
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred)) if len(y_true) > 1 and np.var(y_true) > 0 else 0.0
    total_actual = float(np.sum(np.abs(y_true)))
    wape = float(np.sum(np.abs(y_true - y_pred)) / total_actual) if total_actual > 0 else 0.0
    bias = float(np.mean(y_pred - y_true))

    mase = None
    if train_y is not None and len(train_y) > 1:
        naive_err = float(np.mean(np.abs(np.diff(train_y))))
        if naive_err > 0:
            mase = round(mae / naive_err, 4)

    return {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "r2": round(r2, 4),
        "wape": round(wape, 4),
        "mase": mase,
        "bias": round(bias, 4),
    }


def walk_forward_evaluate(feat_df: pd.DataFrame) -> tuple[list[dict], str, object]:
    """Date-based expanding-window walk-forward validation across all candidates."""
    unique_dates = sorted(feat_df["date"].unique())
    n_dates = len(unique_dates)

    # Create up to 3 expanding-window folds by distinct dates
    if n_dates >= 28:
        step = max(n_dates // 6, 4)
        split_points = [n_dates - 3 * step, n_dates - 2 * step, n_dates - step]
        folds = []
        for sp in split_points:
            train_dates = set(unique_dates[:sp])
            val_dates = set(unique_dates[sp : sp + step])
            if train_dates and val_dates:
                folds.append((train_dates, val_dates))
    else:
        sp = max(int(n_dates * 0.75), 1)
        folds = [(set(unique_dates[:sp]), set(unique_dates[sp:]))]

    candidates = build_candidate_pipelines()
    results = []

    for name, model in candidates.items():
        t0 = time.perf_counter()
        all_y_true = []
        all_y_pred = []
        last_train_y = None

        for train_dates, val_dates in folds:
            tr = feat_df[feat_df["date"].isin(train_dates)]
            va = feat_df[feat_df["date"].isin(val_dates)]
            if tr.empty or va.empty:
                continue
            X_tr, y_tr = tr[FEATURE_COLUMNS], tr["quantity"].to_numpy(dtype=float)
            X_va, y_va = va[FEATURE_COLUMNS], va["quantity"].to_numpy(dtype=float)
            model.fit(X_tr, y_tr)
            preds = np.clip(model.predict(X_va), 0, None)
            all_y_true.append(y_va)
            all_y_pred.append(preds)
            last_train_y = y_tr

        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        y_true_cat = np.concatenate(all_y_true)
        y_pred_cat = np.concatenate(all_y_pred)
        metrics = compute_metrics(y_true_cat, y_pred_cat, train_y=last_train_y)
        results.append({
            "algorithm": name,
            **metrics,
            "training_time_ms": elapsed_ms,
            "folds": len(folds),
        })

    results.sort(key=lambda r: (r["rmse"], r["mae"]))
    best_name = results[0]["algorithm"]
    best_model = candidates[best_name]
    return results, best_name, best_model


def compute_historical_backtest(feat_df: pd.DataFrame, algorithm_name: str | None = None) -> dict:
    """Run expanding-window walk-forward out-of-sample evaluation for fold metrics and historical backtest records."""
    if feat_df.empty or feat_df["date"].nunique() < 7:
        return {"available": False, "fold_metrics": [], "records": [], "summary": None}

    unique_dates = sorted(feat_df["date"].unique())
    n_dates = len(unique_dates)
    if n_dates >= 28:
        step = max(n_dates // 6, 4)
        split_points = [n_dates - 3 * step, n_dates - 2 * step, n_dates - step]
        folds = []
        for sp in split_points:
            train_dates = set(unique_dates[:sp])
            val_dates = set(unique_dates[sp : sp + step])
            if train_dates and val_dates:
                folds.append((train_dates, val_dates))
    else:
        sp = max(int(n_dates * 0.75), 1)
        folds = [(set(unique_dates[:sp]), set(unique_dates[sp:]))]

    candidates = build_candidate_pipelines()
    algo = algorithm_name if algorithm_name in candidates else "RandomForestRegressor"
    model = candidates[algo]

    fold_metrics = []
    records = []
    all_y_true = []
    all_y_pred = []

    for idx, (train_dates, val_dates) in enumerate(folds, start=1):
        tr = feat_df[feat_df["date"].isin(train_dates)]
        va = feat_df[feat_df["date"].isin(val_dates)].sort_values(["date", "product_id"])
        if tr.empty or va.empty:
            continue
        X_tr, y_tr = tr[FEATURE_COLUMNS], tr["quantity"].to_numpy(dtype=float)
        X_va, y_va = va[FEATURE_COLUMNS], va["quantity"].to_numpy(dtype=float)
        model.fit(X_tr, y_tr)
        preds = np.clip(model.predict(X_va), 0, None)
        fm = compute_metrics(y_va, preds, train_y=y_tr)
        v_dates_sorted = sorted(val_dates)
        fold_metrics.append({
            "fold": f"Fold {idx}",
            "train_days": len(train_dates),
            "val_days": len(val_dates),
            "val_start": str(pd.Timestamp(v_dates_sorted[0]).date()),
            "val_end": str(pd.Timestamp(v_dates_sorted[-1]).date()),
            **fm,
        })
        all_y_true.append(y_va)
        all_y_pred.append(preds)
        for (_, row), pred_q in zip(va.iterrows(), preds):
            act_q = float(row["quantity"])
            p_q = float(pred_q)
            records.append({
                "date": str(pd.Timestamp(row["date"]).date()),
                "product_id": int(row["product_id"]),
                "product_name": str(row["product_name"]),
                "fold": f"Fold {idx}",
                "predicted_quantity": round(p_q, 2),
                "actual_quantity": round(act_q, 2),
                "absolute_error": round(abs(p_q - act_q), 2),
                "signed_error": round(p_q - act_q, 2),
            })

    if not all_y_true:
        return {"available": False, "fold_metrics": [], "records": [], "summary": None}

    summary = compute_metrics(np.concatenate(all_y_true), np.concatenate(all_y_pred))
    return {
        "available": True,
        "algorithm": algo,
        "fold_metrics": fold_metrics,
        "summary": summary,
        "records": records,
    }
