#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: ./restore.sh <path-to-backup.db>"
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cp "$1" "$ROOT_DIR/local_data/database/assetx.db"
echo "[AssetX] Database restored from $1"
