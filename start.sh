#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "$ROOT_DIR/local_data/database" "$ROOT_DIR/local_data/models" "$ROOT_DIR/local_data/backups" "$ROOT_DIR/local_data/exports" "$ROOT_DIR/local_data/logs"

echo "[AssetX] Running database migrations..."
cd "$ROOT_DIR/backend"
.venv/bin/alembic upgrade head

echo "[AssetX] Starting FastAPI backend on http://127.0.0.1:8000 ..."
nohup .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 > "$ROOT_DIR/local_data/logs/backend.log" 2>&1 &
echo $! > "$ROOT_DIR/local_data/logs/backend.pid"

echo "[AssetX] Starting frontend on http://localhost:5173 ..."
cd "$ROOT_DIR/frontend"
nohup npm run preview -- --host 0.0.0.0 --port 5173 > "$ROOT_DIR/local_data/logs/frontend.log" 2>&1 &
echo $! > "$ROOT_DIR/local_data/logs/frontend.pid"

echo "[AssetX] Running! Access the app at: http://localhost:5173"
echo "[AssetX] API Docs available at: http://localhost:8000/docs"
