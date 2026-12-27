# AssetX — AI Assistant & Data Import Test Report

**Date:** 2026-12-27

## Automated Backend Tests (`pytest -v`)
All **8/8** backend tests passed:
- `tests/test_assistant_and_imports.py::test_ollama_unavailable_graceful` — **PASSED**
- `tests/test_assistant_and_imports.py::test_assistant_add_stock_confirm_and_idempotency` — **PASSED** (verifies preview, confirmation, stock update, and `409 Conflict` on duplicate confirm)
- `tests/test_assistant_and_imports.py::test_csv_import_preview_and_execute` — **PASSED** (verifies valid/invalid row separation and transactional import)
- Existing regression suite (`test_auth.py`, `test_health.py`, `test_inventory.py`, `test_ml.py`, `test_sales_purchases.py`) — **5/5 PASSED**

## Frontend Build
- `npm run build` (`tsc -b && vite build`) — **PASSED** (0 TypeScript errors, PWA service worker generated).

## Known Limitations
- Live `ollama` inference with `qwen2.5:1.5b` requires `ollama serve` and `ollama pull qwen2.5:1.5b` to be running locally.
- Column mapping override UI in `AIAssistant.tsx` uses automatic detection; manual per-column dropdown remapping can be added if needed.
