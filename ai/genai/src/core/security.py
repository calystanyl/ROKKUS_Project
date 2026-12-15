"""Utilitas keamanan internal API authentication dan feature flags untuk deployment."""

import hmac
from fastapi import Header, HTTPException, status

from .config import settings


def is_production() -> bool:
    """Mengembalikan True jika ENVIRONMENT diset ke production."""
    return str(settings.ENVIRONMENT).strip().lower() == "production"


def is_whatsapp_enabled() -> bool:
    """Menentukan apakah modul WhatsApp aktif (default False di production, True di dev)."""
    if settings.WHATSAPP_ENABLED is not None:
        return bool(settings.WHATSAPP_ENABLED)
    return not is_production()


def get_allowed_origins() -> list[str]:
    """Mengembalikan daftar origin CORS yang diizinkan (tanpa wildcard di production)."""
    raw = str(getattr(settings, "ALLOWED_ORIGINS", "") or "").strip()
    origins = [o.strip() for o in raw.split(",") if o.strip()]
    if is_production():
        return [o for o in origins if o != "*"]
    return origins if origins else ["*"]


async def verify_internal_api_key(
    x_internal_api_key: str | None = Header(default=None, alias="X-Internal-API-Key"),
) -> None:
    """Memvalidasi header X-Internal-API-Key menggunakan perbandingan constant-time."""
    configured_key = (getattr(settings, "INTERNAL_API_KEY", None) or "").strip()

    if is_production():
        if not configured_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Internal API authentication is not configured",
            )
        if not x_internal_api_key or not hmac.compare_digest(
            x_internal_api_key.strip(), configured_key
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or missing internal API key",
            )
        return

    # Development: jika INTERNAL_API_KEY diset, tetap validasi; jika tidak, izinkan untuk pengujian lokal
    if configured_key:
        if not x_internal_api_key or not hmac.compare_digest(
            x_internal_api_key.strip(), configured_key
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or missing internal API key",
            )


async def require_whatsapp_enabled() -> None:
    """Memblokir akses endpoint WhatsApp jika dinonaktifkan pada environment."""
    if not is_whatsapp_enabled():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="WhatsApp module is disabled in this environment",
        )
