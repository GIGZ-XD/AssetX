#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="$ROOT_DIR/local_data/backups/assetx_backup_${STAMP}.db"

if [[ -f "$ROOT_DIR/local_data/database/assetx.db" ]]; then
  sqlite3 "$ROOT_DIR/local_data/database/assetx.db" ".backup '$BACKUP_FILE'"
  echo "[AssetX] Backup created: $BACKUP_FILE"
else
  echo "[AssetX] No database found to backup."
  exit 1
fi
