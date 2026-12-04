"""
Regression & integration tests for Phase 4 Task Group 5:
Admin Pricing & Availability UI-Data Integration Endpoints.

Covers:
1. GET /admin/pricing & /api/v1/admin/pricing joining products with current SCD Type-2 price rows.
2. GET /admin/availability & /api/v1/admin/availability joining products with current SCD Type-2 availability logs.
3. Honest handling of confirmed, explicit NULL, and missing/uninitialized records (no invented defaults).
4. RBAC: Active Staff and Owners succeed on /admin/pricing & /admin/availability, while /admin/products remains Owner-only; customers/inactive/unauthenticated denied.
5. Database error / network failure handling (HTTP 503).
"""
import asyncio
import time
import uuid

import httpx
import jwt

from app.core.config import settings
from app.core.security import set_admin_profile_resolver
from app.main import app
from app.services.admin import AdminService, get_admin_service

TEST_SECRET = "super-secret-supabase-jwt-key-minimum-32-bytes-long!"


def run_async(coro):
    return asyncio.run(coro)


def make_jwt(user_id: str, exp_offset: int = 3600) -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "aud": settings.JWT_AUDIENCE,
        "iss": settings.jwt_issuer,
        "iat": now,
        "exp": now + exp_offset,
        "role": "authenticated",
    }
    return jwt.encode(payload, TEST_SECRET, algorithm="HS256")


PRODUCTS_FIXTURE = [
    {
        "id": "curry-cut-skinless",
        "category_id": "curry-cut",
        "name": "Curry Cut Chicken (Skinless)",
        "description": "Bone-in curry cut",
        "culinary_use": "Curries",
        "unit_type": "kg",
        "default_weight": 1.0,
        "is_catch_weight": True,
        "display_order": 1,
        "is_active": True,
        "created_at": "2026-11-20T00:00:00Z",
        "updated_at": "2026-11-20T00:00:00Z",
    },
    {
        "id": "farm-fresh-brown-eggs",
        "category_id": "eggs",
        "name": "Farm Fresh Brown Eggs",
        "description": "Brown table eggs",
        "culinary_use": "Breakfast",
        "unit_type": "tray",
        "default_weight": None,
        "is_catch_weight": False,
        "display_order": 2,
        "is_active": True,
        "created_at": "2026-11-20T00:00:00Z",
        "updated_at": "2026-11-20T00:00:00Z",
    },
    {
        "id": "chicken-wings",
        "category_id": "lollipop-wings",
        "name": "Chicken Wings",
        "description": "Fresh wings",
        "culinary_use": "Grill",
        "unit_type": "kg",
        "default_weight": 1.0,
        "is_catch_weight": True,
        "display_order": 3,
        "is_active": False,
        "created_at": "2026-11-20T00:00:00Z",
        "updated_at": "2026-11-20T00:00:00Z",
    },
    {
        "id": "unseeded-new-cut",
        "category_id": "curry-cut",
        "name": "Newly Added Uninitialized Cut",
        "description": "No price/avail logs yet",
        "culinary_use": "Roast",
        "unit_type": "kg",
        "default_weight": 1.0,
        "is_catch_weight": True,
        "display_order": 4,
        "is_active": True,
        "created_at": "2026-12-04T08:00:00Z",
        "updated_at": "2026-12-04T08:00:00Z",
    },
]

PRICES_FIXTURE = [
    {
        "id": str(uuid.uuid4()),
        "product_id": "curry-cut-skinless",
        "pricing_unit": "kg",
        "price_per_unit": 240.00,
        "currency": "INR",
        "reason_for_change": "Morning mandi opening rate",
        "effective_from": "2026-12-04T06:00:00Z",
        "effective_to": None,
        "is_current": True,
        "recorded_by_type": "admin",
        "updated_by": "11111111-1111-1111-1111-111111111111",
    },
    {
        "id": str(uuid.uuid4()),
        "product_id": "farm-fresh-brown-eggs",
        "pricing_unit": "tray",
        "price_per_unit": None,
        "currency": "INR",
        "reason_for_change": "Initial catalog seed awaiting daily counter pricing",
        "effective_from": "2026-11-20T00:00:00Z",
        "effective_to": None,
        "is_current": True,
        "recorded_by_type": "system",
        "updated_by": None,
    },
    {
        "id": str(uuid.uuid4()),
        "product_id": "chicken-wings",
        "pricing_unit": "pack",  # Mismatched unit against product.unit_type='kg' -> ignored
        "price_per_unit": 999.00,
        "currency": "INR",
        "reason_for_change": "Stale wrong unit",
        "effective_from": "2026-12-01T00:00:00Z",
        "effective_to": None,
        "is_current": True,
        "recorded_by_type": "admin",
        "updated_by": "11111111-1111-1111-1111-111111111111",
    },
]

