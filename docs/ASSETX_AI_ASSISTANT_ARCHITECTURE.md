# AssetX — Offline AI Assistant & Data Import Architecture

## 1. Local LLM Configuration
- **Runtime:** Ollama (`http://127.0.0.1:11434`)
- **Model:** `qwen2.5:1.5b` (CPU-friendly, JSON-mode `format: "json"`, `temperature: 0.1`, `num_ctx: 2048`)
- **Graceful Degradation:** If Ollama is not running, `/api/v1/assistant/status` returns `available: false` and all standard AssetX pages and deterministic Excel/CSV imports continue working normally.

## 2. Agent Pipeline
`User Message → Context Retrieval (top 25 active products) → Ollama JSON Intent → Pydantic Schema Validation (1 bounded retry) → Entity Resolution → Preview + Confirmation Store (15-min TTL, idempotent) → Existing Service Execution → Response`

- **Safety:** The LLM never executes SQL, shell commands, or arbitrary Python. Only allowlisted actions in `app/assistant/schemas.py` are accepted.
- **Confirmation:** All mutating actions (`create_product`, `create_category`, `add_stock`, `deduct_stock`, `create_sale`, `create_supplier`, `train_model`) return `confirmation_required` with an `action_id` and structured preview, requiring explicit `POST /api/v1/assistant/confirm`.

## 3. Deterministic Excel / CSV Import
- **Parser:** `app/imports/spreadsheet_parser.py` (Pandas + OpenPyXL, max 10 MB, max 5,000 rows).
- **Mapper & Validator:** `column_mapper.py` + `import_validator.py` detect `products`, `historical_sales`, `inventory_adjustments`, and `suppliers`, validate dates/prices/quantities/duplicates, and separate valid vs. invalid rows.
- **Historical Sales Mode:** Explicit `affect_stock` boolean lets the user import historical sales without altering current stock (`affect_stock=False`) or deduct stock (`affect_stock=True`).
