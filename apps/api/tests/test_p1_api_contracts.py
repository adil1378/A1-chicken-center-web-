"""
P1 API Contract Regression Tests.
Proves full 3-layer contract agreement across:
  1. Frontend TypeScript camelCase request payloads (apps/web/src/types/admin.ts & adminApi.ts)
  2. FastAPI / Pydantic v2 BaseSchema alias validation (apps/api/app/models/schemas/admin.py)
  3. AdminService outbound PostgREST column/RPC parameter payloads (apps/api/app/services/admin.py)
  4. Actual SQL stored procedure signatures in supabase/migrations/20261120000002_views_and_functions.sql
"""
import asyncio
import json
from pathlib import Path
import re
import time
from typing import Any, Dict, List, Tuple
import uuid

import httpx
import jwt

from app.core.config import settings
from app.core.security import set_admin_profile_resolver
from app.main import app
from app.services.admin import AdminService, get_admin_service

TEST_SECRET = "super-secret-supabase-jwt-key-minimum-32-bytes-long!"
MIGRATIONS_DIR = Path(__file__).resolve().parent.parent.parent.parent / "supabase" / "migrations"


def run_async(coro):
    return asyncio.run(coro)


def create_owner_jwt(user_id: str = "11111111-1111-1111-1111-111111111111") -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "aud": settings.JWT_AUDIENCE,
        "iss": settings.jwt_issuer,
        "iat": now,
        "exp": now + 3600,
        "role": "authenticated",
    }
    return jwt.encode(payload, TEST_SECRET, algorithm="HS256")


def extract_sql_function_params(sql_text: str, fn_name: str) -> List[str]:
    """Extracts ordered top-level parameter names from a CREATE OR REPLACE FUNCTION declaration."""
    pattern = rf"CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.{re.escape(fn_name)}\s*\((.*?)\)\s*RETURNS"
    match = re.search(pattern, sql_text, re.DOTALL | re.IGNORECASE)
    assert match is not None, f"SQL function public.{fn_name} not found in migration"
    params_block = match.group(1).strip()
    if not params_block:
        return []

    # Split on top-level commas only (ignore commas inside e.g. NUMERIC(8, 2))
    raw_params: List[str] = []
    depth = 0
    current: List[str] = []
    for ch in params_block:
        if ch == "(":
            depth += 1
            current.append(ch)
        elif ch == ")":
            depth -= 1
            current.append(ch)
        elif ch == "," and depth == 0:
            raw_params.append("".join(current).strip())
            current = []
        else:
            current.append(ch)
    if current:
        raw_params.append("".join(current).strip())

    return [p.split()[0] for p in raw_params if p]