AVAILABILITY_FIXTURE = [
    {
        "id": str(uuid.uuid4()),
        "product_id": "curry-cut-skinless",
        "status": "available",
        "internal_notes": "20kg dressed on counter",
        "reason_code": "IN_STOCK",
        "effective_from": "2026-12-04T06:30:00Z",
        "effective_to": None,
        "is_current": True,
        "recorded_by_type": "admin",
        "updated_by": "22222222-2222-2222-2222-222222222222",
    },
    {
        "id": str(uuid.uuid4()),
        "product_id": "farm-fresh-brown-eggs",
        "status": "unconfirmed",
        "internal_notes": "Awaiting farm delivery",
        "reason_code": "SUPPLIER_DELAY",
        "effective_from": "2026-12-04T05:30:00Z",
        "effective_to": None,
        "is_current": True,
        "recorded_by_type": "admin",
        "updated_by": "22222222-2222-2222-2222-222222222222",
    },
    {
        "id": str(uuid.uuid4()),
        "product_id": "chicken-wings",
        "status": "unavailable",
        "internal_notes": "Sold out for morning lot",
        "reason_code": "OUT_OF_STOCK",
        "effective_from": "2026-12-04T07:00:00Z",
        "effective_to": None,
        "is_current": True,
        "recorded_by_type": "admin",
        "updated_by": "22222222-2222-2222-2222-222222222222",
    },
]


def make_mock_service(fail_network: bool = False) -> AdminService:
    def handler(request: httpx.Request) -> httpx.Response:
        if fail_network:
            raise httpx.ConnectError("PostgREST unreachable", request=request)
        path = request.url.path
        query = str(request.url.query)
        if "/rest/v1/products" in path:
            return httpx.Response(200, json=PRODUCTS_FIXTURE)
        if "/rest/v1/product_price_history" in path:
            assert "is_current=eq.true" in query
            return httpx.Response(200, json=PRICES_FIXTURE)
        if "/rest/v1/product_availability_logs" in path:
            assert "is_current=eq.true" in query
            return httpx.Response(200, json=AVAILABILITY_FIXTURE)
        return httpx.Response(404, json={"detail": "Unexpected path"})

    transport = httpx.MockTransport(handler)
    client = httpx.AsyncClient(transport=transport, base_url="https://mock-supabase.co")
    return AdminService(custom_client=client)


