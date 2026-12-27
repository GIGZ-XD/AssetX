from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

# Project root: AssetX/
BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent
LOCAL_DATA_DIR = BASE_DIR / "local_data"


class Settings(BaseSettings):
    APP_NAME: str = "AssetX"
    APP_ENV: str = "development"
    HOST: str = "127.0.0.1"
    PORT: int = 8000
    FRONTEND_PORT: int = 5173

    SECRET_KEY: str = "dev-insecure-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    DATABASE_URL: str = f"sqlite:///{LOCAL_DATA_DIR / 'database' / 'assetx.db'}"
    MODELS_DIR: str = str(LOCAL_DATA_DIR / "models")
    EXPORTS_DIR: str = str(LOCAL_DATA_DIR / "exports")
    BACKUPS_DIR: str = str(LOCAL_DATA_DIR / "backups")
    LOGS_DIR: str = str(LOCAL_DATA_DIR / "logs")

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()

# Ensure local_data directories exist
for _dir in [
    LOCAL_DATA_DIR / "database",
    Path(settings.MODELS_DIR),
    Path(settings.EXPORTS_DIR),
    Path(settings.BACKUPS_DIR),
    Path(settings.LOGS_DIR),
]:
    _dir.mkdir(parents=True, exist_ok=True)
