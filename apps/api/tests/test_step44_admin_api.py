"""
Automated Test Suite for Step 4.4: Admin APIs and Role-Based Authorization.
Covers:
1. Rejection of unauthenticated requests (HTTP 401).
2. Customer denial from administrative endpoints (HTTP 403).
3. Inactive admin denial (HTTP 403).
4. Active staff operational access (pricing, availability, stock reports).
5. Active staff denial from owner-only endpoints (financials, staff management, products, categories, procurement, expenses).
6. Active owner access to all authorized endpoints.
7. Product management CRUD & packaging constraints.
8. Category management CRUD & references.
9. Staff listing and management with sole-owner protection.
10. Procurement (purchase batches) and operating expenses.
11. Verification that unauthorized bootstrap HTTP endpoint returns HTTP 404.
12. NULL price validity and input validation (HTTP 422).
13. Dual-route mounting (/admin and /api/v1/admin).
"""
import asyncio
from datetime import date, datetime, timezone
import json
import time
from typing import Any, Dict, List
import uuid

import jwt
import pytest
import httpx

from app.main import app
from app.core.config import settings
from app.core.security import AdminUser, set_admin_profile_resolver
from app.models.schemas.admin import (
    AvailabilityHistoryItem,
    AvailabilityPublishRequest,
    FinancialAnalyticsReport,
    OperationalStockReport,
    PriceHistoryItem,
    PricePublishRequest,
    PublishAvailabilityResponse,
    PublishPriceResponse,
    StaffManageRequest,
    StaffManageResponse,
)
from app.services.admin import AdminService, get_admin_service

TEST_SECRET = "super-secret-supabase-jwt-key-minimum-32-bytes-long!"


def run_async(coro):
    """Executes an async coroutine synchronously using standard asyncio.run."""
    return asyncio.run(coro)


@pytest.fixture(autouse=True)
def configure_test_jwt_secret():
    """Ensure settings use the test secret during testing."""
    original_secret = settings.SUPABASE_JWT_SECRET
    settings.SUPABASE_JWT_SECRET = TEST_SECRET
    yield
    settings.SUPABASE_JWT_SECRET = original_secret
    set_admin_profile_resolver(None)


def create_test_jwt(
    user_id: str,
    role: str = "authenticated",
    exp_offset: int = 3600,
) -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "aud": settings.JWT_AUDIENCE,
        "iss": settings.jwt_issuer,
        "iat": now,
        "exp": now + exp_offset,
        "role": role,
    }
    return jwt.encode(payload, TEST_SECRET, algorithm="HS256")


