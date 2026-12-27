# AssetX — Multi-Business Architecture & Context-Aware Edge AI

## 1. Overview
AssetX supports multiple independent businesses under a single local user account. Every business has isolated products, categories, suppliers, inventory movements, sales, purchases, analytics, spreadsheet import history, Scikit-learn forecasting models, and Ollama (`qwen2.5:1.5b`) assistant context.

## 2. Database Schema & Migration
- **`business_memberships`:** Associates `user_id` and `business_id` with `role` (`owner`, `manager`, `staff`), `is_default`, and `UniqueConstraint("user_id", "business_id")`.
- **Extended `businesses`:** Added `business_type`, `owner_id`, `city`, `description`, `timezone`, `operating_hours`, `restocking_preferences`, `ai_instructions`.
- **Business-Scoped Tables:** `categories`, `suppliers`, `products`, `customers`, `inventory_movements`, `sales`, `purchases`, `returns`, `model_metadata`, `import_history`, `app_settings` all carry non-null `business_id` (FK to `businesses.id`).
- **Alembic Migration (`38661f4dede8_multi_business_isolation.py`):** Backfills all existing records to business `1` and grants `owner` membership to existing users without deleting data.

## 3. Authorization & Business Context
- `backend/app/core/business_context.py` (`get_active_business`) reads `X-Business-Id`, verifies `BusinessMembership` for `(current_user.id, business_id)` (raising `403 Forbidden` if unauthorized), or falls back to the user's default membership.
- Frontend `api.ts` attaches `X-Business-Id` from `localStorage`. `AuthContext.tsx` clears TanStack Query cache (`qc.clear()`) on `switchBusiness()`.

## 4. Independent ML & Context-Aware Qwen
- **Scikit-learn Models:** Saved per business under `local_data/models/business_<id>/demand_model_<version>.joblib`.
- **Qwen Context (`backend/app/assistant/context_builder.py`):** Dynamically injects the active business's name, type, location, currency, timezone, description, preferences, and top 25 products. Confirmation tokens (`confirmation.py`) are bound to both `user_id` and `business_id`.
