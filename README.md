# AssetX — Edge AI Driven Asset Inventory Management System

A local-first, offline-capable inventory, POS billing, Excel/CSV import, and Edge AI demand forecasting platform for small businesses.

## System Requirements
- **OS:** Linux (Fedora primary)
- **Runtime:** Python 3.11+, Node.js 18+, npm, `curl`, `sqlite3`, Ollama (`qwen2.5:1.5b`)

## First-Time Installation
```bash
./setup.sh
```
`setup.sh` is idempotent: it checks dependencies, creates `backend/.venv`, installs backend & frontend packages, runs Alembic migrations (preserving existing data), and pulls `qwen2.5:1.5b` if missing.

## Daily Usage
```bash
./start.sh
```
- **Frontend:** `http://localhost:5173`
- **Backend API Docs:** `http://localhost:8000/docs`

## Shutdown
```bash
./stop.sh
```

## Two Independent AI Subsystems
1. **Predictive Edge AI (Scikit-learn):** Trains locally on SQLite sales history (`local_data/models/*.joblib`) for demand forecasting and restocking recommendations. Works 100% offline even when Ollama is stopped.
2. **Conversational AI Assistant (Ollama `qwen2.5:1.5b`):** Runs locally at `http://127.0.0.1:11434` for natural-language commands with strict Pydantic validation and confirmation previews.

## Offline Operation & Troubleshooting
- After `./setup.sh`, `./start.sh` requires **zero internet access**.
- Logs are stored in `local_data/logs/`.
- If Ollama is unavailable, core inventory, POS billing, Excel/CSV imports, and Scikit-learn forecasting remain fully operational.
