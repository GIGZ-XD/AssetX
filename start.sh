#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT_DIR/local_data/logs"
mkdir -p "$ROOT_DIR/local_data/database" "$ROOT_DIR/local_data/models" "$ROOT_DIR/local_data/backups" "$ROOT_DIR/local_data/exports" "$LOG_DIR"

if [[ ! -d "$ROOT_DIR/backend/.venv" ]] || [[ ! -d "$ROOT_DIR/frontend/dist" ]]; then
  echo "[AssetX] Initial setup not complete. Please run ./setup.sh first."
  exit 1
fi

# 1. Check / Start Ollama (non-fatal if unavailable)
OLLAMA_STATUS="Unavailable (Core & Scikit-learn Edge AI remain active)"
if ! curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  if command -v ollama >/dev/null 2>&1; then
    echo "[AssetX] Starting local Ollama service..."
    nohup ollama serve > "$LOG_DIR/ollama.log" 2>&1 &
    echo $! > "$LOG_DIR/ollama.pid"
    for _ in {1..10}; do
      if curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
        break
      fi
      sleep 1
    done
  fi
fi

if curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  if curl -sf http://127.0.0.1:11434/api/tags | grep -q "qwen2.5:1.5b"; then
    echo "[AssetX] Preloading qwen2.5:1.5b into memory (keep_alive=-1)..."
    if curl -sf http://127.0.0.1:11434/api/generate -d '{"model":"qwen2.5:1.5b","prompt":"","keep_alive":-1}' >/dev/null 2>&1; then
      OLLAMA_STATUS="Ready (qwen2.5:1.5b preloaded)"
    else
      OLLAMA_STATUS="Running (model preload failed)"
    fi
  else
    OLLAMA_STATUS="Running (qwen2.5:1.5b missing - run ./setup.sh)"
  fi
fi

# 2. Start Backend if not already running
if [[ -f "$LOG_DIR/backend.pid" ]] && ! kill -0 "$(cat "$LOG_DIR/backend.pid")" 2>/dev/null; then
  rm -f "$LOG_DIR/backend.pid"
fi

if curl -sf http://127.0.0.1:8000/api/v1/health >/dev/null 2>&1; then
  echo "[AssetX] Backend already running on http://127.0.0.1:8000"
else
  echo "[AssetX] Running database migrations..."
  cd "$ROOT_DIR/backend"
  .venv/bin/alembic upgrade head >/dev/null 2>&1
  echo "[AssetX] Starting FastAPI backend on http://127.0.0.1:8000 ..."
  nohup .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 > "$LOG_DIR/backend.log" 2>&1 &
  echo $! > "$LOG_DIR/backend.pid"
fi

# 3. Start Frontend if not already running
if [[ -f "$LOG_DIR/frontend.pid" ]] && ! kill -0 "$(cat "$LOG_DIR/frontend.pid")" 2>/dev/null; then
  rm -f "$LOG_DIR/frontend.pid"
fi

if curl -sf http://localhost:5173 >/dev/null 2>&1; then
  echo "[AssetX] Frontend already running on http://localhost:5173"
else
  echo "[AssetX] Starting frontend on http://localhost:5173 ..."
  cd "$ROOT_DIR/frontend"
  nohup npm run preview -- --host 0.0.0.0 --port 5173 > "$LOG_DIR/frontend.log" 2>&1 &
  echo $! > "$LOG_DIR/frontend.pid"
fi

# 4. Wait for health
for _ in {1..15}; do
  if curl -sf http://127.0.0.1:8000/api/v1/health >/dev/null 2>&1 && curl -sf http://localhost:5173 >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo ""
echo "=========================================="
echo "  AssetX is Running!"
echo "  Frontend:  http://localhost:5173"
echo "  API Docs:  http://localhost:8000/docs"
echo "  AI Model:  $OLLAMA_STATUS"
echo "=========================================="

if command -v xdg-open >/dev/null 2>&1; then
  xdg-open http://localhost:5173 >/dev/null 2>&1 || true
fi
