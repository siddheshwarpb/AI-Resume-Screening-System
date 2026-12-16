import hmac
import os
from collections.abc import Generator
from typing import Optional

from fastapi import Header, HTTPException, status
from sqlalchemy.orm import Session

from src.service import Services
from src.storage.database import SessionLocal

try:
    from src.config import get_settings as _get_settings
except ImportError:  # pragma: no cover
    _get_settings = None


def _configured_api_key() -> str:
    if _get_settings is not None:
        settings = _get_settings()
        val = getattr(settings, "api_key", None) or getattr(settings, "API_KEY", None)
        if val is not None:
            return str(val).strip()
    return os.getenv("API_KEY", "").strip()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_services() -> Services:
    return Services()


def require_api_key(x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")) -> None:
    expected = _configured_api_key()
    if not expected:
        return
    if not x_api_key or not hmac.compare_digest(x_api_key.strip(), expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API key",
        )