def make_mock_admin_service(active_role: str = "owner") -> AdminService:
    """Creates a mock AdminService backed by an in-memory transport mimicking PostgREST responses."""
    price_history_db = [
        {
            "id": str(uuid.uuid4()),
            "product_id": "curry-cut-skinless",
            "pricing_unit": "kg",
            "price_per_unit": 260.00,
            "currency": "INR",
            "reason_for_change": "Afternoon price adjustment",
            "effective_from": "2026-11-24T12:00:00Z",
            "effective_to": None,
            "is_current": True,
            "recorded_by_type": "admin",
            "updated_by": "11111111-1111-1111-1111-111111111111",
        },
        {
            "id": str(uuid.uuid4()),
            "product_id": "curry-cut-skinless",
            "pricing_unit": "kg",
            "price_per_unit": 240.00,
            "currency": "INR",
            "reason_for_change": "Morning opening rate",
            "effective_from": "2026-11-24T06:00:00Z",
            "effective_to": "2026-11-24T12:00:00Z",
            "is_current": False,
            "recorded_by_type": "admin",
            "updated_by": "11111111-1111-1111-1111-111111111111",
        },
    ]

    avail_history_db = [
        {
            "id": str(uuid.uuid4()),
            "product_id": "curry-cut-skinless",
            "status": "available",
            "internal_notes": "Fresh afternoon stock",
            "reason_code": "IN_STOCK",
            "effective_from": "2026-11-24T12:00:00Z",
            "effective_to": None,
            "is_current": True,
            "recorded_by_type": "admin",
            "updated_by": "11111111-1111-1111-1111-111111111111",
        }
    ]

    products_db = [
        {
            "id": "curry-cut-skinless",
            "category_id": "fresh-cuts",
            "name": "Curry Cut (Skinless)",
            "description": "Tender bone-in chicken cut into even pieces.",
            "culinary_use": "Ideal for home curries and stews.",
            "image_src": "/images/curry-cut.jpg",
            "unit_type": "kg",
            "default_weight": 1.0,
            "is_catch_weight": True,
            "pieces_per_unit": 14,
            "min_order_weight": 0.5,
            "max_order_weight": 5.0,
            "customizations": {},
            "display_order": 1,
            "is_active": True,
            "created_at": "2026-11-20T00:00:00Z",
            "updated_at": "2026-11-20T00:00:00Z",
        }
    ]

    categories_db = [
        {
            "id": "fresh-cuts",
            "name": "Fresh Cuts",
            "tagline": "Farm-fresh chicken processed daily",
            "icon_name": "Flame",
            "display_order": 1,
            "is_active": True,
            "created_at": "2026-11-20T00:00:00Z",
            "updated_at": "2026-11-20T00:00:00Z",
        }
    ]

    staff_db = [
        {
            "id": "11111111-1111-1111-1111-111111111111",
            "role": "owner",
            "full_name": "Primary Store Owner",
            "is_active": True,
            "created_at": "2026-11-20T00:00:00Z",
            "updated_at": "2026-11-20T00:00:00Z",
        }
    ]

    purchase_batches_db = [
        {
            "id": str(uuid.uuid4()),
            "batch_date": "2026-11-24",
            "supplier_name": "Baramati Agro Farm",
            "supplier_invoice_ref": "INV-2026-9901",
            "bird_count": 500,
            "live_weight_kg": 1100.0,
            "total_purchase_cost": 121000.0,
            "effective_cost_per_kg": 110.0,
            "actual_dressed_weight_kg": 770.0,
            "recorded_waste_kg": 330.0,
            "notes": "Grade A healthy broiler batch",
            "created_by": "11111111-1111-1111-1111-111111111111",
            "created_at": "2026-11-24T06:00:00Z",
        }
    ]

    operating_expenses_db = [
        {
            "id": str(uuid.uuid4()),
            "expense_date": "2026-11-24",
            "category": "ice",
            "amount": 450.0,
            "description": "50kg commercial food-grade ice blocks",
            "receipt_reference": "RCP-4412",
            "logged_by": "11111111-1111-1111-1111-111111111111",
            "created_at": "2026-11-24T07:00:00Z",
        }
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        query = str(request.url.query)
        body = request.read().decode("utf-8")
        payload = json.loads(body) if body else {}

        # 1. Stored Procedures (RPC)
        if "/rpc/publish_intraday_price" in path:
            assert "p_new_price" in payload, f"Expected p_new_price in RPC payload, got {list(payload.keys())}"
            assert "p_price_per_unit" not in payload, "Legacy mismatched key p_price_per_unit sent!"
            new_id = str(uuid.uuid4())
            return httpx.Response(200, json=new_id)

        if "/rpc/get_price_history" in path:
            return httpx.Response(200, json=price_history_db)

        if "/rpc/publish_intraday_availability" in path:
            assert "p_new_status" in payload, f"Expected p_new_status in RPC payload, got {list(payload.keys())}"
            assert "p_status" not in payload, "Legacy mismatched key p_status sent!"
            new_id = str(uuid.uuid4())
            return httpx.Response(200, json=new_id)

        if "/rpc/get_availability_history" in path:
            return httpx.Response(200, json=avail_history_db)

        if "/rpc/get_staff_operational_report" in path:
            return httpx.Response(200, json={
                "timestamp": "2026-11-24T12:00:00Z",
                "active_products_count": 12,
                "in_stock_count": 10,
                "unconfirmed_stock_count": 2,
                "unavailable_count": 0,
                "pending_prices_count": 2,
            })

        if "/rpc/get_owner_financial_analytics" in path:
            return httpx.Response(200, json={
                "business_timezone": "Asia/Kolkata",
                "reporting_window": {
                    "start_date": payload.get("p_start_date", "2026-11-01"),
                    "end_date": payload.get("p_end_date", "2026-11-20"),
                },
                "procurement_expenditure_inr": 0.0,
                "operating_expenses_inr": 0.0,
                "gross_sales_revenue_inr": None,
                "cost_of_goods_sold_inr": None,
                "gross_profit_inr": None,
                "net_profit_inr": None,
                "profit_status": "insufficient_data",
                "audit_note": "Gross/Net profit calculations require Phase 5 verified sales orders and batch slaughter deduction records.",
            })

        if "/rpc/admin_manage_staff_profile" in path:
            target_id = payload.get("p_target_id")
            new_role = payload.get("p_new_role")
            is_active = payload.get("p_is_active")
            if target_id == "99999999-9999-9999-9999-999999999999" and (new_role == "staff" or is_active is False):
                return httpx.Response(400, json={"message": "Operation Aborted: Cannot demote or deactivate the sole active store owner."})
            return httpx.Response(200, json={
                "status": "success",
                "target_id": str(target_id),
            })

        # 2. Table: products
        if "/rest/v1/products" in path:
            if request.method == "GET":
                return httpx.Response(200, json=products_db)
            if request.method == "POST":
                if payload.get("id") == "duplicate-product":
                    return httpx.Response(409, json={"message": "duplicate key value violates unique constraint \"products_pkey\""})
                if payload.get("category_id") == "non-existent-cat":
                    return httpx.Response(400, json={"message": "violates foreign key constraint \"products_category_id_fkey\""})
                item = dict(payload)
                item.setdefault("display_order", 0)
                item.setdefault("is_active", True)
                item.setdefault("created_at", "2026-11-24T12:00:00Z")
                item.setdefault("updated_at", "2026-11-24T12:00:00Z")
                return httpx.Response(201, json=[item])
            if request.method == "PATCH":
                if "id=eq.not-found-product" in query:
                    return httpx.Response(200, json=[])
                item = dict(products_db[0])
                item.update(payload)
                item["updated_at"] = "2026-11-24T12:30:00Z"
                return httpx.Response(200, json=[item])

        # 3. Table: categories
        if "/rest/v1/categories" in path:
            if request.method == "GET":
                return httpx.Response(200, json=categories_db)
            if request.method == "POST":
                if payload.get("id") == "duplicate-cat":
                    return httpx.Response(409, json={"message": "duplicate key value violates unique constraint \"categories_pkey\""})
                item = dict(payload)
                item.setdefault("display_order", 0)
                item.setdefault("is_active", True)
                item.setdefault("created_at", "2026-11-24T12:00:00Z")
                item.setdefault("updated_at", "2026-11-24T12:00:00Z")
                return httpx.Response(201, json=[item])
            if request.method == "PATCH":
                if "id=eq.not-found-cat" in query:
                    return httpx.Response(200, json=[])
                item = dict(categories_db[0])
                item.update(payload)
                item["updated_at"] = "2026-11-24T12:30:00Z"
                return httpx.Response(200, json=[item])

        # 4. Table: admin_profiles
        if "/rest/v1/admin_profiles" in path:
            if request.method == "GET":
                return httpx.Response(200, json=staff_db)

        # 5. Table: purchase_batches
        if "/rest/v1/purchase_batches" in path:
            if request.method == "GET":
                return httpx.Response(200, json=purchase_batches_db)
            if request.method == "POST":
                item = dict(payload)
                item["id"] = str(uuid.uuid4())
                live_wt = item.get("live_weight_kg", 1.0)
                tot_cost = item.get("total_purchase_cost", 1.0)
                item["effective_cost_per_kg"] = round(tot_cost / live_wt, 2)
                item["created_at"] = "2026-11-24T12:00:00Z"
                return httpx.Response(201, json=[item])

        # 6. Table: operating_expenses
        if "/rest/v1/operating_expenses" in path:
            if request.method == "GET":
                return httpx.Response(200, json=operating_expenses_db)
            if request.method == "POST":
                item = dict(payload)
                item["id"] = str(uuid.uuid4())
                item["created_at"] = "2026-11-24T12:00:00Z"
                return httpx.Response(201, json=[item])

        return httpx.Response(404, json={"message": f"Resource not found: {path}"})

    transport = httpx.MockTransport(handler)
    mock_client = httpx.AsyncClient(transport=transport, base_url="https://mock-supabase.co")
    return AdminService(custom_client=mock_client)


# =====================================================================
# 1. Authentication & Role Segregation Rejection Tests
# =====================================================================

def test_unauthenticated_request_rejected():
    """Verify unauthenticated requests to all admin endpoints return HTTP 401."""
    async def _test():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            endpoints = [
                ("POST", "/admin/pricing", {}),
                ("GET", "/admin/reports/operational", None),
                ("GET", "/admin/analytics/financials?start_date=2026-11-01&end_date=2026-11-20", None),
                ("GET", "/admin/staff", None),
                ("POST", "/admin/staff", {}),
                ("GET", "/admin/products", None),
                ("POST", "/admin/products", {}),
                ("PATCH", "/admin/products/curry-cut-skinless", {}),
                ("PATCH", "/admin/products/curry-cut-skinless/status", {"is_active": False}),
                ("GET", "/admin/categories", None),
                ("POST", "/admin/categories", {}),
                ("PATCH", "/admin/categories/fresh-cuts", {}),
                ("PATCH", "/admin/categories/fresh-cuts/status", {"is_active": False}),
                ("GET", "/admin/procurement/batches", None),
                ("POST", "/admin/procurement/batches", {}),
                ("GET", "/admin/expenses", None),
                ("POST", "/admin/expenses", {}),
            ]
            for method, ep, body in endpoints:
                if method == "GET":
                    res = await client.get(ep)
                elif method == "POST":
                    res = await client.post(ep, json=body)
                elif method == "PATCH":
                    res = await client.patch(ep, json=body)
                assert res.status_code == 401, f"{method} {ep} did not return 401, got {res.status_code}"
                assert "Bearer" in res.headers.get("WWW-Authenticate", "")

    run_async(_test())


def test_customer_user_denied_admin_endpoints():
    """Verify customer users (not in admin_profiles) are rejected with HTTP 403."""
    async def _test():
        set_admin_profile_resolver(lambda uid, token: None)
        token = create_test_jwt(user_id="customer-uuid-1111")
        headers = {"Authorization": f"Bearer {token}"}

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            endpoints = [
                "/admin/reports/operational",
                "/admin/products",
                "/admin/categories",
                "/admin/staff",
                "/admin/procurement/batches",
                "/admin/expenses",
            ]
            for ep in endpoints:
                res = await client.get(ep, headers=headers)
                assert res.status_code == 403, f"{ep} did not return 403 for customer"
                assert "administrative profile" in res.json().get("detail", "").lower()

    run_async(_test())


def test_inactive_admin_denied_admin_endpoints():
    """Verify deactivated admin accounts (is_active=False) are rejected with HTTP 403."""
    async def _test():
        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "staff", "is_active": False, "full_name": "Deactivated Staff"
        })
        token = create_test_jwt(user_id="inactive-staff-uuid")
        headers = {"Authorization": f"Bearer {token}"}

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            endpoints = [
                "/admin/reports/operational",
                "/admin/products",
                "/admin/categories",
                "/admin/staff",
                "/admin/procurement/batches",
                "/admin/expenses",
            ]
            for ep in endpoints:
                res = await client.get(ep, headers=headers)
                assert res.status_code == 403, f"{ep} did not return 403 for inactive staff"
                assert "inactive" in res.json().get("detail", "").lower()

    run_async(_test())


