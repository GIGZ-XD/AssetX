# ASSETX — COMPLETE PROJECT HANDOVER & TECHNICAL AUDIT

**Project:** AssetX – Edge AI Driven Asset Inventory Management System  
**Location:** `/run/media/gigz/New Volume/Projects/2026/PBL/AssetX`  
**Audit Date:** 2026-12-27  
**Purpose:** Independent technical handover for developers and AI reviewers, strictly verified against the actual source code.

---

## 1. Project Overview

### What AssetX Does
AssetX is a **local-first, offline-capable** inventory, point-of-sale (POS) billing, purchasing, analytics, and Edge AI demand forecasting platform. It runs entirely on a local host machine (Linux) with no cloud database, no external AI APIs, and no mandatory internet connection.

### Target Users & Problems Solved
- **Target Users:** Small businesses, local retailers, shop owners, and vendors.
- **Problems Solved:** Replaces manual notebooks and disconnected spreadsheets with centralized product/supplier tracking, transactional POS billing, automated stock movement audit trails, CSV/PDF reporting, and local machine-learning-based demand forecasting and restocking recommendations.

### How Edge AI Differentiates It
Unlike conventional CRUD inventory systems, AssetX includes an embedded Python/Scikit-learn ML pipeline (`backend/app/ml/`) that trains on historical sales stored in the local SQLite database, evaluates 4 regression algorithms, serializes the winning model locally via `joblib`, and produces per-product demand forecasts and explainable restocking recommendations—all on the local CPU.

### Offline Operation
- All runtime data is stored in `local_data/database/assetx.db` (SQLite).
- All ML models are stored in `local_data/models/*.joblib`.
- All frontend assets are bundled locally by Vite and cached by a Workbox service worker (`vite-plugin-pwa`).
- No external CDNs, fonts, telemetry, or cloud auth providers are used.

---

## 2. Complete Technology Stack

| Layer | Technology | Version (Verified) | Actual Usage |
|---|---|---|---|
| **Frontend** | React | `^18.3.1` | UI framework |
| | TypeScript | `^5.6.3` | Static typing (`tsc -b`) |
| | Vite | `^5.4.10` (installed `5.4.21`) | Dev server, proxy, production bundler |
| | Tailwind CSS | `^3.4.14` | Utility-first styling + CSS variables for light/dark mode |
| | Lucide React | `^0.454.0` | UI icons |
| | Recharts | `^2.13.3` | Dashboard revenue area chart |
| | React Router DOM | `^6.28.0` | Client-side routing |
| | TanStack Query | `^5.59.16` | Server state fetching, caching, invalidation |
| | Axios | `^1.7.7` | HTTP client with JWT interceptor |
| | Dexie.js | `^4.0.9` | IndexedDB wrapper (`AssetXLocalCache` schema defined) |
| | vite-plugin-pwa | `^0.20.5` | Workbox service worker & `manifest.webmanifest` |
| **Backend** | Python | `3.14.10` | Runtime |
| | FastAPI | `0.168.5` | REST API framework (`/api/v1/`) |
| | Uvicorn | `0.58.0` | ASGI server |
| | SQLAlchemy | `2.1.10` | ORM, relationships, transactions |
| | Pydantic | `2.14.4` (`email-validator 2.4.0`) | Request/response validation |
| | Alembic | `1.20.1` | Schema migrations (`render_as_batch=True` for SQLite) |
| **Database** | SQLite | System `sqlite3` | Local relational DB (`PRAGMA foreign_keys=ON`, `WAL` mode) |
| **Edge AI / ML** | NumPy | `2.5.5` | Numerical operations |
| | Pandas | `3.1.2` | Time-series aggregation & lag feature engineering |
| | Scikit-learn | `1.10.0` | `LinearRegression`, `DecisionTreeRegressor`, `RandomForestRegressor`, `GradientBoostingRegressor` |
| | Joblib | `1.6.0` | Local `.joblib` model serialization |
| | ReportLab | `5.2.0` | Local PDF report generation |
| **Auth & Security** | pwdlib[argon2] | `0.4.2` | Argon2 password hashing |
| | PyJWT | `2.15.1` | HS256 JWT token generation/verification |
| **Testing** | Pytest | `9.2.0` | Backend & ML test runner |
| | HTTPX | `0.29.0` | FastAPI `TestClient` transport |
| | Vitest / RTL | `^2.1.4` / `^16.0.1` | Installed in `package.json` (no frontend test files written yet) |
| **Deployment** | Bash scripts | — | `start.sh`, `stop.sh`, `backup.sh`, `restore.sh` |

