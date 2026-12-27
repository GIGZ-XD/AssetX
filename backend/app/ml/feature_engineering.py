import pandas as pd


FEATURE_COLUMNS = [
    "product_id",
    "day_of_week",
    "month",
    "lag_1",
    "lag_7",
    "rolling_mean_7",
]


def build_features(daily_df: pd.DataFrame) -> pd.DataFrame:
    """Build chronological lag and calendar features without data leakage."""
    if daily_df.empty:
        return pd.DataFrame()

    frames = []
    for product_id, group in daily_df.groupby("product_id"):
        g = group.sort_values("date").copy()
        # Reindex to continuous daily dates so lags represent true calendar days
        idx = pd.date_range(g["date"].min(), g["date"].max(), freq="D")
        g = g.set_index("date").reindex(idx).fillna({"product_id": product_id, "quantity": 0})
        g.index.name = "date"
        g = g.reset_index()

        g["day_of_week"] = g["date"].dt.dayofweek
        g["month"] = g["date"].dt.month
        g["lag_1"] = g["quantity"].shift(1).fillna(0.0)
        g["lag_7"] = g["quantity"].shift(7).fillna(0.0)
        g["rolling_mean_7"] = g["quantity"].shift(1).rolling(window=7, min_periods=1).mean().fillna(0.0)
        frames.append(g)

    result = pd.concat(frames, ignore_index=True)
    return result.sort_values("date").reset_index(drop=True)