def test_staff_denied_owner_only_endpoints():
    """Verify active staff are forbidden (HTTP 403) from accessing all owner-only endpoints."""
    async def _test():
        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "staff", "is_active": True, "full_name": "Active Staff Butcher"
        })
        token = create_test_jwt(user_id="active-staff-uuid")
        headers = {"Authorization": f"Bearer {token}"}

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            endpoints = [
                ("GET", "/admin/analytics/financials?start_date=2026-11-01&end_date=2026-11-20", None),
                ("GET", "/admin/staff", None),
                ("POST", "/admin/staff", {
                    "target_user_id": str(uuid.uuid4()), "role": "staff", "is_active": True, "full_name": "New Trainee"
                }),
                ("GET", "/admin/products", None),
                ("POST", "/admin/products", {
                    "id": "new-test", "category_id": "fresh-cuts", "name": "Test", "description": "Desc",
                    "culinary_use": "Use", "unit_type": "kg", "default_weight": 1.0, "is_catch_weight": True
                }),
                ("PATCH", "/admin/products/curry-cut-skinless", {"name": "New Name"}),
                ("PATCH", "/admin/products/curry-cut-skinless/status", {"is_active": False}),
                ("GET", "/admin/categories", None),
                ("POST", "/admin/categories", {
                    "id": "new-cat", "name": "New Cat", "tagline": "Tagline"
                }),
                ("PATCH", "/admin/categories/fresh-cuts", {"name": "Updated Cat"}),
                ("PATCH", "/admin/categories/fresh-cuts/status", {"is_active": False}),
                ("GET", "/admin/procurement/batches", None),
                ("POST", "/admin/procurement/batches", {
                    "supplier_name": "Vendor", "live_weight_kg": 100.0, "total_purchase_cost": 10000.0
                }),
                ("GET", "/admin/expenses", None),
                ("POST", "/admin/expenses", {
                    "category": "ice", "amount": 200.0, "description": "Ice bag"
                }),
            ]
            for method, ep, body in endpoints:
                if method == "GET":
                    res = await client.get(ep, headers=headers)
                elif method == "POST":
                    res = await client.post(ep, json=body, headers=headers)
                elif method == "PATCH":
                    res = await client.patch(ep, json=body, headers=headers)
                assert res.status_code == 403, f"Staff was not denied on {method} {ep}, got {res.status_code}"
                assert "insufficient permissions" in res.json().get("detail", "").lower()

    run_async(_test())