---

## 3. Complete Project File Architecture

Actual verified directory tree (excluding `node_modules/`, `.venv/`, `.git/`, `__pycache__/`, `dist/`):

```text
AssetX/
├── .env.example                          # Environment template (HOST, PORT, SECRET_KEY, DATABASE_URL)
├── .gitignore                            # Ignores .venv, node_modules, dist, .env, local_data/*.db
├── README.md                             # Quick start overview
├── start.sh                              # Runs alembic upgrade head, starts uvicorn (8000) & vite preview (5173)
├── stop.sh                               # Stops backend & frontend using PIDs in local_data/logs/
├── backup.sh                             # Uses sqlite3 .backup to snapshot assetx.db to local_data/backups/
├── restore.sh                            # Restores assetx.db from a backup file
│
├── docs/
│   ├── INSTALLATION_GUIDE.md             # Linux setup, seeding, and backup/restore instructions
│   └── ASSETX_TECHNICAL_HANDOVER.md      # This handover report
│
├── scripts/
│   └── seed_demo_data.py                 # Seeds 2 suppliers, 2 categories, 4 products, 45 days of sales
│
├── local_data/
│   ├── backups/                          # SQLite backup snapshots
│   ├── database/assetx.db                # Live SQLite database (with -wal and -shm)
│   ├── exports/                          # Local export directory
│   ├── logs/                             # backend.log, frontend.log, backend.pid, frontend.pid
│   └── models/                           # Serialized Joblib models (e.g., demand_model_*.joblib)
│
├── backend/
│   ├── alembic.ini                       # Alembic configuration
│   ├── pyproject.toml                    # Pytest configuration
│   ├── requirements.txt                  # Python dependencies
│   ├── alembic/
│   │   ├── env.py                        # Configured with Base.metadata & render_as_batch=True
│   │   ├── script.py.mako
│   │   └── versions/da21b7447fe3_initial_schema.py  # Initial 14-table migration
│   ├── app/
│   │   ├── main.py                       # FastAPI app, CORS middleware, /api/v1 router
│   │   ├── api/
│   │   │   ├── router.py                 # Aggregates /health and all v1 routers
│   │   │   └── v1/
│   │   │       ├── auth.py               # Setup, login, /me, users, business profile
│   │   │       ├── suppliers.py          # Supplier CRUD
│   │   │       ├── products.py           # Category & Product CRUD + archive
│   │   │       ├── inventory.py          # Stock adjustments & movement history
│   │   │       ├── sales.py              # POS checkout, sales list, returns
│   │   │       ├── purchases.py          # Purchase orders & receiving
│   │   │       ├── analytics.py          # Dashboard KPIs, revenue series, CSV/PDF exports
│   │   │       └── ai.py                 # /ai/status, /ai/train, /ai/forecast, /ai/recommendations
│   │   ├── core/
│   │   │   ├── config.py                 # Pydantic BaseSettings & local_data directory creation
│   │   │   ├── security.py               # Argon2 hashing & PyJWT encode/decode
│   │   │   └── dependencies.py           # get_current_user, require_admin, require_manager_or_admin
│   │   ├── database/
│   │   │   ├── base.py                   # SQLAlchemy DeclarativeBase
│   │   │   ├── session.py                # Engine, SQLite PRAGMAs (FK=ON, WAL), SessionLocal
│   │   │   └── connection.py             # get_db() FastAPI dependency
│   │   ├── models/                       # 14 SQLAlchemy ORM tables across 11 files
│   │   ├── schemas/                      # Pydantic v2 request/response schemas
│   │   ├── services/                     # Business logic separated from HTTP routes
│   │   ├── ml/
│   │   │   ├── data_extraction.py        # Extracts daily product sales from SQLite
│   │   │   ├── feature_engineering.py    # Calendar + lag_1, lag_7, rolling_mean_7
│   │   │   ├── model_training.py         # 80/20 chronological split, 4-model eval, Joblib save
│   │   │   ├── demand_prediction.py      # Iterative multi-day demand forecasting
│   │   │   └── inventory_recommendation.py # Explainable restock engine
│   │   └── utils/
│   │       ├── csv_export.py             # In-memory CSV generator
│   │       └── pdf_export.py             # ReportLab PDF table generator
│   └── tests/
│       ├── conftest.py                   # TestClient fixture
│       ├── test_health.py                # /api/v1/health
│       ├── test_auth.py                  # Setup, login, /me, business profile
│       ├── test_inventory.py             # Suppliers, categories, products, stock adjustments
│       ├── test_sales_purchases.py       # POS sale, tax, stock deduction, purchase receipt
│       └── test_ml.py                    # 30-day synthetic sales -> train -> forecast -> recommend
│
└── frontend/
    ├── index.html, package.json, tsconfig.json, vite.config.ts, tailwind.config.js, postcss.config.js
    ├── public/favicon.svg
    └── src/
        ├── main.tsx                      # QueryClientProvider + BrowserRouter
        ├── App.tsx                       # AuthProvider + protected routes for all 10 pages
        ├── index.css                     # Tailwind + CSS theme variables
        ├── types/index.ts                # TypeScript interfaces
        ├── services/api.ts               # Axios instance with /api/v1 baseURL & JWT interceptor
        ├── context/AuthContext.tsx       # Setup status, login, logout, business profile state
        ├── offline/db.ts                 # Dexie.js AssetXLocalCache (products table)
        ├── components/layout/MainLayout.tsx # Sidebar (10 links), online/offline badge, dark mode
        └── pages/
            ├── Login.tsx                 # Handles both initial admin setup & login
            ├── Dashboard.tsx             # KPIs, Recharts AreaChart, top products
            ├── Products.tsx              # Product catalog, search, add/archive, add category
            ├── Inventory.tsx             # Stock adjustment form & movement audit table
            ├── Billing.tsx               # POS cart, discount, tax, checkout, print invoice
            ├── Sales.tsx                 # Sales history & invoice search
            ├── Purchases.tsx             # Create PO & mark pending PO received
            ├── Suppliers.tsx             # Supplier list & creation
            ├── Reports.tsx               # CSV/PDF downloads & slow-moving products
            ├── AIInsights.tsx            # Train models, view metrics, recommendations, forecasts
            └── Settings.tsx              # Business profile & default tax rate
```

