# AssetX Edge AI V3 — Model Comparison Report

Evaluated on an isolated copy of `local_data/database/assetx.db` using 3-fold expanding-window walk-forward validation (production database and active production models were not modified).

## 1. Business 1 — My Store
- **History:** 94 distinct dates (`2026-09-25` to `2026-12-27`), 375 product-day rows, 4 active products, sufficiency tier `rich`.
- **Pre-V3 Baseline (single 80/20 split):** `RandomForestRegressor` (`MAE=1.7939`, `RMSE=2.3264`, `R²=0.7968`).
- **V3 Winner:** `RandomForestRegressor` (`MAE=1.7675`, `RMSE=2.2865`, `R²=0.7847`, `WAPE=0.2170`, `MASE=0.3002`, `Bias=+0.0580`).

| Rank | Algorithm | MAE | RMSE | R² | WAPE | MASE | Bias | Train Time (ms) | Folds |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `RandomForestRegressor` | 1.7675 | 2.2865 | 0.7847 | 0.2170 | 0.3002 | 0.0580 | 307.5 | 3 |
| 2 | `ExtraTreesRegressor` | 1.8172 | 2.3473 | 0.7731 | 0.2231 | 0.3086 | -0.2123 | 197.8 | 3 |
| 3 | `HistGradientBoostingRegressor` | 1.8238 | 2.3685 | 0.7690 | 0.2239 | 0.3097 | -0.1850 | 163.7 | 3 |
| 4 | `GradientBoostingRegressor` | 1.9370 | 2.5714 | 0.7277 | 0.2378 | 0.3290 | -0.0216 | 206.1 | 3 |
| 5 | `Baseline_SeasonalNaive7` | 1.9333 | 2.6183 | 0.7176 | 0.2374 | 0.3283 | -0.2556 | 4.5 | 3 |
| 6 | `DecisionTreeRegressor` | 1.8997 | 2.6426 | 0.7124 | 0.2333 | 0.3226 | 0.3338 | 23.8 | 3 |
| 7 | `Baseline_MA14` | 2.0480 | 2.7506 | 0.6884 | 0.2515 | 0.3478 | -0.2226 | 4.7 | 3 |
| 8 | `Baseline_MA7` | 2.0754 | 2.7850 | 0.6805 | 0.2548 | 0.3524 | -0.1087 | 4.9 | 3 |
| 9 | `Ridge` | 2.2149 | 2.8603 | 0.6630 | 0.2720 | 0.3761 | -1.0901 | 21.6 | 3 |
| 10 | `LinearRegression` | 2.2854 | 2.9458 | 0.6426 | 0.2806 | 0.3881 | -1.0882 | 54.3 | 3 |
| 11 | `Baseline_PrevDay` | 2.2333 | 3.3367 | 0.5414 | 0.2742 | 0.3793 | 0.0111 | 4.6 | 3 |

## 2. Business 2 — ByteHub Electronics
- **History:** 91 distinct dates (`2026-09-28` to `2026-12-27`), 274 product-day rows, 4 active products, sufficiency tier `rich`.
- **Pre-V3 Baseline (single 80/20 split):** `LinearRegression` (`MAE=0.9268`, `RMSE=2.2177`, `R²=0.2706`).
- **V3 Winner:** `LinearRegression` (`MAE=0.8488`, `RMSE=1.5410`, `R²=0.9033`, `WAPE=0.2170`, `MASE=0.1514`, `Bias=-0.1322`).

| Rank | Algorithm | MAE | RMSE | R² | WAPE | MASE | Bias | Train Time (ms) | Folds |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `LinearRegression` | 0.8488 | 1.5410 | 0.9033 | 0.2170 | 0.1514 | -0.1322 | 19.1 | 3 |
| 2 | `Ridge` | 0.8286 | 1.5491 | 0.9023 | 0.2118 | 0.1478 | -0.1717 | 19.3 | 3 |
| 3 | `ExtraTreesRegressor` | 1.0665 | 1.7432 | 0.8763 | 0.2726 | 0.1902 | -0.1593 | 229.1 | 3 |
| 4 | `RandomForestRegressor` | 1.0515 | 1.7805 | 0.8709 | 0.2688 | 0.1875 | -0.2735 | 310.0 | 3 |
| 5 | `GradientBoostingRegressor` | 1.0868 | 1.8018 | 0.8678 | 0.2778 | 0.1938 | -0.3097 | 183.7 | 3 |
| 6 | `HistGradientBoostingRegressor` | 1.0951 | 1.8871 | 0.8550 | 0.2800 | 0.1953 | -0.3058 | 133.7 | 3 |
| 7 | `Baseline_PrevDay` | 0.9853 | 1.9212 | 0.8497 | 0.2519 | 0.1757 | -0.1176 | 4.1 | 3 |
| 8 | `DecisionTreeRegressor` | 1.3209 | 2.1113 | 0.8185 | 0.3377 | 0.2355 | -0.4927 | 19.9 | 3 |
| 9 | `Baseline_MA7` | 1.6964 | 2.7269 | 0.6973 | 0.4337 | 0.3025 | -0.1103 | 4.1 | 3 |
| 10 | `Baseline_MA14` | 2.6239 | 3.9813 | 0.3547 | 0.6708 | 0.4679 | -0.0777 | 4.4 | 3 |
| 11 | `Baseline_SeasonalNaive7` | 2.6544 | 4.1079 | 0.3131 | 0.6786 | 0.4733 | -0.0809 | 4.0 | 3 |
