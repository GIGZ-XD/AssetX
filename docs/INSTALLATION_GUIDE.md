# AssetX Installation & Local Deployment Guide

## Prerequisites (Linux)
- Python 3.11+
- Node.js 18+ and npm
- `sqlite3`

## 1. Backend Setup
```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
```

## 2. Frontend Setup
```bash
cd frontend
npm install
npm run build
```

## 3. Optional: Seed Demo Data
```bash
backend/.venv/bin/python scripts/seed_demo_data.py
```

## 4. Start AssetX Locally (Offline-Ready)
```bash
./start.sh
```
- Frontend: `http://localhost:5173`
- Backend API & Swagger Docs: `http://localhost:8000/docs`

## 5. Stop, Backup, and Restore
```bash
./stop.sh
./backup.sh
./restore.sh local_data/backups/assetx_backup_YYYYMMDD_HHMMSS.db
```