---

## 4. System Architecture

### Request & Data Flow
`User → React Frontend (Vite/PWA) → Axios (/api/v1/*) → FastAPI Router → Dependencies (JWT Auth, get_db) → Service Layer / ML Pipeline → SQLAlchemy ORM → SQLite (assetx.db)`

```mermaid
flowchart LR
    U[User / Browser] --> FE[React + Vite PWA\nPort 5173]
    FE -->|Axios + Bearer JWT| API[FastAPI /api/v1\nPort 8000]
    API --> AUTH[JWT & Role Deps\ncore/dependencies.py]
    API --> SVC[Service Layer\napp/services/*]
    API --> ML[Edge AI Pipeline\napp/ml/*]
    SVC --> ORM[SQLAlchemy ORM\nSessionLocal]
    ML --> ORM
    ORM --> DB[(SQLite\nlocal_data/database/assetx.db)]
    ML <-->|Joblib| MODELS[(Local Models\nlocal_data/models/*.joblib)]
```

- **Authentication:** `auth_service.py` hashes passwords with Argon2 (`pwdlib`) and issues HS256 JWTs (`pyjwt`). The frontend stores the token in `localStorage` (`assetx_token`) and attaches it via an Axios request interceptor.
- **Database Sessions:** `get_db()` in `connection.py` yields a `SessionLocal` per request and closes it in `finally`. SQLite `PRAGMA foreign_keys=ON` and `PRAGMA journal_mode=WAL` are enforced on every connection.
- **Separation of Concerns:** HTTP routes in `app/api/v1/` are thin; business logic resides in `app/services/` and `app/ml/`.

