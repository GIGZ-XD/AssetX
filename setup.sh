#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
echo "=== AssetX Automated Setup ==="
echo "[1/6] Checking system dependencies..."

for cmd in python3 node npm curl sqlite3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required command '$cmd' not found. Please install it (e.g. 'sudo dnf install $cmd') and re-run ./setup.sh."
    exit 1
  fi
done

if ! command -v ollama >/dev/null 2>&1; then
  echo "Ollama not found. Installing Ollama (requires sudo)..."
  curl -fsSL https://ollama.com/install.sh | sh
fi

echo "[2/6] Creating local data directories..."
mkdir -p "$ROOT_DIR/local_data/database" "$ROOT_DIR/local_data/models" "$ROOT_DIR/local_data/backups" "$ROOT_DIR/local_data/exports" "$ROOT_DIR/local_data/logs"

echo "[3/6] Setting up Python virtual environment and backend dependencies..."
cd "$ROOT_DIR/backend"
if [[ ! -d ".venv" ]]; then
  python3 -m venv .venv
fi
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install --quiet -r requirements.txt

echo "[4/6] Running Alembic database migrations (preserving existing data)..."
.venv/bin/alembic upgrade head

echo "[5/6] Setting up frontend dependencies and production build..."
cd "$ROOT_DIR/frontend"
if [[ ! -d "node_modules" ]]; then
  npm ci
fi
if [[ ! -d "dist" ]]; then
  npm run build
fi

echo "[6/6] Checking Ollama & qwen2.5:1.5b..."
if ! curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  echo "Starting Ollama service..."
  nohup ollama serve > "$ROOT_DIR/local_data/logs/ollama.log" 2>&1 &
  echo $! > "$ROOT_DIR/local_data/logs/ollama.pid"
  sleep 2
fi

if curl -sf http://127.0.0.1:11434/api/tags | grep -q "qwen2.5:1.5b"; then
  echo "Model qwen2.5:1.5b is already installed."
else
  echo "Downloading qwen2.5:1.5b..."
  ollama pull qwen2.5:1.5b
fi

echo "=== Setup Complete! Run ./start.sh to launch AssetX ==="
