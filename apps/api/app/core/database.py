"""
Database and Supabase Request Client Architecture.
Enforces request-scoped isolated headers, prevents concurrent state mutation,
and validates database connectivity status.
"""
from typing import Dict, Optional
import httpx
from app.core.config import PLACEHOLDER_SUPABASE_URL, settings


def get_base_supabase_headers(extra_headers: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    """Generates standard baseline headers for Supabase REST API requests using publishable key."""
    headers = {
        "apikey": settings.publishable_key,
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    if extra_headers:
        headers.update(extra_headers)
    return headers


def create_user_scoped_client(access_token: str) -> httpx.AsyncClient:
    """
    Creates an isolated request-scoped HTTP client for authenticated user operations.
    Passes publishable key in apikey and the user's verified JWT in Authorization.
    Preserves Supabase Row-Level Security (RLS) and auth.uid() context.
    """
    headers = get_base_supabase_headers({
        "Authorization": f"Bearer {access_token}"
    })
    return httpx.AsyncClient(
        base_url=settings.SUPABASE_URL.rstrip("/"),
        headers=headers,
        timeout=settings.DATABASE_TIMEOUT_SECONDS,
    )


def create_secret_admin_client() -> httpx.AsyncClient:
    """
    Creates an isolated client utilizing SUPABASE_SECRET_KEY for elevated server-only operations.
    Never places the secret API key in Authorization: Bearer. Sends in apikey only.
    Never exposed to client devices or normal user requests.
    """
    if not settings.SUPABASE_SECRET_KEY:
        raise RuntimeError("SUPABASE_SECRET_KEY is not configured on server.")

    headers = {
        "apikey": settings.SUPABASE_SECRET_KEY,
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    return httpx.AsyncClient(
        base_url=settings.SUPABASE_URL.rstrip("/"),
        headers=headers,
        timeout=settings.DATABASE_TIMEOUT_SECONDS,
    )


def create_public_client() -> httpx.AsyncClient:
    """Creates a public client using SUPABASE_PUBLISHABLE_KEY strictly constrained by public view permissions."""
    headers = get_base_supabase_headers()
    return httpx.AsyncClient(
        base_url=settings.SUPABASE_URL.rstrip("/"),
        headers=headers,
        timeout=settings.DATABASE_TIMEOUT_SECONDS,
    )


# Backward-compatible alias for existing callers
create_public_anon_client = create_public_client


def is_database_configured() -> bool:
    """True only when both Supabase URL and a non-placeholder public key are configured."""
    return settings.is_database_configured


def check_database_health_sync() -> Dict[str, str]:
    """Synchronous health check probe for fast local status evaluation."""
    url = (settings.SUPABASE_URL or "").strip()
    if not url or url == PLACEHOLDER_SUPABASE_URL:
        return {
            "status": "unconfigured",
            "message": "Supabase project URL is set to placeholder.",
        }
    if not settings.is_publishable_key_configured:
        return {
            "status": "unconfigured",
            "message": "Supabase public API key is unconfigured or set to placeholder.",
        }

    try:
        with httpx.Client(
            base_url=settings.SUPABASE_URL.rstrip("/"),
            headers=get_base_supabase_headers(),
            timeout=settings.DATABASE_TIMEOUT_SECONDS
        ) as client:
            response = client.get("/rest/v1/public_catalog_items", params={"limit": 1})
            if response.status_code == 200:
                return {"status": "connected", "latency_ms": f"{response.elapsed.total_seconds() * 1000:.1f}"}
            return {
                "status": "degraded",
                "code": str(response.status_code),
                "detail": response.text[:120],
            }
    except httpx.TimeoutException:
        return {"status": "timeout", "detail": f"Database request exceeded {settings.DATABASE_TIMEOUT_SECONDS}s timeout."}
    except Exception as exc:
        return {"status": "disconnected", "detail": str(exc)}


async def check_database_health() -> Dict[str, str]:
    """Asynchronous health check probe."""
    return check_database_health_sync()