---

## 5. Database Architecture

All 14 tables are defined in `backend/app/models/` and created via Alembic migration `da21b7447fe3_initial_schema.py`:

| Table | Key Columns & Constraints | Purpose |
|---|---|---|
| `users` | `id` (PK), `username` (UQ, IX), `email` (UQ, IX), `hashed_password`, `role`, `is_active` | Local user accounts (`admin`, `manager`, `staff`) |
| `businesses` | `id` (PK), `name`, `currency_symbol`, `default_tax_rate` (`Numeric(5,2)`) | Business profile & tax defaults |
| `app_settings` | `id` (PK), `key` (UQ, IX), `value` | Key-value settings (table exists; not yet exposed in API) |
| `categories` | `id` (PK), `name` (UQ, IX) | Product categories |
| `suppliers` | `id` (PK), `name` (IX), `lead_time_days`, `is_active` | Vendor contacts & lead times |
| `products` | `id` (PK), `sku` (UQ, IX), `barcode` (UQ, IX), `category_id` (FK), `supplier_id` (FK), `purchase_price` (`Numeric(12,2)`), `selling_price` (`Numeric(12,2)`), `current_stock`, `min_stock_threshold`, `is_archived` | Product catalog & current stock |
| `customers` | `id` (PK), `name` (IX), `phone`, `email` | Optional customer records (table exists; no CRUD API yet) |
| `inventory_movements` | `id` (PK), `product_id` (FK CASCADE), `movement_type` (IX), `quantity_change`, `stock_before`, `stock_after`, `reference_type`, `reference_id`, `created_by` (FK) | Immutable stock audit trail |
| `sales` | `id` (PK), `invoice_number` (UQ, IX), `customer_id` (FK), `user_id` (FK), `subtotal`, `discount_amount`, `tax_amount`, `total_amount`, `payment_method`, `status`, `sale_date` (IX) | Sale headers |
| `sale_items` | `id` (PK), `sale_id` (FK CASCADE), `product_id` (FK RESTRICT), `quantity`, `unit_price`, `total_price` | Line items per sale |
| `purchases` | `id` (PK), `reference_number` (UQ, IX), `supplier_id` (FK RESTRICT), `total_amount`, `status`, `purchase_date` (IX) | Purchase order headers |
| `purchase_items` | `id` (PK), `purchase_id` (FK CASCADE), `product_id` (FK RESTRICT), `quantity`, `unit_cost`, `total_cost` | Line items per purchase |
| `returns` | `id` (PK), `sale_id` (FK CASCADE), `product_id` (FK RESTRICT), `quantity`, `refund_amount`, `return_type` | Returned/cancelled items |
| `model_metadata` | `id` (PK), `model_name` (IX), `algorithm`, `version`, `file_path`, `mae`, `rmse`, `r2_score`, `training_rows`, `is_active` | ML model registry |

```mermaid
erDiagram
    CATEGORIES ||--o{ PRODUCTS : categorizes
    SUPPLIERS ||--o{ PRODUCTS : supplies
    SUPPLIERS ||--o{ PURCHASES : fulfills
    PRODUCTS ||--o{ INVENTORY_MOVEMENTS : tracks
    PRODUCTS ||--o{ SALE_ITEMS : sold_in
    PRODUCTS ||--o{ PURCHASE_ITEMS : bought_in
    SALES ||--|{ SALE_ITEMS : contains
    SALES ||--o{ RETURNS : has
    CUSTOMERS ||--o{ SALES : places
    PURCHASES ||--|{ PURCHASE_ITEMS : contains
    USERS ||--o{ SALES : processes
    USERS ||--o{ PURCHASES : creates
```

