#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT_DIR/local_data/logs"

for svc in backend frontend; do
  PID_FILE="$LOG_DIR/${svc}.pid"
  if [[ -f "$PID_FILE" ]]; then
    PID=$(cat "$PID_FILE")
    if kill -0 "$PID" 2>/dev/null; then
      kill "$PID"
      echo "[AssetX] Stopped $svc (PID $PID)"
    fi
    rm -f "$PID_FILE"
  fi
done

# Release Qwen model from memory if Ollama is running
if curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  curl -sf http://127.0.0.1:11434/api/generate -d '{"model":"qwen2.5:1.5b","prompt":"","keep_alive":0}' >/dev/null 2>&1 || true
fi

# Stop Ollama ONLY if AssetX started it
if [[ -f "$LOG_DIR/ollama.pid" ]]; then
  OPID=$(cat "$LOG_DIR/ollama.pid")
  if kill -0 "$OPID" 2>/dev/null; then
    kill "$OPID"
    echo "[AssetX] Stopped AssetX-owned Ollama (PID $OPID)"
  fi
  rm -f "$LOG_DIR/ollama.pid"
fi