def test_pricing_overview_returns_db_rates_nulls_and_missing_honestly():
    async def _test():
        orig_secret = settings.SUPABASE_JWT_SECRET
        settings.SUPABASE_JWT_SECRET = TEST_SECRET
        app.dependency_overrides[get_admin_service] = lambda: make_mock_service()
        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "staff", "is_active": True, "full_name": "Asif Bhai"
        })
        headers = {"Authorization": f"Bearer {make_jwt('22222222-2222-2222-2222-222222222222')}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                for prefix in ("/admin/pricing", "/api/v1/admin/pricing"):
                    res = await client.get(prefix, headers=headers)
                    assert res.status_code == 200
                    rows = res.json()
                    assert len(rows) == 4

                    by_id = {r["productId"]: r for r in rows}

                    # 1. Confirmed price
                    curry = by_id["curry-cut-skinless"]
                    assert curry["pricePerUnit"] == 240.0
                    assert curry["currency"] == "INR"
                    assert curry["pricingUnit"] == "kg"
                    assert curry["effectiveFrom"].startswith("2026-12-04T06:00:00")
                    assert curry["reasonForChange"] == "Morning mandi opening rate"
                    assert curry["hasCurrentPriceRecord"] is True

                    # 2. Explicit NULL price record -> never coerced to 0
                    eggs = by_id["farm-fresh-brown-eggs"]
                    assert eggs["pricePerUnit"] is None
                    assert eggs["currency"] == "INR"
                    assert eggs["effectiveFrom"].startswith("2026-11-20T00:00:00")
                    assert eggs["hasCurrentPriceRecord"] is True

                    # 3. Unit mismatch ignored -> does not invent mismatched pack rate for kg product
                    wings = by_id["chicken-wings"]
                    assert wings["isActive"] is False
                    assert wings["pricePerUnit"] is None
                    assert wings["hasCurrentPriceRecord"] is False

                    # 4. Completely uninitialized product -> preserves missing state
                    uninit = by_id["unseeded-new-cut"]
                    assert uninit["pricePerUnit"] is None
                    assert uninit["currency"] is None
                    assert uninit["effectiveFrom"] is None
                    assert uninit["hasCurrentPriceRecord"] is False
        finally:
            settings.SUPABASE_JWT_SECRET = orig_secret
            set_admin_profile_resolver(None)
            app.dependency_overrides.clear()

    run_async(_test())


def test_availability_overview_returns_real_states_without_inferring_available():
    async def _test():
        orig_secret = settings.SUPABASE_JWT_SECRET
        settings.SUPABASE_JWT_SECRET = TEST_SECRET
        app.dependency_overrides[get_admin_service] = lambda: make_mock_service()
        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "staff", "is_active": True, "full_name": "Asif Bhai"
        })
        headers = {"Authorization": f"Bearer {make_jwt('22222222-2222-2222-2222-222222222222')}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                for prefix in ("/admin/availability", "/api/v1/admin/availability"):
                    res = await client.get(prefix, headers=headers)
                    assert res.status_code == 200
                    rows = res.json()
                    assert len(rows) == 4

                    by_id = {r["productId"]: r for r in rows}

                    assert by_id["curry-cut-skinless"]["availabilityStatus"] == "available"
                    assert by_id["curry-cut-skinless"]["reasonCode"] == "IN_STOCK"
                    assert by_id["curry-cut-skinless"]["internalNotes"] == "20kg dressed on counter"
                    assert by_id["curry-cut-skinless"]["hasCurrentAvailabilityRecord"] is True

                    assert by_id["farm-fresh-brown-eggs"]["availabilityStatus"] == "unconfirmed"
                    assert by_id["farm-fresh-brown-eggs"]["reasonCode"] == "SUPPLIER_DELAY"
                    assert by_id["farm-fresh-brown-eggs"]["hasCurrentAvailabilityRecord"] is True

                    assert by_id["chicken-wings"]["availabilityStatus"] == "unavailable"
                    assert by_id["chicken-wings"]["reasonCode"] == "OUT_OF_STOCK"
                    assert by_id["chicken-wings"]["hasCurrentAvailabilityRecord"] is True

                    # Missing log row MUST stay null, NEVER inferred as "available"
                    uninit = by_id["unseeded-new-cut"]
                    assert uninit["availabilityStatus"] is None
                    assert uninit["effectiveFrom"] is None
                    assert uninit["hasCurrentAvailabilityRecord"] is False
        finally:
            settings.SUPABASE_JWT_SECRET = orig_secret
            set_admin_profile_resolver(None)
            app.dependency_overrides.clear()

    run_async(_test())


def test_pricing_availability_overview_authorization_and_network_errors():
    async def _test():
        orig_secret = settings.SUPABASE_JWT_SECRET
        settings.SUPABASE_JWT_SECRET = TEST_SECRET

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. Unauthenticated -> 401
                for ep in ("/admin/pricing", "/admin/availability"):
                    res_unauth = await client.get(ep)
                    assert res_unauth.status_code == 401

                # 2. Customer (no admin_profiles row) -> 403
                set_admin_profile_resolver(lambda uid, token: None)
                cust_headers = {"Authorization": f"Bearer {make_jwt('33333333-3333-3333-3333-333333333333')}"}
                for ep in ("/admin/pricing", "/admin/availability"):
                    res_cust = await client.get(ep, headers=cust_headers)
                    assert res_cust.status_code == 403

                # 3. Inactive admin -> 403
                set_admin_profile_resolver(lambda uid, token: {
                    "id": uid, "role": "staff", "is_active": False, "full_name": "Inactive"
                })
                for ep in ("/admin/pricing", "/admin/availability"):
                    res_inact = await client.get(ep, headers=cust_headers)
                    assert res_inact.status_code == 403

                # 4. Staff permitted on /admin/pricing & /admin/availability, still denied on /admin/products
                set_admin_profile_resolver(lambda uid, token: {
                    "id": uid, "role": "staff", "is_active": True, "full_name": "Active Staff"
                })
                app.dependency_overrides[get_admin_service] = lambda: make_mock_service()
                staff_headers = {"Authorization": f"Bearer {make_jwt('22222222-2222-2222-2222-222222222222')}"}
                assert (await client.get("/admin/pricing", headers=staff_headers)).status_code == 200
                assert (await client.get("/admin/availability", headers=staff_headers)).status_code == 200
                assert (await client.get("/admin/products", headers=staff_headers)).status_code == 403

                # 5. Network failure returns 503 honestly
                app.dependency_overrides[get_admin_service] = lambda: make_mock_service(fail_network=True)
                assert (await client.get("/admin/pricing", headers=staff_headers)).status_code == 503
                assert (await client.get("/admin/availability", headers=staff_headers)).status_code == 503
        finally:
            settings.SUPABASE_JWT_SECRET = orig_secret
            set_admin_profile_resolver(None)
            app.dependency_overrides.clear()

    run_async(_test())