### Stock Integrity & Weaknesses
- **Stock Updates:** Product creation (if `current_stock > 0`), manual adjustments (`inventory_service.adjust_stock`), sales (`sales_service.create_sale`), returns (`sales_service.return_sale_item`), and received purchases (`purchase_service.create_purchase` / `receive_purchase`) all update `Product.current_stock` and insert an `InventoryMovement` within the same SQLAlchemy transaction.
- **Weaknesses:** No database-level `CHECK (current_stock >= 0)` constraint (enforced in Python service layer only). `customers` and `app_settings` tables have no API endpoints yet.

---

## 6. Implemented Features

| Module | Status | Frontend Files | Backend Files | Notes / Limitations |
|---|---|---|---|---|
| **Auth & Business Setup** | COMPLETE | `Login.tsx`, `AuthContext.tsx`, `Settings.tsx` | `auth.py`, `auth_service.py`, `security.py` | First-run setup creates admin + business. User management UI not built (API exists). |
| **Dashboard** | COMPLETE | `Dashboard.tsx` | `analytics.py`, `analytics_service.py` | Real-time KPIs, 30-day Recharts AreaChart, top 5 products. |
| **Product Management** | COMPLETE | `Products.tsx` | `products.py`, `product_service.py` | Create, search, archive, low-stock badges. No inline edit UI yet (PUT API exists). |
| **Category Management** | COMPLETE | `Products.tsx` | `products.py`, `product_service.py` | List & create categories. |
| **Supplier Management** | COMPLETE | `Suppliers.tsx` | `suppliers.py`, `supplier_service.py` | List & create suppliers with lead time. |
| **Inventory Management** | COMPLETE | `Inventory.tsx` | `inventory.py`, `inventory_service.py` | Addition, reduction, damaged, exact adjustment + audit table. |
| **Billing / POS** | COMPLETE | `Billing.tsx` | `sales.py`, `sales_service.py` | Cart, discount, tax, payment method, atomic stock deduction, `window.print()`. |
| **Sales Management** | PARTIALLY COMPLETE | `Sales.tsx` | `sales.py`, `sales_service.py` | Invoice search & list implemented. Return item UI not in `Sales.tsx` (API exists). |
| **Purchase Management** | COMPLETE | `Purchases.tsx` | `purchases.py`, `purchase_service.py` | Create received/pending POs; mark pending POs as received. |
| **Reports & Analytics** | PARTIALLY COMPLETE | `Reports.tsx` | `analytics.py`, `csv_export.py`, `pdf_export.py` | CSV/PDF export for inventory & sales + slow-moving products. No date-range filter UI yet. |
| **Edge AI Insights** | COMPLETE | `AIInsights.tsx` | `ai.py`, `app/ml/*.py` | Train 4 models, view MAE/RMSE/R², demand forecast, restock recommendations. |
| **Settings** | COMPLETE | `Settings.tsx` | `auth.py` (`/auth/business`) | Update business name, currency, tax rate, phone, address. |

---

## 7. Complete API Documentation

All endpoints are prefixed with `/api/v1` (except `GET /`).

