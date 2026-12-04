"""
P1 Financial Analytics Contract & Integrity Regression Tests.
Verifies strict 1:1 agreement across:
  1. SQL RPC JSON output (public.get_owner_financial_analytics in migration 000002)
  2. Pydantic FinancialAnalyticsReport & FinancialReportingWindow schemas
  3. AdminService.get_financial_analytics & GET /admin/analytics/financials
  4. Accounting separation & fail-closed validation on missing/malformed fields
"""
import asyncio
import json
from pathlib import Path
import time
import uuid

import httpx
import jwt
import pytest
from pydantic import ValidationError

from app.core.config import settings
from app.core.security import AdminUser, set_admin_profile_resolver
from app.main import app
from app.models.schemas.admin import FinancialAnalyticsReport, FinancialReportingWindow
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


def realistic_sql_rpc_payload(**overrides):
    base = {
        "business_timezone": "Asia/Kolkata",
        "reporting_window": {
            "start_date": "2026-11-01",
            "end_date": "2026-11-25",
        },
        "procurement_expenditure_inr": 180000.00,
        "operating_expenses_inr": 25000.00,
        "gross_sales_revenue_inr": None,
        "cost_of_goods_sold_inr": None,
        "gross_profit_inr": None,
        "net_profit_inr": None,
        "profit_status": "insufficient_data",
        "audit_note": (
            "Gross/Net profit calculations require Phase 5 verified sales orders "
            "and batch slaughter deduction records."
        ),
    }
    base.update(overrides)
    return base


def test_pydantic_validates_realistic_sql_rpc_output_and_preserves_nulls():
    """Verify FinancialAnalyticsReport parses exact SQL JSON output, computes inclusive days, and keeps NULLs."""
    raw = realistic_sql_rpc_payload()
    report = FinancialAnalyticsReport.model_validate(raw)

    assert report.business_timezone == "Asia/Kolkata"
    assert report.reporting_window.start_date.isoformat() == "2026-11-01"
    assert report.reporting_window.end_date.isoformat() == "2026-11-25"
    assert report.reporting_window.days == 25
    assert report.procurement_expenditure_inr == 180000.00
    assert report.operating_expenses_inr == 25000.00
    assert report.gross_sales_revenue_inr is None
    assert report.cost_of_goods_sold_inr is None
    assert report.gross_profit_inr is None
    assert report.net_profit_inr is None
    assert report.profit_status == "insufficient_data"

    serialized = report.model_dump(by_alias=True, mode="json")
    assert set(serialized.keys()) == {
        "businessTimezone",
        "reportingWindow",
        "procurementExpenditureInr",
        "operatingExpensesInr",
        "grossSalesRevenueInr",
        "costOfGoodsSoldInr",
        "grossProfitInr",
        "netProfitInr",
        "profitStatus",
        "auditNote",
    }
    assert serialized["reportingWindow"] == {
        "startDate": "2026-11-01",
        "endDate": "2026-11-25",
        "days": 25,
    }
    # Never fabricate combined procurement + OPEX field
    assert "estimatedTotalExpenditure" not in serialized


def test_pydantic_rejects_invalid_missing_and_malformed_financial_payloads():
    """Verify malformed, negative, NaN/Inf, boolean, inverted-date, or incomplete payloads fail validation."""
    # 1. Missing required SQL keys (including required-but-nullable P&L / revenue / COGS fields)
    for missing_key in [
        "business_timezone",
        "reporting_window",
        "procurement_expenditure_inr",
        "operating_expenses_inr",
        "gross_sales_revenue_inr",
        "cost_of_goods_sold_inr",
        "gross_profit_inr",
        "net_profit_inr",
        "profit_status",
        "audit_note",
    ]:
        bad = realistic_sql_rpc_payload()
        del bad[missing_key]
        with pytest.raises(ValidationError):
            FinancialAnalyticsReport.model_validate(bad)

    # 2. Negative procurement, OPEX, revenue, or COGS
    for neg_key in [
        "procurement_expenditure_inr",
        "operating_expenses_inr",
        "gross_sales_revenue_inr",
        "cost_of_goods_sold_inr",
    ]:
        with pytest.raises(ValidationError):
            FinancialAnalyticsReport.model_validate(realistic_sql_rpc_payload(**{neg_key: -1.0}))

    # 3. Non-finite floats (NaN / Inf) and boolean coercion attempts
    for weird_val in [float("nan"), float("inf"), True, False, "not-a-number"]:
        with pytest.raises(ValidationError):
            FinancialAnalyticsReport.model_validate(
                realistic_sql_rpc_payload(procurement_expenditure_inr=weird_val)
            )

    # 4. Inverted reporting window (end_date < start_date)
    with pytest.raises(ValidationError):
        FinancialReportingWindow(start_date="2026-11-25", end_date="2026-11-01")

    # 5. Invalid profit_status or empty audit_note
    with pytest.raises(ValidationError):
        FinancialAnalyticsReport.model_validate(
            realistic_sql_rpc_payload(profit_status="fabricated_profit")
        )
    with pytest.raises(ValidationError):
        FinancialAnalyticsReport.model_validate(realistic_sql_rpc_payload(audit_note=""))


