"""
Security and JWT Authentication Subsystem for A1 Chicken Center.
Supports JWKS-backed asymmetric signing (RS256/ES256) and legacy symmetric HS256.
Enforces real-time database role checks against admin_profiles.
"""
from typing import Any, Dict, List, Optional
import time
from fastapi import Depends, Header, HTTPException, status
import jwt
from jwt import PyJWKClient, PyJWTError, InvalidTokenError, ExpiredSignatureError

from app.core.config import settings


class JWKSManager:
    """Manages cached JWKS keys for asymmetric token verification with rotation support."""
    def __init__(self, jwks_url: str):
        self.jwks_url = jwks_url
        self._client: Optional[PyJWKClient] = None
        self._last_refresh: float = 0.0
        self._cache_ttl: float = 3600.0  # 1 hour cache

    @property
    def client(self) -> PyJWKClient:
        now = time.time()
        if self._client is None or (now - self._last_refresh) > self._cache_ttl:
            self._client = PyJWKClient(self.jwks_url, cache_keys=True, max_cached_keys=16)
            self._last_refresh = now
        return self._client

    def get_signing_key(self, token: str):
        return self.client.get_signing_key_from_jwt(token)


jwks_manager = JWKSManager(settings.jwks_url)


def verify_jwt_token(token: str) -> Dict[str, Any]:
    """
    Cryptographically verifies a Supabase Auth access token.
    Validates signature, issuer, audience, exp, nbf, and sub claims.
    """
    try:
        unverified_headers = jwt.get_unverified_header(token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed JWT token header.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    alg = unverified_headers.get("alg")
    if not alg:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing 'alg' in token header.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    options = {
        "verify_signature": True,
        "verify_exp": True,
        "verify_nbf": True,
        "verify_iss": True,
        "verify_aud": True,
        "require": ["exp", "sub", "iss", "aud"],
    }

    try:
        if alg in ("RS256", "ES256"):
            # Asymmetric verification via JWKS
            signing_key = jwks_manager.get_signing_key(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                issuer=settings.jwt_issuer,
                audience=settings.JWT_AUDIENCE,
                leeway=settings.JWT_LEEWAY_SECONDS,
                options=options,
            )
        elif alg == "HS256":
            # Symmetric verification via secret (dev / legacy)
            if not settings.SUPABASE_JWT_SECRET:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Server is not configured for symmetric HS256 JWT tokens.",
                    headers={"WWW-Authenticate": "Bearer"},
                )
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                issuer=settings.jwt_issuer,
                audience=settings.JWT_AUDIENCE,
                leeway=settings.JWT_LEEWAY_SECONDS,
                options=options,
            )
        else:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Unsupported signing algorithm: {alg}",
                headers={"WWW-Authenticate": "Bearer"},
            )
    except ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token signature has expired.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except (InvalidTokenError, PyJWTError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {str(exc)}",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    sub = payload.get("sub")
    if not sub or not isinstance(sub, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token subject ('sub') is invalid or missing.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return payload


class AdminUser:
    """Represents a verified active administrative user."""
    def __init__(
        self,
        user_id: str,
        role: str,
        full_name: str,
        is_active: bool,
        token: str,
        email: Optional[str] = None,
    ):
        self.user_id = user_id
        self.role = role
        self.full_name = full_name
        self.is_active = is_active
        self.token = token
        self.email = email


# In-memory / mock admin profile provider for decoupled testing and production DB resolution
_admin_profile_resolver = None


def set_admin_profile_resolver(resolver):
    global _admin_profile_resolver
    _admin_profile_resolver = resolver


async def resolve_admin_profile(user_id: str, token: str) -> Optional[Dict[str, Any]]:
    """Resolves admin profile from database or registered resolver."""
    if _admin_profile_resolver:
        res = _admin_profile_resolver(user_id, token)
        if hasattr(res, "__await__"):
            return await res
        return res

    # Production resolver: queries Supabase PostgREST admin_profiles endpoint
    from app.core.database import create_user_scoped_client
    try:
        async with create_user_scoped_client(token) as client:
            response = await client.get("/rest/v1/admin_profiles", params={"id": f"eq.{user_id}", "select": "*"})
            if response.status_code == 200:
                records = response.json()
                if records and isinstance(records, list):
                    return records[0]
    except Exception:
        return None
    return None


def require_admin_role(allowed_roles: List[str]):
    """
    FastAPI dependency factory enforcing that caller possesses an active admin profile
    matching one of the specified roles.
    """
    async def dependency(authorization: Optional[str] = Header(None)) -> AdminUser:
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Missing or malformed Authorization header.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        token = authorization.split("Bearer ", 1)[1].strip()
        claims = verify_jwt_token(token)
        user_id = claims["sub"]

        profile = await resolve_admin_profile(user_id, token)
        if not profile:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User does not have an administrative profile.",
            )

        is_active = profile.get("is_active", False)
        if not is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin account is inactive or has been deactivated.",
            )

        role = profile.get("role")
        if role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Required role: {allowed_roles}, caller role: {role}.",
            )

        return AdminUser(
            user_id=user_id,
            role=role,
            full_name=profile.get("full_name", ""),
            is_active=is_active,
            token=token,
            email=claims.get("email") if isinstance(claims.get("email"), str) else None,
        )

    return dependency