| Method | Endpoint | Purpose | Auth | Status |
|---|---|---|---|---|
| `GET` | `/api/v1/health` | DB & API health check | No | COMPLETE |
| `GET` | `/api/v1/auth/setup-status` | Check if admin exists | No | COMPLETE |
| `POST` | `/api/v1/auth/setup` | Create initial admin & business | No | COMPLETE |
| `POST` | `/api/v1/auth/login` | OAuth2 form login | No | COMPLETE |
| `POST` | `/api/v1/auth/login-json` | JSON login | No | COMPLETE |
| `GET` | `/api/v1/auth/me` | Current user profile | Yes | COMPLETE |
| `POST` | `/api/v1/auth/users` | Create user (admin only) | Admin | COMPLETE |
| `GET` | `/api/v1/auth/users` | List users (admin only) | Admin | COMPLETE |
| `GET` | `/api/v1/auth/business` | Get business profile | Yes | COMPLETE |
| `PUT` | `/api/v1/auth/business` | Update business profile | Admin | COMPLETE |
| `GET` | `/api/v1/suppliers` | List/search suppliers | Yes | COMPLETE |
| `POST` | `/api/v1/suppliers` | Create supplier | Yes | COMPLETE |
| `GET` | `/api/v1/suppliers/{id}` | Get supplier | Yes | COMPLETE |
| `PUT` | `/api/v1/suppliers/{id}` | Update supplier | Yes | COMPLETE |
| `GET` | `/api/v1/products/categories` | List categories | Yes | COMPLETE |
| `POST` | `/api/v1/products/categories` | Create category | Yes | COMPLETE |
| `GET` | `/api/v1/products` | List/filter products | Yes | COMPLETE |
| `POST` | `/api/v1/products` | Create product | Yes | COMPLETE |
| `GET` | `/api/v1/products/{id}` | Get product | Yes | COMPLETE |
| `PUT` | `/api/v1/products/{id}` | Update product | Yes | COMPLETE |
| `DELETE` | `/api/v1/products/{id}` | Archive product | Yes | COMPLETE |
| `GET` | `/api/v1/inventory/movements` | List stock movements | Yes | COMPLETE |
| `POST` | `/api/v1/inventory/adjust` | Adjust stock | Yes | COMPLETE |
| `GET` | `/api/v1/sales` | List/search sales | Yes | COMPLETE |
| `POST` | `/api/v1/sales` | Complete POS sale | Yes | COMPLETE |
| `GET` | `/api/v1/sales/{id}` | Get sale details | Yes | COMPLETE |
| `POST` | `/api/v1/sales/{id}/return` | Return sale item | Yes | COMPLETE |
| `GET` | `/api/v1/purchases` | List purchases | Yes | COMPLETE |
| `POST` | `/api/v1/purchases` | Create purchase order | Yes | COMPLETE |
| `POST` | `/api/v1/purchases/{id}/receive` | Receive pending PO | Yes | COMPLETE |
| `GET` | `/api/v1/analytics/dashboard` | Dashboard KPIs | Yes | COMPLETE |
| `GET` | `/api/v1/analytics/revenue` | Daily revenue series | Yes | COMPLETE |
| `GET` | `/api/v1/analytics/top-products` | Top-selling products | Yes | COMPLETE |
| `GET` | `/api/v1/analytics/slow-products` | Slow-moving products | Yes | COMPLETE |
| `GET` | `/api/v1/analytics/export/inventory` | CSV/PDF inventory export | Yes | COMPLETE |
| `GET` | `/api/v1/analytics/export/sales` | CSV/PDF sales export | Yes | COMPLETE |
| `GET` | `/api/v1/ai/status` | Active ML model metadata | Yes | COMPLETE |
| `POST` | `/api/v1/ai/train` | Train & select best ML model | Yes | COMPLETE |
| `GET` | `/api/v1/ai/forecast` | Multi-day demand forecast | Yes | COMPLETE |
| `GET` | `/api/v1/ai/recommendations` | Restock recommendations | Yes | COMPLETE |

---

## 8. Edge AI / Machine Learning — Detailed Technical Audit

### A. Data Collection (`backend/app/ml/data_extraction.py`)
- `extract_daily_sales_dataframe(db)` joins `Sale`, `SaleItem`, and `Product` where `Sale.status == "completed"`.
- Normalizes `sale_date` to midnight (`dt.normalize()`) and sums `quantity` per `(date, product_id, product_name)`.
- If no completed sales exist, returns an empty DataFrame.

### B. Preprocessing & C. Feature Engineering (`backend/app/ml/feature_engineering.py`)
- `build_features(daily_df)` groups by `product_id`, reindexes each product to a continuous daily `pd.date_range(min, max, freq="D")`, and fills missing/zero-sale days with `quantity = 0`.
- **Features (`FEATURE_COLUMNS`):**
  1. `product_id` (integer ID)
  2. `day_of_week` (0–6)
  3. `month` (1–12)
  4. `lag_1`: `quantity.shift(1).fillna(0.0)`
  5. `lag_7`: `quantity.shift(7).fillna(0.0)`
  6. `rolling_mean_7`: `quantity.shift(1).rolling(window=7, min_periods=1).mean().fillna(0.0)`

