import math
import pandas as pd

CATEGORICAL_FEATURES = ["product_id"]
NUMERIC_FEATURES = [
    "day_of_week",
    "day_of_month",
    "month",
    "is_weekend",
    "dow_sin",
    "dow_cos",
    "lag_1",
    "lag_7",
    "lag_14",
    "lag_28",
    "rolling_mean_7",
    "rolling_mean_14",
    "rolling_mean_28",
    "rolling_std_7",
    "recent_trend",
    "days_since_last_sale",
]
FEATURE_COLUMNS = CATEGORICAL_FEATURES + NUMERIC_FEATURES


def build_features(daily_df: pd.DataFrame, pad_to_date: pd.Timestamp | None = None) -> pd.DataFrame:
    """Build leakage-free calendar, lag, and rolling features on continuous daily series."""
    if daily_df.empty:
        return pd.DataFrame()

    global_max = pad_to_date if pad_to_date is not None else daily_df["date"].max()
    frames = []

    for product_id, group in daily_df.groupby("product_id"):
        g = group.sort_values("date").copy()
        end_dt = max(g["date"].max(), global_max)
        idx = pd.date_range(g["date"].min(), end_dt, freq="D")
        g = g.set_index("date").reindex(idx).fillna({"product_id": product_id, "quantity": 0})
        g.index.name = "date"
        g = g.reset_index()

        g["product_id"] = g["product_id"].astype(int)
        g["day_of_week"] = g["date"].dt.day_of_week
        g["day_of_month"] = g["date"].dt.day
        g["month"] = g["date"].dt.month
        g["is_weekend"] = (g["day_of_week"] >= 5).astype(int)
        g["dow_sin"] = g["day_of_week"].apply(lambda d: math.sin(2 * math.pi * d / 7.0))
        g["dow_cos"] = g["day_of_week"].apply(lambda d: math.cos(2 * math.pi * d / 7.0))

        shifted = g["quantity"].shift(1)
        g["lag_1"] = shifted.fillna(0.0)
        g["lag_7"] = g["quantity"].shift(7).fillna(0.0)
        g["lag_14"] = g["quantity"].shift(14).fillna(0.0)
        g["lag_28"] = g["quantity"].shift(28).fillna(0.0)

        g["rolling_mean_7"] = shifted.rolling(window=7, min_periods=1).mean().fillna(0.0)
        g["rolling_mean_14"] = shifted.rolling(window=14, min_periods=1).mean().fillna(0.0)
        g["rolling_mean_28"] = shifted.rolling(window=28, min_periods=1).mean().fillna(0.0)
        g["rolling_std_7"] = shifted.rolling(window=7, min_periods=1).std().fillna(0.0)
        g["recent_trend"] = g["rolling_mean_7"] - g["rolling_mean_28"]

        # Days since last non-zero sale strictly prior to current row
        days_since = []
        last_sale_idx = None
        qty_vals = g["quantity"].tolist()
        for i in range(len(qty_vals)):
            if last_sale_idx is None:
                days_since.append(0)
            else:
                days_since.append(i - last_sale_idx)
            if qty_vals[i] > 0:
                last_sale_idx = i
        g["days_since_last_sale"] = days_since

        frames.append(g)

    result = pd.concat(frames, ignore_index=True)
    return result.sort_values(["date", "product_id"]).reset_index(drop=True)