def make_capturing_admin_service() -> Tuple[AdminService, List[Dict[str, Any]]]:
    """Returns an AdminService paired with an outbound PostgREST call recorder."""
    recorded_calls: List[Dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        body = request.read().decode("utf-8")
        payload = json.loads(body) if body else {}
        recorded_calls.append({
            "method": request.method,
            "path": path,
            "payload": payload,
        })

        if "/rpc/publish_intraday_price" in path:
            return httpx.Response(200, json=str(uuid.uuid4()))

        if "/rpc/publish_intraday_availability" in path:
            return httpx.Response(200, json=str(uuid.uuid4()))

        if "/rpc/admin_manage_staff_profile" in path:
            return httpx.Response(200, json={
                "status": "success",
                "target_id": str(payload.get("p_target_id")),
            })

        if "/rpc/get_price_history" in path or "/rpc/get_availability_history" in path:
            return httpx.Response(200, json=[])

        if "/rest/v1/products" in path:
            item = {
                "id": payload.get("id", "curry-cut-skinless"),
                "category_id": payload.get("category_id", "curry-cut"),
                "name": payload.get("name", "Updated Cut"),
                "description": payload.get("description", "Fresh cut"),
                "culinary_use": payload.get("culinary_use", "Curry"),
                "image_src": payload.get("image_src"),
                "unit_type": payload.get("unit_type", "kg"),
                "default_weight": payload.get("default_weight", 1.0),
                "is_catch_weight": payload.get("is_catch_weight", True),
                "pieces_per_unit": payload.get("pieces_per_unit"),
                "min_order_weight": payload.get("min_order_weight"),
                "max_order_weight": payload.get("max_order_weight"),
                "customizations": payload.get("customizations", {}),
                "display_order": payload.get("display_order", 0),
                "is_active": payload.get("is_active", True),
                "created_at": "2026-12-03T10:00:00Z",
                "updated_at": "2026-12-03T10:00:00Z",
            }
            return httpx.Response(201 if request.method == "POST" else 200, json=[item])

        if "/rest/v1/categories" in path:
            item = {
                "id": payload.get("id", "curry-cut"),
                "name": payload.get("name", "Curry Cut"),
                "tagline": payload.get("tagline", "Fresh daily cuts"),
                "icon_name": payload.get("icon_name", "Grid"),
                "display_order": payload.get("display_order", 1),
                "is_active": payload.get("is_active", True),
                "created_at": "2026-12-03T10:00:00Z",
                "updated_at": "2026-12-03T10:00:00Z",
            }
            return httpx.Response(201 if request.method == "POST" else 200, json=[item])

        if "/rest/v1/purchase_batches" in path:
            item = dict(payload)
            item["id"] = str(uuid.uuid4())
            item["effective_cost_per_kg"] = round(
                payload["total_purchase_cost"] / payload["live_weight_kg"], 2
            )
            item["created_at"] = "2026-12-03T10:00:00Z"
            return httpx.Response(201, json=[item])

        if "/rest/v1/operating_expenses" in path:
            item = dict(payload)
            item["id"] = str(uuid.uuid4())
            item["created_at"] = "2026-12-03T10:00:00Z"
            return httpx.Response(201, json=[item])

        return httpx.Response(404, json={"message": f"Unexpected endpoint: {path}"})

    transport = httpx.MockTransport(handler)
    return AdminService(custom_client=httpx.AsyncClient(transport=transport, base_url="https://mock-supabase.co")), recorded_calls


def test_camelcase_frontend_payloads_accepted_across_all_admin_endpoints():
    """
    Prove that exact camelCase payloads emitted by Next.js adminApi.ts are accepted by FastAPI,
    mapped to exact snake_case PostgREST columns / SQL RPC params, and return camelCase responses.
    """
    original_secret = settings.SUPABASE_JWT_SECRET
    settings.SUPABASE_JWT_SECRET = TEST_SECRET

    async def _test():
        service, calls = make_capturing_admin_service()
        app.dependency_overrides[get_admin_service] = lambda: service
        set_admin_profile_resolver(
            lambda uid, token: {"id": uid, "role": "owner", "is_active": True, "full_name": "Store Owner"}
        )
        headers = {"Authorization": f"Bearer {create_owner_jwt()}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. Product Create (camelCase)
                res_prod_create = await client.post(
                    "/admin/products",
                    json={
                        "id": "fresh-wings",
                        "categoryId": "curry-cut",
                        "name": "Fresh Chicken Wings",
                        "description": "Wing cuts",
                        "culinaryUse": "Grilling & Frying",
                        "imageSrc": "/assets/images/wings.jpg",
                        "unitType": "kg",
                        "defaultWeight": 0.5,
                        "isCatchWeight": True,
                        "piecesPerUnit": 8,
                        "minOrderWeight": 0.5,
                        "maxOrderWeight": 5.0,
                        "customizations": {"supportsPieceSize": False},
                        "displayOrder": 4,
                        "isActive": True,
                    },
                    headers=headers,
                )
                assert res_prod_create.status_code == 201, res_prod_create.text
                assert res_prod_create.json()["categoryId"] == "curry-cut"
                assert calls[-1]["payload"]["category_id"] == "curry-cut"
                assert calls[-1]["payload"]["culinary_use"] == "Grilling & Frying"
                assert calls[-1]["payload"]["unit_type"] == "kg"
                assert calls[-1]["payload"]["default_weight"] == 0.5
                assert calls[-1]["payload"]["is_catch_weight"] is True
                assert "categoryId" not in calls[-1]["payload"]

                # 2. Product Update (camelCase)
                res_prod_patch = await client.patch(
                    "/admin/products/fresh-wings",
                    json={
                        "name": "Fresh Wings Updated",
                        "culinaryUse": "BBQ & Tandoor",
                        "displayOrder": 9,
                        "piecesPerUnit": 10,
                    },
                    headers=headers,
                )
                assert res_prod_patch.status_code == 200, res_prod_patch.text
                assert res_prod_patch.json()["culinaryUse"] == "BBQ & Tandoor"
                assert calls[-1]["payload"] == {
                    "name": "Fresh Wings Updated",
                    "culinary_use": "BBQ & Tandoor",
                    "display_order": 9,
                    "pieces_per_unit": 10,
                }

                # 3. Product Status Toggle (both camelCase and snake_case)
                res_prod_status = await client.patch(
                    "/admin/products/fresh-wings/status",
                    json={"isActive": False},
                    headers=headers,
                )
                assert res_prod_status.status_code == 200, res_prod_status.text
                assert calls[-1]["payload"] == {"is_active": False}

                # 4. Category Create / Update / Status (camelCase)
                res_cat_create = await client.post(
                    "/admin/categories",
                    json={
                        "id": "ready-to-cook",
                        "name": "Ready to Cook",
                        "tagline": "Marinated cuts",
                        "iconName": "Flame",
                        "displayOrder": 8,
                        "isActive": True,
                    },
                    headers=headers,
                )
                assert res_cat_create.status_code == 201, res_cat_create.text
                assert calls[-1]["payload"]["icon_name"] == "Flame"
                assert calls[-1]["payload"]["display_order"] == 8

                res_cat_patch = await client.patch(
                    "/admin/categories/ready-to-cook",
                    json={"iconName": "Sparkles", "displayOrder": 3},
                    headers=headers,
                )
                assert res_cat_patch.status_code == 200, res_cat_patch.text
                assert calls[-1]["payload"] == {"icon_name": "Sparkles", "display_order": 3}

                res_cat_status = await client.patch(
                    "/admin/categories/ready-to-cook/status",
                    json={"isActive": False},
                    headers=headers,
                )
                assert res_cat_status.status_code == 200, res_cat_status.text
                assert calls[-1]["payload"] == {"is_active": False}

                # 5. Price Publish (camelCase -> SQL RPC p_new_price)
                res_price = await client.post(
                    "/admin/pricing",
                    json={
                        "productId": "curry-cut-skinless",
                        "pricingUnit": "kg",
                        "newPrice": 265.0,
                        "currency": "INR",
                        "reason": "Daily wholesale adjustment",
                    },
                    headers=headers,
                )
                assert res_price.status_code == 200, res_price.text
                assert "priceId" in res_price.json()
                assert calls[-1]["payload"] == {
                    "p_product_id": "curry-cut-skinless",
                    "p_pricing_unit": "kg",
                    "p_new_price": 265.0,
                    "p_currency": "INR",
                    "p_reason": "Daily wholesale adjustment",
                }
                assert "p_price_per_unit" not in calls[-1]["payload"]

                # 6. Availability Publish (camelCase -> SQL RPC p_new_status)
                res_avail = await client.post(
                    "/admin/availability",
                    json={
                        "productId": "curry-cut-skinless",
                        "newStatus": "unavailable",
                        "internalNotes": "Afternoon batch sold out",
                        "reasonCode": "OUT_OF_STOCK",
                    },
                    headers=headers,
                )
                assert res_avail.status_code == 200, res_avail.text
                assert "logId" in res_avail.json()
                assert calls[-1]["payload"] == {
                    "p_product_id": "curry-cut-skinless",
                    "p_new_status": "unavailable",
                    "p_internal_notes": "Afternoon batch sold out",
                    "p_reason_code": "OUT_OF_STOCK",
                }
                assert "p_status" not in calls[-1]["payload"]

                # 7. Procurement Batch Create (camelCase)
                res_proc = await client.post(
                    "/admin/procurement/batches",
                    json={
                        "batchDate": "2026-12-03",
                        "supplierName": "Venkateshwara Hatcheries",
                        "supplierInvoiceRef": "VH-1001",
                        "birdCount": 250,
                        "liveWeightKg": 500.0,
                        "totalPurchaseCost": 75000.0,
                        "actualDressedWeightKg": 350.0,
                        "recordedWasteKg": 150.0,
                        "notes": "Morning intake",
                    },
                    headers=headers,
                )
                assert res_proc.status_code == 201, res_proc.text
                assert res_proc.json()["supplierName"] == "Venkateshwara Hatcheries"
                assert res_proc.json()["effectiveCostPerKg"] == 150.0
                assert calls[-1]["payload"]["supplier_name"] == "Venkateshwara Hatcheries"
                assert calls[-1]["payload"]["live_weight_kg"] == 500.0
                assert calls[-1]["payload"]["total_purchase_cost"] == 75000.0
                assert calls[-1]["payload"]["batch_date"] == "2026-12-03"
                assert "supplierName" not in calls[-1]["payload"]

                # 8. Operating Expense Create (camelCase)
                res_exp = await client.post(
                    "/admin/expenses",
                    json={
                        "expenseDate": "2026-12-03",
                        "category": "ice",
                        "amount": 600.0,
                        "description": "Display chilling ice",
                        "receiptReference": "REC-331",
                    },
                    headers=headers,
                )
                assert res_exp.status_code == 201, res_exp.text
                assert res_exp.json()["receiptReference"] == "REC-331"
                assert calls[-1]["payload"]["expense_date"] == "2026-12-03"
                assert calls[-1]["payload"]["receipt_reference"] == "REC-331"
                assert "receiptReference" not in calls[-1]["payload"]

                # 9. Staff Management (camelCase -> SQL RPC p_target_id, p_new_role, p_is_active, p_full_name)
                staff_uuid = "22222222-2222-2222-2222-222222222222"
                res_staff = await client.post(
                    "/admin/staff",
                    json={
                        "targetUserId": staff_uuid,
                        "role": "staff",
                        "isActive": True,
                        "fullName": "Asif Bhai",
                    },
                    headers=headers,
                )
                assert res_staff.status_code == 200, res_staff.text
                assert res_staff.json()["targetId"] == staff_uuid
                assert calls[-1]["payload"] == {
                    "p_target_id": staff_uuid,
                    "p_new_role": "staff",
                    "p_is_active": True,
                    "p_full_name": "Asif Bhai",
                }
        finally:
            app.dependency_overrides.clear()
            set_admin_profile_resolver(None)
            settings.SUPABASE_JWT_SECRET = original_secret

    run_async(_test())


def test_admin_service_rpc_keys_match_sql_migration_signatures():
    """
    Directly parses SQL stored procedure parameters from migration 000002 and proves
    AdminService RPC payloads match SQL parameter names 1:1.
    """
    sql_text = (MIGRATIONS_DIR / "20261120000002_views_and_functions.sql").read_text(encoding="utf-8")

    expected_rpc_map = {
        "publish_intraday_price": extract_sql_function_params(sql_text, "publish_intraday_price"),
        "publish_intraday_availability": extract_sql_function_params(sql_text, "publish_intraday_availability"),
        "admin_manage_staff_profile": extract_sql_function_params(sql_text, "admin_manage_staff_profile"),
        "get_price_history": extract_sql_function_params(sql_text, "get_price_history"),
        "get_availability_history": extract_sql_function_params(sql_text, "get_availability_history"),
    }

    assert expected_rpc_map["publish_intraday_price"] == [
        "p_product_id", "p_pricing_unit", "p_new_price", "p_currency", "p_reason"
    ]
    assert expected_rpc_map["publish_intraday_availability"] == [
        "p_product_id", "p_new_status", "p_internal_notes", "p_reason_code"
    ]
    assert expected_rpc_map["admin_manage_staff_profile"] == [
        "p_target_id", "p_new_role", "p_is_active", "p_full_name"
    ]

    async def _verify_service_calls():
        service, calls = make_capturing_admin_service()
        from app.core.security import AdminUser
        from app.models.schemas.admin import (
            AvailabilityPublishRequest,
            PricePublishRequest,
            StaffManageRequest,
        )

        admin_user = AdminUser(
            user_id=uuid.UUID("11111111-1111-1111-1111-111111111111"),
            role="owner",
            full_name="Owner",
            is_active=True,
            token="test-token",
        )

        await service.publish_price(
            admin_user,
            PricePublishRequest.model_validate({
                "productId": "curry-cut-skinless",
                "pricingUnit": "kg",
                "newPrice": 240.0,
            }),
        )
        await service.publish_availability(
            admin_user,
            AvailabilityPublishRequest.model_validate({
                "productId": "curry-cut-skinless",
                "newStatus": "available",
            }),
        )
        await service.manage_staff_profile(
            admin_user,
            StaffManageRequest.model_validate({
                "targetUserId": "22222222-2222-2222-2222-222222222222",
                "role": "staff",
                "isActive": True,
                "fullName": "Butcher",
            }),
        )
        await service.get_price_history(admin_user, "curry-cut-skinless", 25)
        await service.get_availability_history(admin_user, "curry-cut-skinless", 25)

        for call in calls:
            rpc_name = call["path"].rsplit("/", 1)[-1]
            assert list(call["payload"].keys()) == expected_rpc_map[rpc_name], (
                f"RPC {rpc_name} param mismatch: {list(call['payload'].keys())} != {expected_rpc_map[rpc_name]}"
            )

    run_async(_verify_service_calls())
