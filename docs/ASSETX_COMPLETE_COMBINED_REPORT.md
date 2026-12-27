# ASSETX — COMPREHENSIVE MASTER TECHNICAL AUDIT

**Project:** AssetX – Edge AI Driven Asset Inventory Management System  
**Repository:** `https://github.com/GIGZ-XD/AssetX`  
**Branch / HEAD:** `development` (`ab5cae1`)  
**Audit Date:** 2026-12-27  
**Mode:** Read-Only Source Code Audit (no application code or production database modified)

---

## Table of Contents
1. [Chapter 1 — Project Identity & Executive Summary](#chapter-1--project-identity--executive-summary)
2. [Chapter 2 — Repository & Development History](#chapter-2--repository--development-history)
3. [Chapter 3 — Complete Technology Stack](#chapter-3--complete-technology-stack)
4. [Chapter 4 — File & Directory Architecture](#chapter-4--file--directory-architecture)
5. [Chapter 5 — System Architecture](#chapter-5--system-architecture)
6. [Chapter 6 — Database Architecture (17 Tables)](#chapter-6--database-architecture)
7. [Chapter 7 — Authentication & Multi-Business Isolation](#chapter-7--authentication--multi-business-isolation)
8. [Chapter 8 — Business Logic, Financial Engine & Invoicing](#chapter-8--business-logic-financial-engine--invoicing)
9. [Chapter 9 — Edge AI & Machine Learning Deep Dive](#chapter-9--edge-ai--machine-learning-deep-dive)
10. [Chapter 10 — Offline Conversational AI (Ollama + Qwen2.5:1.5b)](#chapter-10--offline-conversational-ai)
11. [Chapter 11 — Spreadsheet Import & Export Engine](#chapter-11--spreadsheet-import--export-engine)
12. [Chapter 12 — Testing, Demo Data & Verification](#chapter-12--testing-demo-data--verification)
13. [Chapter 13 — Implementation Gaps, Security & Viva Preparation](#chapter-13--implementation-gaps-security--viva-preparation)

---

## Chapter 1 — Project Identity & Executive Summary
AssetX is a **local-first, offline-capable, multi-business** inventory, POS billing, expense management, and Edge AI demand forecasting platform designed for small retailers and shop owners. It eliminates cloud dependencies by running FastAPI + SQLite + Scikit-learn + Ollama (`qwen2.5:1.5b`) entirely on the local host machine.

## Chapter 2 — Repository & Development History
- **Current Branch:** `development` at commit `ab5cae1` (`added revenue split`), working tree clean.
- **Recent Milestones:**
  - `120c45d`: Multi-business architecture, BI & invoicing upgrade, and Offline AI Assistant V2.
  - `6305c2c`: Neutral matte charcoal dark-mode refinement and sidebar AX logo removal.
  - `ab5cae1`: Revenue split-up (COGS, Operating Expenses, Net Operating Profit) in Business Insights.
- **Source Statistics (verified):**
  - `104` application source files (`5,678` lines of Python in `backend/app/`, `4,176` lines of TypeScript/TSX in `frontend/src/`).
  - `17` SQLite tables across `4` Alembic migrations.
  - `13` React pages (`Login`, `Dashboard`, `Products`, `Inventory`, `Billing`, `Sales`, `Purchases`, `Suppliers`, `Expenses`, `Reports`, `AIInsights`, `AIAssistant`, `Businesses`, `Settings`).
  - `16/16` backend Pytest tests passing.

## Chapter 3 — Complete Technology Stack
- **Frontend:** React `18.3.1`, TypeScript `5.6.3`, Vite `5.4.21`, Tailwind CSS `3.4.14`, Recharts `2.13.3`, TanStack Query `5.59.16`, Axios `1.7.7`, React Router `6.28.0`, Dexie.js `4.0.9`, `vite-plugin-pwa` `0.20.5`.
- **Backend:** Python `3.14.10`, FastAPI `0.168.5`, Uvicorn `0.58.0`, SQLAlchemy `2.1.10`, Pydantic `2.14.4`, Alembic `1.20.1`, ReportLab `5.2.0`, OpenPyXL `3.1.5`.
- **Security:** `pwdlib[argon2]` `0.4.2`, `pyjwt` `2.15.1` (HS256).
- **Edge AI & LLM:** NumPy `2.5.5`, Pandas `3.1.2`, Scikit-learn `1.10.0`, Joblib `1.6.0`, Ollama (`http://127.0.0.1:11434`, `qwen2.5:1.5b`).

## Chapter 4 — File & Directory Architecture
- `backend/app/api/v1/`: `auth.py`, `businesses.py`, `products.py`, `suppliers.py`, `inventory.py`, `sales.py`, `purchases.py`, `expenses.py`, `analytics.py`, `insights.py`, `invoices.py`, `ai.py`, `imports.py`, `assistant.py`.
- `backend/app/ml/`: `data_extraction.py`, `feature_engineering.py`, `model_training.py`, `demand_prediction.py`, `inventory_recommendation.py`.
- `backend/app/assistant/`: `ollama_client.py`, `intent_router.py`, `parameter_extractor.py`, `entity_resolver.py`, `context_builder.py`, `schemas.py`, `confirmation.py`, `agent.py`.
- `backend/app/imports/`: `spreadsheet_parser.py`, `column_mapper.py`, `import_validator.py`, `import_service.py`.

## Chapter 5 — System Architecture
```mermaid
flowchart LR
    U[Browser / PWA] -->|Axios + JWT + X-Business-Id| API[FastAPI /api/v1 :8000]
    API --> BIZ[get_active_business]
    API --> SVC[Service Layer]
    API --> ML[Scikit-learn Pipeline]
    API --> AST[Assistant V2]
    AST <-->|JSON Schema| OLLAMA[Ollama qwen2.5:1.5b :11434]
    SVC --> DB[(SQLite assetx.db WAL)]
    ML --> DB
    ML <-->|Joblib| MODELS[(local_data/models/business_id/)]
```

## Chapter 6 — Database Architecture
17 normalized tables in `local_data/database/assetx.db` (`PRAGMA foreign_keys=ON`, `WAL` mode):
`users`, `businesses`, `business_memberships`, `app_settings`, `categories`, `suppliers`, `products`, `customers`, `inventory_movements`, `sales`, `sale_items` (includes `unit_cost` snapshot), `purchases`, `purchase_items`, `returns`, `expenses`, `model_metadata`, `import_history`, `forecast_snapshots`.

## Chapter 7 — Authentication & Multi-Business Isolation
- Passwords hashed with Argon2; JWTs signed with HS256.
- `get_active_business()` in `backend/app/core/business_context.py` validates `X-Business-Id` against `BusinessMembership(user_id, business_id)` on every request, raising `403 Forbidden` on unauthorized access.
- Frontend `AuthContext.tsx` clears TanStack Query cache (`qc.clear()`) on `switchBusiness()`.

## Chapter 8 — Business Logic, Financial Engine & Invoicing
- **Gross Profit:** $\sum (\text{SaleItem.total\_price} - \text{SaleItem.quantity} \times \text{cost})$, using `SaleItem.unit_cost` when recorded or `Product.purchase_price` as an explicitly labelled estimate for older/imported sales.
- **Net Operating Profit:** $\text{Gross Profit} - \text{Active Operating Expenses}$.
- **Invoicing (`invoices.py` & `pdf_generator.py`):**
  - Customer Receipt (`/invoices/{id}/customer/pdf?paper=a4|thermal`) strictly excludes costs, profits, and margins.
  - Owner Invoice (`/invoices/{id}/owner/pdf`) requires `require_manager_or_admin` and includes unit cost, COGS, and margin %.

## Chapter 9 — Edge AI & Machine Learning Deep Dive
- **Features:** `product_id`, `day_of_week`, `month`, `lag_1`, `lag_7`, `rolling_mean_7` (computed on continuous daily-reindexed series with zero-fill).
- **Training (`model_training.py`):** Requires `MIN_TRAINING_ROWS = 14`, uses an 80/20 chronological split, evaluates `LinearRegression`, `DecisionTreeRegressor`, `RandomForestRegressor`, and `GradientBoostingRegressor` by validation RMSE, refits on full data, and saves to `local_data/models/business_<id>/demand_model_<version>.joblib`.
- **Recursive Forecasting (`demand_prediction.py`):** Recomputes `lag_1`, `lag_7`, and `rolling_mean_7` recursively across 1, 7, 14, and 30 days and projects 7-day and 30-day revenue and gross profit.

## Chapter 10 — Offline Conversational AI
- **Hybrid Router (`intent_router.py`):** Handles negations, hypothetical cost questions, purchase orders (`"Order 50 20W Phone Chargers"`), stock adjustments, category assignments, price updates, and Edge AI queries deterministically before falling back to `qwen2.5:1.5b` (`temperature=0.0`, `keep_alive=-1`).
- **Confirmation & Overrides:** Mutating actions require explicit `POST /api/v1/assistant/confirm` bound to `(user_id, business_id)` with 15-minute TTL and idempotency protection.

## Chapter 11 — Spreadsheet Import & Export Engine
- Supports `.csv` and `.xlsx` (max 10 MB, 5,000 rows) for `products`, `historical_sales`, `historical_purchases`, `inventory_adjustments`, and `suppliers`.
- SHA-256 `file_hash` deduplication scoped to `(business_id, import_type, file_hash)` persisted in `import_history`.

## Chapter 12 — Testing, Demo Data & Verification
- **Backend Tests (`pytest -v`):** **16/16 passed** (`test_analytics_dashboard.py`, `test_assistant_and_imports.py`, `test_assistant_v2.py`, `test_auth.py`, `test_bi_expenses_invoices.py`, `test_health.py`, `test_inventory.py`, `test_ml.py`, `test_multi_business.py`, `test_sales_purchases.py`).
- **Live Demo Businesses (verified read-only):**
  - **My Store (ID 1):** 4 products, 99 sales, ₹102,663.00 revenue, ₹22,683.00 gross profit, `RandomForestRegressor` (MAE 1.7939, RMSE 2.3264, R² 0.7968).
  - **ByteHub Electronics (ID 2):** 4 products, 222 sales, ₹341,814.00 revenue, ₹134,214.00 gross profit, `LinearRegression` (MAE 0.9268, RMSE 2.2177, R² 0.2706).

## Chapter 13 — Implementation Gaps, Security & Viva Preparation
- **P1 Gaps:** No Vitest/Playwright frontend test files yet; `forecast_snapshots` table is created but not yet populated during inference.
- **P2 Gaps:** `product_id` is numeric in Scikit-learn rather than `OneHotEncoded`; Dexie.js offline write queue is not wired when backend is stopped.
- **Viva Q&A:** Covers Edge AI vs Cloud AI, chronological split vs random split, data leakage prevention with `.shift(1)`, Argon2 + HS256 JWT, SQLite WAL mode, and hybrid deterministic + Qwen2.5:1.5b tool routing.