def test_sql_migration_return_keys_match_pydantic_schema():
    """Verify every key returned by SQL get_owner_financial_analytics matches FinancialAnalyticsReport."""
    sql_text = (MIGRATIONS_DIR / "20261120000002_views_and_functions.sql").read_text(encoding="utf-8")
    fn_block = sql_text.split("CREATE OR REPLACE FUNCTION public.get_owner_financial_analytics")[1].split("$$;")[0]

    expected_sql_keys = {
        "business_timezone",
        "reporting_window",
        "procurement_expenditure_inr",
        "operating_expenses_inr",
        "gross_sales_revenue_inr",
        "cost_of_goods_sold_inr",
        "gross_profit_inr",
        "net_profit_inr",
        "profit_status",
        "audit_note",
    }
    for key in expected_sql_keys:
        assert f"'{key}'" in fn_block, f"Expected SQL return key '{key}' missing in get_owner_financial_analytics"

    assert expected_sql_keys == set(FinancialAnalyticsReport.model_fields.keys())


def test_financial_analytics_endpoint_end_to_end_and_malformed_db_502():
    """Verify GET /admin/analytics/financials returns camelCase SQL-aligned response and fails closed on malformed DB JSON."""
    original_secret = settings.SUPABASE_JWT_SECRET
    settings.SUPABASE_JWT_SECRET = TEST_SECRET

    async def _run():
        # A. Valid Owner request against realistic SQL RPC output
        def valid_handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.read().decode("utf-8"))
            assert body == {"p_start_date": "2026-11-01", "p_end_date": "2026-11-25"}
            return httpx.Response(200, json=realistic_sql_rpc_payload())

        valid_service = AdminService(
            custom_client=httpx.AsyncClient(
                transport=httpx.MockTransport(valid_handler),
                base_url="https://mock-supabase.co",
            )
        )
        app.dependency_overrides[get_admin_service] = lambda: valid_service
        set_admin_profile_resolver(
            lambda uid, token: {"id": uid, "role": "owner", "is_active": True, "full_name": "Store Owner"}
        )
        headers = {"Authorization": f"Bearer {create_owner_jwt()}"}

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                res = await client.get(
                    "/admin/analytics/financials?start_date=2026-11-01&end_date=2026-11-25",
                    headers=headers,
                )
                assert res.status_code == 200, res.text
                data = res.json()
                assert data["businessTimezone"] == "Asia/Kolkata"
                assert data["reportingWindow"] == {
                    "startDate": "2026-11-01",
                    "endDate": "2026-11-25",
                    "days": 25,
                }
                assert data["procurementExpenditureInr"] == 180000.0
                assert data["operatingExpensesInr"] == 25000.0
                assert data["grossSalesRevenueInr"] is None
                assert data["costOfGoodsSoldInr"] is None
                assert data["grossProfitInr"] is None
                assert data["netProfitInr"] is None
                assert data["profitStatus"] == "insufficient_data"
                assert "Phase 5" in data["auditNote"]

                # B. Malformed DB RPC payload (legacy wrong keys) -> HTTP 502 instead of silent fallback or 500
                def malformed_handler(request: httpx.Request) -> httpx.Response:
                    return httpx.Response(200, json={"procurement_total": 100.0})

                malformed_service = AdminService(
                    custom_client=httpx.AsyncClient(
                        transport=httpx.MockTransport(malformed_handler),
                        base_url="https://mock-supabase.co",
                    )
                )
                app.dependency_overrides[get_admin_service] = lambda: malformed_service

                res_bad = await client.get(
                    "/admin/analytics/financials?start_date=2026-11-01&end_date=2026-11-25",
                    headers=headers,
                )
                assert res_bad.status_code == 502
                assert "invalid financial analytics payload" in res_bad.json()["detail"].lower()
        finally:
            app.dependency_overrides.clear()
            set_admin_profile_resolver(None)
            settings.SUPABASE_JWT_SECRET = original_secret

    run_async(_run())