### D. Algorithms & E. Training Workflow (`backend/app/ml/model_training.py`)
- Requires `MIN_TRAINING_ROWS = 14`. If fewer rows exist, returns `{"trained": False, "message": ...}` without fabricating a model.
- Performs a **chronological 80/20 split** (`iloc[:split_idx]`, `iloc[split_idx:]`).
- Trains 4 Scikit-learn regressors:
  1. `LinearRegression()`
  2. `DecisionTreeRegressor(max_depth=6, random_state=42)`
  3. `RandomForestRegressor(n_estimators=100, max_depth=8, random_state=42, n_jobs=-1)`
  4. `GradientBoostingRegressor(n_estimators=100, max_depth=4, random_state=42)`
- Predictions are clipped at `>= 0`. Evaluates MAE, RMSE, and R². Selects the algorithm with the **lowest validation RMSE**, refits it on the full dataset, saves it to `local_data/models/demand_model_<version>.joblib`, and logs a `ModelMetadata` row in SQLite.

### F. Forecasting (`backend/app/ml/demand_prediction.py`)
- `predict_product_demand(db, horizon_days=7)` loads the active `.joblib` model.
- Iteratively predicts day `t+1 .. t+horizon_days` per product, feeding each day's prediction back as `lag_1`.
- Returns `predicted_next_day`, `predicted_next_7_days`, and `predicted_next_30_days` (scaled if `horizon_days < 30`).

### G. Restocking Recommendation (`backend/app/ml/inventory_recommendation.py`)
- Combines `current_stock`, `min_stock_threshold`, `pending_purchase_qty` (from `Purchase.status == "pending"`), `supplier.lead_time_days` (default 3), and `predicted_7d_demand`.
- `effective_stock = current_stock + pending_purchase_qty`
- `lead_time_demand = (predicted_7d_demand / 7.0) * lead_time_days`
- **Rules:**
  - `current_stock == 0` or `effective_stock <= min_stock_threshold` → **"Restock immediately"** (`suggested_qty = max(round(predicted_7d * 2 + min_threshold - effective_stock), min_threshold)`)
  - `effective_stock < predicted_7d + lead_time_demand` → **"Restock soon"** (`suggested_qty = max(round(predicted_7d * 2 - effective_stock), 1)`)
  - `predicted_7d > 0` → **"Stock sufficient"** (`suggested_qty = 0`)
  - Otherwise → **"No immediate action required"** (`suggested_qty = 0`)

### H. Model Reliability Assessment
- **Global vs Per-Product:** A single global model is trained across all products using `product_id` as a numeric feature. Tree models can split on `product_id`, but `LinearRegression` treats `product_id` as a continuous ordinal, which is a weak assumption.
- **Uncertainty:** Confidence intervals are not yet computed.
- **Seasonal Patterns:** `day_of_week` and `month` are included, but long-term seasonality requires >=1 year of data.

---

## 9. Offline Architecture Audit

- **PWA & Caching:** `vite-plugin-pwa` generates `dist/sw.js` and `dist/manifest.webmanifest`, precaching all JS, CSS, HTML, and SVG assets.
- **IndexedDB:** `frontend/src/offline/db.ts` defines Dexie table `products`, though pages currently query the local FastAPI backend directly via TanStack Query.
- **Failure Scenarios:**
  1. **No internet connectivity:** App works 100% normally (local FastAPI + SQLite + local Joblib models).
  2. **Browser offline (same machine):** UI shell loads from Service Worker; API calls to `localhost:8000` still succeed if the local backend is running.
  3. **Local backend unavailable / Host shutdown:** UI shell loads, but API calls fail with network errors; no offline write-queue replay is implemented yet.

---

## 10. Testing and Verification

- **Backend Tests (`backend/.venv/bin/pytest -v`):** **5/5 passed**:
  - `tests/test_health.py`: `/api/v1/health`
  - `tests/test_auth.py`: Initial setup, login, `/me`, business profile
  - `tests/test_inventory.py`: Supplier, category, product creation, stock adjustment, movement audit
  - `tests/test_sales_purchases.py`: POS sale, tax calculation, stock deduction, purchase receipt
  - `tests/test_ml.py`: 30-day synthetic sales → model training → 7-day forecast → restock recommendation
