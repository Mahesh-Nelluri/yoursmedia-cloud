"""Application configuration loaded from environment variables."""
import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _origins(raw):
    return [item.strip() for item in (raw or "").split(",") if item.strip()]


class Config:
    # Core
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY") or SECRET_KEY
    FLASK_DEBUG = os.getenv("FLASK_DEBUG", "false").lower() == "true"

    # Database: SQLite file in backend/instance by default
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL") or f"sqlite:///{BASE_DIR / 'instance' / 'yoursmedia.db'}"
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Built React front end served by Flask in production (npm run build in frontend/)
    FRONTEND_DIST = os.getenv("FRONTEND_DIST") or str(BASE_DIR.parent / "frontend" / "dist")

    # Storage
    UPLOAD_FOLDER = os.getenv("UPLOAD_FOLDER") or str(BASE_DIR / "uploads")
    MAX_FILE_SIZE = int(float(os.getenv("MAX_FILE_SIZE_MB", "25")) * 1024 * 1024)
    MAX_CONTENT_LENGTH = max(MAX_FILE_SIZE * 3, 60 * 1024 * 1024)  # request cap (bulk uploads)
    ALLOWED_EXTENSIONS = {"pdf", "doc", "docx"}

    # JWT auth: httpOnly cookie (browser) or Authorization: Bearer header (API clients)
    JWT_TOKEN_LOCATION = ["cookies", "headers"]
    JWT_COOKIE_SECURE = os.getenv("JWT_COOKIE_SECURE", "false").lower() == "true"
    JWT_COOKIE_SAMESITE = "Lax"
    JWT_ACCESS_COOKIE_PATH = "/"
    JWT_COOKIE_CSRF_PROTECT = False
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=int(os.getenv("JWT_EXPIRES_HOURS", "12")))

    # CORS
    CORS_ORIGINS = _origins(os.getenv("CORS_ORIGINS", "http://localhost:3001,http://127.0.0.1:3001"))