# =====================================================================
# 2. Staff Operational Capabilities Tests
# =====================================================================

def test_staff_permitted_operational_endpoints():
    """Verify active staff can successfully publish prices, availability, and view operational reports."""
    async def _test():
        mock_service = make_mock_admin_service(active_role="staff")
        app.dependency_overrides[get_admin_service] = lambda: mock_service

        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "staff", "is_active": True, "full_name": "Active Butcher Staff"
        })
        token = create_test_jwt(user_id="active-staff-uuid")
        headers = {"Authorization": f"Bearer {token}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. Publish Intraday Price
                res_price = await client.post(
                    "/admin/pricing",
                    json={
                        "product_id": "curry-cut-skinless",
                        "pricing_unit": "kg",
                        "new_price": 270.00,
                        "currency": "INR",
                        "reason": "Mid-day market rate change",
                    },
                    headers=headers,
                )
                assert res_price.status_code == 200
                data_price = res_price.json()
                assert data_price["status"] == "published"
                assert "priceId" in data_price

                # 2. View Price History
                res_p_hist = await client.get(
                    "/admin/products/curry-cut-skinless/price-history",
                    headers=headers,
                )
                assert res_p_hist.status_code == 200
                p_hist = res_p_hist.json()
                assert len(p_hist) == 2
                assert p_hist[0]["pricePerUnit"] == 260.00

                # 3. Publish Intraday Availability
                res_avail = await client.post(
                    "/admin/availability",
                    json={
                        "product_id": "curry-cut-skinless",
                        "new_status": "available",
                        "internal_notes": "Stock received",
                        "reason_code": "IN_STOCK",
                    },
                    headers=headers,
                )
                assert res_avail.status_code == 200
                data_avail = res_avail.json()
                assert data_avail["status"] == "published"
                assert "logId" in data_avail

                # 4. View Availability History
                res_a_hist = await client.get(
                    "/admin/products/curry-cut-skinless/availability-history",
                    headers=headers,
                )
                assert res_a_hist.status_code == 200
                a_hist = res_a_hist.json()
                assert len(a_hist) == 1
                assert a_hist[0]["status"] == "available"

                # 5. View Operational Stock Report
                res_rep = await client.get("/admin/reports/operational", headers=headers)
                assert res_rep.status_code == 200
                rep = res_rep.json()
                assert rep["activeProductsCount"] == 12
                assert rep["inStockCount"] == 10

        finally:
            app.dependency_overrides.clear()

    run_async(_test())


# =====================================================================
# 3. Owner Product Management Tests
# =====================================================================

def test_owner_product_management_crud():
    """Verify owner product listing, creation, modification, soft deactivation, and packaging validation."""
    async def _test():
        mock_service = make_mock_admin_service(active_role="owner")
        app.dependency_overrides[get_admin_service] = lambda: mock_service

        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "owner", "is_active": True, "full_name": "Store Owner"
        })
        token = create_test_jwt(user_id="11111111-1111-1111-1111-111111111111")
        headers = {"Authorization": f"Bearer {token}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. GET products list in admin context
                res_list = await client.get("/admin/products", headers=headers)
                assert res_list.status_code == 200
                items = res_list.json()
                assert len(items) == 1
                assert items[0]["id"] == "curry-cut-skinless"

                # 2. POST create valid product (catch-weight kg)
                res_create = await client.post(
                    "/admin/products",
                    json={
                        "id": "fresh-wings",
                        "category_id": "fresh-cuts",
                        "name": "Fresh Chicken Wings",
                        "description": "Juicy chicken wings with skin.",
                        "culinary_use": "Crispy frying or BBQ grilling.",
                        "unit_type": "kg",
                        "default_weight": 0.5,
                        "is_catch_weight": True,
                        "pieces_per_unit": 8,
                        "min_order_weight": 0.5,
                        "max_order_weight": 3.0,
                    },
                    headers=headers,
                )
                assert res_create.status_code == 201
                prod = res_create.json()
                assert prod["id"] == "fresh-wings"
                assert prod["isCatchWeight"] is True

                # 3. POST create valid fixed-pack product (eggs)
                res_create_egg = await client.post(
                    "/admin/products",
                    json={
                        "id": "farm-eggs-tray",
                        "category_id": "fresh-cuts",
                        "name": "Farm Eggs 30-Pack Tray",
                        "description": "Farm-fresh nutritious eggs.",
                        "culinary_use": "Boiled, omelettes, baking.",
                        "unit_type": "tray",
                        "default_weight": None,
                        "is_catch_weight": False,
                        "pieces_per_unit": 30,
                    },
                    headers=headers,
                )
                assert res_create_egg.status_code == 201
                egg = res_create_egg.json()
                assert egg["unitType"] == "tray"
                assert egg["defaultWeight"] is None

                # 4. PATCH update product metadata
                res_patch = await client.patch(
                    "/admin/products/curry-cut-skinless",
                    json={
                        "name": "Curry Cut (Premium Skinless)",
                        "description": "Updated description with extra tenderness.",
                    },
                    headers=headers,
                )
                assert res_patch.status_code == 200
                patched = res_patch.json()
                assert patched["name"] == "Curry Cut (Premium Skinless)"

                # 5. PATCH toggle product status (soft-delete deactivation)
                res_deact = await client.patch(
                    "/admin/products/curry-cut-skinless/status",
                    json={"is_active": False},
                    headers=headers,
                )
                assert res_deact.status_code == 200
                deact = res_deact.json()
                assert deact["isActive"] is False

                # 6. Packaging constraint validations (HTTP 422)
                # Catch-weight must have unit_type 'kg'
                bad1 = await client.post(
                    "/admin/products",
                    json={
                        "id": "bad-cut-1", "category_id": "fresh-cuts", "name": "Bad 1",
                        "description": "D", "culinary_use": "C", "unit_type": "pack",
                        "default_weight": 0.5, "is_catch_weight": True,
                    },
                    headers=headers,
                )
                assert bad1.status_code == 422

                # kg must have default_weight > 0
                bad2 = await client.post(
                    "/admin/products",
                    json={
                        "id": "bad-cut-2", "category_id": "fresh-cuts", "name": "Bad 2",
                        "description": "D", "culinary_use": "C", "unit_type": "kg",
                        "default_weight": None, "is_catch_weight": True,
                    },
                    headers=headers,
                )
                assert bad2.status_code == 422

                # Non-kg must have default_weight = None
                bad3 = await client.post(
                    "/admin/products",
                    json={
                        "id": "bad-cut-3", "category_id": "fresh-cuts", "name": "Bad 3",
                        "description": "D", "culinary_use": "C", "unit_type": "pack",
                        "default_weight": 1.0, "is_catch_weight": False,
                    },
                    headers=headers,
                )
                assert bad3.status_code == 422

                # max_order_weight < min_order_weight
                bad4 = await client.post(
                    "/admin/products",
                    json={
                        "id": "bad-cut-4", "category_id": "fresh-cuts", "name": "Bad 4",
                        "description": "D", "culinary_use": "C", "unit_type": "kg",
                        "default_weight": 1.0, "is_catch_weight": True,
                        "min_order_weight": 2.0, "max_order_weight": 1.0,
                    },
                    headers=headers,
                )
                assert bad4.status_code == 422

                # 7. Duplicate product ID handling (HTTP 409)
                res_dup = await client.post(
                    "/admin/products",
                    json={
                        "id": "duplicate-product", "category_id": "fresh-cuts", "name": "Dup",
                        "description": "D", "culinary_use": "C", "unit_type": "kg",
                        "default_weight": 1.0, "is_catch_weight": True,
                    },
                    headers=headers,
                )
                assert res_dup.status_code == 409
                assert "already exists" in res_dup.json().get("detail", "").lower()

                # 8. Foreign key validation (HTTP 400)
                res_fk = await client.post(
                    "/admin/products",
                    json={
                        "id": "orphan-product", "category_id": "non-existent-cat", "name": "Orphan",
                        "description": "D", "culinary_use": "C", "unit_type": "kg",
                        "default_weight": 1.0, "is_catch_weight": True,
                    },
                    headers=headers,
                )
                assert res_fk.status_code == 400
                assert "category" in res_fk.json().get("detail", "").lower()

                # 9. Not found on update (HTTP 404)
                res_404 = await client.patch(
                    "/admin/products/not-found-product",
                    json={"name": "Ghost"},
                    headers=headers,
                )
                assert res_404.status_code == 404

        finally:
            app.dependency_overrides.clear()

    run_async(_test())


# =====================================================================
# 4. Owner Category Management Tests
# =====================================================================

def test_owner_category_management_crud():
    """Verify owner category listing, creation, modification, soft deactivation, and unique ID validation."""
    async def _test():
        mock_service = make_mock_admin_service(active_role="owner")
        app.dependency_overrides[get_admin_service] = lambda: mock_service

        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "owner", "is_active": True, "full_name": "Store Owner"
        })
        token = create_test_jwt(user_id="11111111-1111-1111-1111-111111111111")
        headers = {"Authorization": f"Bearer {token}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. GET categories list
                res_list = await client.get("/admin/categories", headers=headers)
                assert res_list.status_code == 200
                cats = res_list.json()
                assert len(cats) == 1
                assert cats[0]["id"] == "fresh-cuts"

                # 2. POST create category
                res_create = await client.post(
                    "/admin/categories",
                    json={
                        "id": "ready-to-cook",
                        "name": "Ready to Cook",
                        "tagline": "Pre-marinated cuts seasoned with authentic spices",
                        "icon_name": "Sparkles",
                        "display_order": 8,
                    },
                    headers=headers,
                )
                assert res_create.status_code == 201
                cat = res_create.json()
                assert cat["id"] == "ready-to-cook"
                assert cat["iconName"] == "Sparkles"

                # 3. PATCH update category
                res_patch = await client.patch(
                    "/admin/categories/fresh-cuts",
                    json={"name": "Fresh Farm Cuts", "display_order": 2},
                    headers=headers,
                )
                assert res_patch.status_code == 200
                patched = res_patch.json()
                assert patched["name"] == "Fresh Farm Cuts"

                # 4. PATCH toggle category status (soft delete)
                res_status = await client.patch(
                    "/admin/categories/fresh-cuts/status",
                    json={"is_active": False},
                    headers=headers,
                )
                assert res_status.status_code == 200
                assert res_status.json()["isActive"] is False

                # 5. Duplicate category ID (HTTP 409)
                res_dup = await client.post(
                    "/admin/categories",
                    json={
                        "id": "duplicate-cat", "name": "Dup", "tagline": "Tag",
                    },
                    headers=headers,
                )
                assert res_dup.status_code == 409
                assert "already exists" in res_dup.json().get("detail", "").lower()

                # 6. Not found on update (HTTP 404)
                res_404 = await client.patch(
                    "/admin/categories/not-found-cat",
                    json={"name": "Ghost"},
                    headers=headers,
                )
                assert res_404.status_code == 404

        finally:
            app.dependency_overrides.clear()

    run_async(_test())


# =====================================================================
# 5. Owner Staff Management Tests
# =====================================================================

def test_owner_staff_management():
    """Verify owner staff account listing, creation, and sole-owner safety."""
    async def _test():
        mock_service = make_mock_admin_service(active_role="owner")
        app.dependency_overrides[get_admin_service] = lambda: mock_service

        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "owner", "is_active": True, "full_name": "Store Owner"
        })
        token = create_test_jwt(user_id="11111111-1111-1111-1111-111111111111")
        headers = {"Authorization": f"Bearer {token}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. GET staff list
                res_list = await client.get("/admin/staff", headers=headers)
                assert res_list.status_code == 200
                staff_list = res_list.json()
                assert len(staff_list) == 1
                assert staff_list[0]["role"] == "owner"

                # 2. POST create/manage staff
                target_uuid = str(uuid.uuid4())
                res_manage = await client.post(
                    "/admin/staff",
                    json={
                        "target_user_id": target_uuid,
                        "role": "staff",
                        "is_active": True,
                        "full_name": "Asif Qureshi (Master Butcher)",
                    },
                    headers=headers,
                )
                assert res_manage.status_code == 200
                assert res_manage.json()["status"] == "success"

                # 3. Last active owner demotion rejection (HTTP 400)
                res_sole = await client.post(
                    "/admin/staff",
                    json={
                        "target_user_id": "99999999-9999-9999-9999-999999999999",
                        "role": "staff",
                        "is_active": True,
                        "full_name": "Sole Owner",
                    },
                    headers=headers,
                )
                assert res_sole.status_code == 400
                assert "sole active store owner" in res_sole.json().get("detail", "").lower()

        finally:
            app.dependency_overrides.clear()

    run_async(_test())


# =====================================================================
# 6. Owner Procurement & Operating Expenses Tests
# =====================================================================

def test_owner_procurement_and_operating_expenses():
    """Verify owner procurement batch recording and OPEX expense logging."""
    async def _test():
        mock_service = make_mock_admin_service(active_role="owner")
        app.dependency_overrides[get_admin_service] = lambda: mock_service

        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "owner", "is_active": True, "full_name": "Store Owner"
        })
        token = create_test_jwt(user_id="11111111-1111-1111-1111-111111111111")
        headers = {"Authorization": f"Bearer {token}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. GET procurement batches
                res_batch_list = await client.get("/admin/procurement/batches", headers=headers)
                assert res_batch_list.status_code == 200
                batches = res_batch_list.json()
                assert len(batches) == 1
                assert batches[0]["supplierName"] == "Baramati Agro Farm"

                # 2. POST record procurement batch
                res_batch_create = await client.post(
                    "/admin/procurement/batches",
                    json={
                        "batch_date": "2026-11-24",
                        "supplier_name": "Venkateshwara Hatcheries",
                        "supplier_invoice_ref": "VH-9022",
                        "bird_count": 600,
                        "live_weight_kg": 1200.0,
                        "total_purchase_cost": 132000.0,
                        "actual_dressed_weight_kg": 840.0,
                        "recorded_waste_kg": 360.0,
                        "notes": "Excellent lot yield",
                    },
                    headers=headers,
                )
                assert res_batch_create.status_code == 201
                batch = res_batch_create.json()
                assert batch["supplierName"] == "Venkateshwara Hatcheries"
                assert batch["effectiveCostPerKg"] == 110.0

                # 3. GET operating expenses
                res_exp_list = await client.get("/admin/expenses", headers=headers)
                assert res_exp_list.status_code == 200
                expenses = res_exp_list.json()
                assert len(expenses) == 1
                assert expenses[0]["category"] == "ice"

                # 4. POST record operating expense
                res_exp_create = await client.post(
                    "/admin/expenses",
                    json={
                        "expense_date": "2026-11-24",
                        "category": "electricity",
                        "amount": 2800.0,
                        "description": "Commercial chiller refrigeration electricity bill",
                        "receipt_reference": "MSEB-998811",
                    },
                    headers=headers,
                )
                assert res_exp_create.status_code == 201
                exp = res_exp_create.json()
                assert exp["category"] == "electricity"
                assert exp["amount"] == 2800.0

                # 5. Invalid expense category (HTTP 422)
                res_bad_cat = await client.post(
                    "/admin/expenses",
                    json={
                        "category": "cryptocurrency_trading",
                        "amount": 500.0,
                        "description": "Invalid",
                    },
                    headers=headers,
                )
                assert res_bad_cat.status_code == 422

                # 6. Negative expense amount (HTTP 422)
                res_neg_amt = await client.post(
                    "/admin/expenses",
                    json={
                        "category": "packaging",
                        "amount": -50.0,
                        "description": "Negative",
                    },
                    headers=headers,
                )
                assert res_neg_amt.status_code == 422

        finally:
            app.dependency_overrides.clear()

    run_async(_test())


# =====================================================================
# 7. Verification: Unauthorized Bootstrap HTTP Endpoint Removed
# =====================================================================

def test_unauthorized_bootstrap_endpoint_returns_404():
    """Verify unauthorized HTTP bootstrap endpoints return 404 Not Found."""
    async def _test():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            res1 = await client.post(
                "/admin/bootstrap-owner",
                json={"user_email": "owner@example.com", "bootstrap_key": "any-key"},
            )
            assert res1.status_code == 404, f"/admin/bootstrap-owner did not return 404, got {res1.status_code}"

            res2 = await client.post(
                "/api/v1/admin/bootstrap-owner",
                json={"user_email": "owner@example.com", "bootstrap_key": "any-key"},
            )
            assert res2.status_code == 404, f"/api/v1/admin/bootstrap-owner did not return 404, got {res2.status_code}"

    run_async(_test())


# =====================================================================
# 8. Input Validation & Null Pricing Tests
# =====================================================================

def test_input_validation_and_null_price_support():
    """Verify invalid inputs return HTTP 422 while NULL prices remain valid where appropriate."""
    async def _test():
        mock_service = make_mock_admin_service()
        app.dependency_overrides[get_admin_service] = lambda: mock_service

        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "staff", "is_active": True, "full_name": "Staff"
        })
        token = create_test_jwt(user_id="staff-uuid")
        headers = {"Authorization": f"Bearer {token}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # A: NULL price is VALID (unconfirmed rate)
                res_null = await client.post(
                    "/admin/pricing",
                    json={
                        "product_id": "curry-cut-skinless",
                        "pricing_unit": "kg",
                        "new_price": None,
                        "currency": "INR",
                        "reason": "Initial unconfirmed pricing state",
                    },
                    headers=headers,
                )
                assert res_null.status_code == 200

                # B: Negative price is REJECTED (HTTP 422)
                res_neg = await client.post(
                    "/admin/pricing",
                    json={
                        "product_id": "curry-cut-skinless",
                        "pricing_unit": "kg",
                        "new_price": -20.00,
                    },
                    headers=headers,
                )
                assert res_neg.status_code == 422

                # C: Invalid unit type is REJECTED (HTTP 422)
                res_unit = await client.post(
                    "/admin/pricing",
                    json={
                        "product_id": "curry-cut-skinless",
                        "pricing_unit": "gallon",
                        "new_price": 250.00,
                    },
                    headers=headers,
                )
                assert res_unit.status_code == 422

                # D: Invalid availability status is REJECTED (HTTP 422)
                res_stat = await client.post(
                    "/admin/availability",
                    json={
                        "product_id": "curry-cut-skinless",
                        "new_status": "super_available",
                    },
                    headers=headers,
                )
                assert res_stat.status_code == 422

        finally:
            app.dependency_overrides.clear()

    run_async(_test())


# =====================================================================
# 9. Dual-Route Mounting Verification
# =====================================================================

def test_dual_route_mounting():
    """Verify endpoints are accessible under both /admin/... and /api/v1/admin/..."""
    async def _test():
        mock_service = make_mock_admin_service(active_role="owner")
        app.dependency_overrides[get_admin_service] = lambda: mock_service

        set_admin_profile_resolver(lambda uid, token: {
            "id": uid, "role": "owner", "is_active": True, "full_name": "Store Owner"
        })
        token = create_test_jwt(user_id="11111111-1111-1111-1111-111111111111")
        headers = {"Authorization": f"Bearer {token}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                res1 = await client.get("/admin/reports/operational", headers=headers)
                assert res1.status_code == 200

                res2 = await client.get("/api/v1/admin/reports/operational", headers=headers)
                assert res2.status_code == 200

                res3 = await client.get("/admin/products", headers=headers)
                assert res3.status_code == 200

                res4 = await client.get("/api/v1/admin/products", headers=headers)
                assert res4.status_code == 200

        finally:
            app.dependency_overrides.clear()

    run_async(_test())