- **Frontend Build (`npm run build` in `frontend/`):** `tsc -b && vite build` succeeded with 0 errors, generating `dist/sw.js`.
- **Untested Areas:** No Vitest/RTL frontend unit tests or Playwright E2E tests have been written yet.

---

## 11. Deployment and Execution

- **Start:** `./start.sh` (runs `alembic upgrade head`, starts Uvicorn on `0.0.0.0:8000`, starts Vite preview on `0.0.0.0:5173`).
- **Stop:** `./stop.sh` (kills PIDs in `local_data/logs/*.pid`).
- **Backup / Restore:** `./backup.sh` creates timestamped SQLite backups via `sqlite3 .backup`; `./restore.sh <file>` restores `assetx.db`.
- **Demo Data:** `backend/.venv/bin/python scripts/seed_demo_data.py`.
- **LAN Access:** Both Uvicorn and Vite bind to `0.0.0.0` and CORS allows `192.168.*` / `10.*` origins.
- **Docker:** Not implemented (`Dockerfile` / `docker-compose.yml` not created).

---

## 12. Known Issues and Technical Debt

1. **Duplicate-Submission Protection:** POS checkout (`POST /api/v1/sales`) does not use an idempotency key; double-clicking could submit twice if not disabled fast enough.
2. **Global ML `product_id` Encoding:** `LinearRegression` uses raw `product_id` as a numeric feature; one-hot encoding or per-product models would be cleaner.
3. **Frontend Offline Queue:** `offline/db.ts` is initialized, but offline POS/mutation queueing is not yet wired to TanStack Query.
4. **Missing UI Flows:** Product edit modal, Sales return button, User management page, and Report date-range filters exist in the backend API but lack dedicated frontend UI controls.
5. **Frontend & E2E Tests:** Vitest and Playwright are not yet configured with test suites.

---

## 13. Future Improvements (Prioritized)

1. **Critical Fixes:** Add idempotency keys to `POST /api/v1/sales`; add `CHECK (current_stock >= 0)` in Alembic; wire product edit and sale return modals in the UI.
2. **Edge AI:** Replace raw `product_id` with target/one-hot encoding; add prediction intervals (e.g., quantile gradient boosting or residual std).
3. **Testing:** Add Vitest component tests for `Billing.tsx` and `Products.tsx`, plus a Playwright E2E test.
4. **Deployment:** Add `Dockerfile` and `docker-compose.yml` as an optional containerized deployment.

---

## 14. Final Project Status

| Area | Status | Evidence | Remaining Work |
|---|---|---|---|
| Frontend | COMPLETE | 11 pages built; `tsc -b && vite build` passed | Add product edit & sale return modals |
| Backend | COMPLETE | 8 v1 routers, thin routes + service layer | Add `/customers` & `/settings` endpoints |
| Database | COMPLETE | 14 tables, Alembic migration `da21b7447fe3` | Add DB-level `CHECK` constraints |
| Inventory | COMPLETE | `test_inventory.py` passed | None |
| Billing | COMPLETE | `test_sales_purchases.py` passed | Add idempotency key |
| Analytics | COMPLETE | Dashboard KPIs, Recharts, CSV/PDF exports | Add date-range filter UI |
| Edge AI | COMPLETE | `test_ml.py` passed; Joblib model saved | Improve `product_id` encoding |
| Offline support | PARTIALLY COMPLETE | `vite-plugin-pwa` SW precache + Dexie DB | Wire offline mutation queue |
| Security | COMPLETE | Argon2 + PyJWT + RBAC dependencies | Add rate limiting on login |
| Testing | PARTIALLY COMPLETE | 5/5 backend Pytest suites passing | Add Vitest & Playwright tests |
| Deployment | COMPLETE | `start.sh`, `stop.sh`, `backup.sh`, `restore.sh` | Optional Docker Compose |

**Overall Assessment:** AssetX is a **working, locally deployable MVP** with a complete backend, database, Edge AI pipeline, and functional React/PWA frontend. All core business workflows (auth, products, inventory, POS billing, purchases, reports, and Edge AI forecasting) are implemented and verified.
