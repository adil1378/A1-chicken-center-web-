"""
Regression tests for server-verified admin session endpoint (GET /admin/me & /api/v1/admin/me).
Proves roles and active status are resolved exclusively from DB admin_profiles via verified JWT,
never from JWT user_metadata or client-supplied claims.
"""
import asyncio
import time
import httpx
import jwt

from app.core.config import settings
from app.core.security import set_admin_profile_resolver
from app.main import app

TEST_SECRET = "super-secret-supabase-jwt-key-minimum-32-bytes-long!"


def run_async(coro):
    return asyncio.run(coro)


def make_jwt(user_id: str, email: str = "admin@example.com", exp_offset: int = 3600, extra: dict | None = None) -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "email": email,
        "aud": settings.JWT_AUDIENCE,
        "iss": settings.jwt_issuer,
        "iat": now,
        "exp": now + exp_offset,
        "role": "authenticated",
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, TEST_SECRET, algorithm="HS256")


def test_admin_me_rejects_unauthenticated_and_expired_tokens():
    original_secret = settings.SUPABASE_JWT_SECRET
    settings.SUPABASE_JWT_SECRET = TEST_SECRET

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # Missing header
            res_missing = await client.get("/admin/me")
            assert res_missing.status_code == 401

            # Forged/demo non-JWT string
            res_fake = await client.get("/admin/me", headers={"Authorization": "Bearer demo-owner-jwt-token"})
            assert res_fake.status_code == 401

            # Expired JWT
            expired_tok = make_jwt("11111111-1111-1111-1111-111111111111", exp_offset=-120)
            res_exp = await client.get("/admin/me", headers={"Authorization": f"Bearer {expired_tok}"})
            assert res_exp.status_code == 401

    try:
        run_async(_run())
    finally:
        settings.SUPABASE_JWT_SECRET = original_secret
        set_admin_profile_resolver(None)


def test_admin_me_rejects_customer_and_inactive_admin():
    original_secret = settings.SUPABASE_JWT_SECRET
    settings.SUPABASE_JWT_SECRET = TEST_SECRET

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # Ordinary customer (no admin_profiles record)
            set_admin_profile_resolver(lambda uid, token: None)
            cust_tok = make_jwt("customer-1", email="customer@example.com")
            res_cust = await client.get("/admin/me", headers={"Authorization": f"Bearer {cust_tok}"})
            assert res_cust.status_code == 403

            # Inactive admin
            set_admin_profile_resolver(
                lambda uid, token: {"id": uid, "role": "owner", "full_name": "Disabled Owner", "is_active": False}
            )
            inact_tok = make_jwt("inactive-1", email="oldowner@example.com")
            res_inact = await client.get("/admin/me", headers={"Authorization": f"Bearer {inact_tok}"})
            assert res_inact.status_code == 403

    try:
        run_async(_run())
    finally:
        settings.SUPABASE_JWT_SECRET = original_secret
        set_admin_profile_resolver(None)


def test_admin_me_returns_db_role_and_ignores_jwt_claimed_role():
    """
    Even if JWT user_metadata / app_metadata claims 'owner', server resolves authoritative 'staff'
    from admin_profiles DB and rejects owner-only endpoints with HTTP 403.
    """
    original_secret = settings.SUPABASE_JWT_SECRET
    settings.SUPABASE_JWT_SECRET = TEST_SECRET

    async def _run():
        set_admin_profile_resolver(
            lambda uid, token: {"id": uid, "role": "staff", "full_name": "Asif Butcher", "is_active": True}
        )
        spoofed_tok = make_jwt(
            "22222222-2222-2222-2222-222222222222",
            email="butcher@a1chickencenter.in",
            extra={"user_metadata": {"role": "owner"}, "app_metadata": {"role": "owner"}},
        )
        headers = {"Authorization": f"Bearer {spoofed_tok}"}

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            res_me = await client.get("/api/v1/admin/me", headers=headers)
            assert res_me.status_code == 200
            data = res_me.json()
            assert data == {
                "id": "22222222-2222-2222-2222-222222222222",
                "email": "butcher@a1chickencenter.in",
                "role": "staff",
                "fullName": "Asif Butcher",
                "isActive": True,
            }

            # Verify owner-only endpoint still rejects this caller despite spoofed JWT claims
            res_owner_only = await client.get("/admin/staff", headers=headers)
            assert res_owner_only.status_code == 403

    try:
        run_async(_run())
    finally:
        settings.SUPABASE_JWT_SECRET = original_secret
        set_admin_profile_resolver(None)
