"""
Automated Test Suite for Step 4.3: Public Catalog & Price Endpoints.
Validates:
1. All 5 catalog endpoints (/catalog, /catalog/categories, /catalog/products,
   /catalog/products/{id}, /catalog/products/{id}/price) under both root and /api/v1.
2. DTO and schema transformations (camelCase serialization, packaging, customizations).
3. Pricing & availability integrity (null price remains null, no fabrication/estimation,
   no audit/history fields leaked).
4. Error handling (HTTP 404 for unknown products, HTTP 503 for database timeouts/errors).
5. Dev-only mock catalog fallback gating.
6. Public client isolation (create_public_client sends publishable key only;
   create_secret_admin_client is NEVER touched).
"""
import asyncio
import pytest
import httpx
from fastapi import HTTPException

from app.main import app
from app.core.config import settings
from app.core.database import create_public_client
from app.models.schemas.catalog import (
    CatalogResponse,
    CategoryResponse,
    PriceResponse,
    ProductResponse,
)
from app.services.catalog import (
    CatalogService,
    CANONICAL_CATEGORIES_METADATA,
    CANONICAL_SEED_PRODUCTS,
    get_catalog_service,
)


def run_async(coro):
    """Executes an async coroutine synchronously using standard asyncio.run."""
    return asyncio.run(coro)


def make_mock_catalog_service() -> CatalogService:
    """Creates a CatalogService configured with an in-memory mock transport."""
    def handler(request: httpx.Request) -> httpx.Response:
        # Verify publishable key header is present and NO authorization header
        assert request.headers.get("apikey") == settings.publishable_key
        assert "Authorization" not in request.headers

        params = dict(request.url.params)
        results = [dict(p) for p in CANONICAL_SEED_PRODUCTS]

        if "category_id" in params:
            cat_val = params["category_id"].replace("eq.", "")
            results = [p for p in results if p.get("category_id") == cat_val]

        if "product_id" in params:
            prod_val = params["product_id"].replace("eq.", "")
            results = [p for p in results if p.get("product_id") == prod_val]

        return httpx.Response(200, json=results)

    transport = httpx.MockTransport(handler)
    mock_client = httpx.AsyncClient(
        transport=transport,
        base_url="https://mock-supabase.co",
        headers={"apikey": settings.publishable_key, "Content-Type": "application/json"},
    )
    return CatalogService(http_client=mock_client)


# --- 1. DTO & Serialization Integrity Tests ---

def test_category_response_camel_case():
    cat = CategoryResponse(
        id="curry-cut",
        name="Curry Cut Chicken",
        tagline="Portioned bone-in pieces",
        icon_name="Utensils",
        display_order=1,
    )
    data = cat.model_dump(by_alias=True)
    assert data["id"] == "curry-cut"
    assert data["iconName"] == "Utensils"
    assert data["displayOrder"] == 1


def test_product_response_and_pricing_integrity():
    prod = ProductResponse(
        id="curry-cut-skinless",
        category_id="curry-cut",
        category_name="Curry Cut Chicken",
        name="Curry Cut Chicken (Skinless)",
        description="Fresh bone-in chicken cut.",
        culinary_use="Curries",
        image_src="/assets/images/cut.jpg",
        unit_type="kg",
        default_weight=1.0,
        is_catch_weight=True,
        pieces_per_unit=None,
        price_per_unit=None,  # Unconfirmed price
        currency="INR",
        pricing_unit="kg",
        availability="unconfirmed",
        customizations={
            "supportsPieceSize": True,
            "pieceSizes": ["Small (Curry)", "Medium (Standard)"],
        },
    )
    data = prod.model_dump(by_alias=True)
    assert data["id"] == "curry-cut-skinless"
    assert data["categoryId"] == "curry-cut"
    assert data["pricePerUnit"] is None
    assert data["availability"] == "unconfirmed"
    assert data["customizations"]["supportsPieceSize"] is True


def test_price_response_synchronization():
    """Verify PriceResponse uses canonical availability field and omits duplicate availabilityStatus."""
    # From database column availability_status
    pr1 = PriceResponse.model_validate({
        "product_id": "curry-cut-skinless",
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
    })
    d1 = pr1.model_dump(by_alias=True)
    assert d1["productId"] == "curry-cut-skinless"
    assert d1["pricePerUnit"] is None
    assert d1["availability"] == "unconfirmed"
    assert "availabilityStatus" not in d1
    assert "availabilityStatus" not in PriceResponse.model_fields
    assert "availability" in PriceResponse.model_fields

    # Direct canonical field
    pr2 = PriceResponse(
        product_id="boneless-breast-fillet",
        price_per_unit=320.0,
        currency="INR",
        pricing_unit="kg",
        availability="available",
    )
    d2 = pr2.model_dump(by_alias=True)
    assert d2["pricePerUnit"] == 320.0
    assert d2["availability"] == "available"
    assert "availabilityStatus" not in d2


def test_openapi_response_schema_canonical_availability():
    """Verify OpenAPI schema defines availability as canonical field on PriceResponse with no duplicate availabilityStatus."""
    openapi_schema = app.openapi()
    schemas = openapi_schema.get("components", {}).get("schemas", {})
    assert "PriceResponse" in schemas
    price_schema = schemas["PriceResponse"]
    properties = price_schema.get("properties", {})
    assert "availability" in properties
    assert "availabilityStatus" not in properties
    assert "availability_status" not in properties


def test_product_response_permits_null_default_weight():
    """Confirm Pydantic ProductResponse permits defaultWeight = null and preserves unit types."""
    p = ProductResponse(
        id="test-pack-item",
        category_id="eggs",
        category_name="Farm Fresh Eggs",
        name="Test Pack Item",
        description="Pack item description",
        culinary_use="Cooking",
        unit_type="pack",
        default_weight=None,
        is_catch_weight=False,
        pieces_per_unit=None,
        customizations={},
    )
    dumped = p.model_dump(by_alias=True)
    assert dumped["defaultWeight"] is None
    assert dumped["unitType"] == "pack"
    assert dumped["isCatchWeight"] is False
    assert dumped["piecesPerUnit"] is None


def test_no_sensitive_or_audit_columns_in_schemas():
    """Verify DTO schemas physically cannot expose internal notes, audit fields, or history."""
    prod_fields = set(ProductResponse.model_fields.keys())
    price_fields = set(PriceResponse.model_fields.keys())
    cat_fields = set(CategoryResponse.model_fields.keys())

    prohibited = {"internal_notes", "reason_code", "reason_for_change", "updated_by", "effective_from", "effective_to", "recorded_by_type"}
    assert not (prod_fields & prohibited)
    assert not (price_fields & prohibited)
    assert not (cat_fields & prohibited)


# --- 2. Catalog Service Method Tests ---

def test_service_get_catalog():
    async def _test():
        service = make_mock_catalog_service()
        catalog = await service.get_catalog()
        assert isinstance(catalog, CatalogResponse)
        assert len(catalog.categories) == 7
        assert len(catalog.products) == 12
        # Verify categories ordering
        assert [c.id for c in catalog.categories] == [
            "curry-cut", "boneless", "legs-drumsticks", "lollipop-wings",
            "whole-chicken", "country-chicken", "eggs"
        ]
    run_async(_test())


def test_service_get_categories():
    async def _test():
        service = make_mock_catalog_service()
        categories = await service.get_categories()
        assert len(categories) == 7
        cat_ids = [c.id for c in categories]
        assert "curry-cut" in cat_ids
        assert "eggs" in cat_ids
    run_async(_test())


def test_service_get_products_all_and_filtered():
    async def _test():
        service = make_mock_catalog_service()
        # All products
        all_prods = await service.get_products()
        assert len(all_prods) == 12

        # Filtered by category
        curry_cut = await service.get_products(category_id="curry-cut")
        assert len(curry_cut) == 2
        assert all(p.category_id == "curry-cut" for p in curry_cut)

        # Unknown category returns empty list
        unknown = await service.get_products(category_id="non-existent")
        assert unknown == []
    run_async(_test())


def test_service_get_product_by_id():
    async def _test():
        service = make_mock_catalog_service()
        # Found
        p = await service.get_product_by_id("chicken-drumsticks")
        assert p.id == "chicken-drumsticks"
        assert p.unit_type == "kg"
        assert p.category_id == "legs-drumsticks"
        assert p.customizations.supports_skin_option is True

        # 404 Not Found
        with pytest.raises(HTTPException) as exc:
            await service.get_product_by_id("non-existent-product")
        assert exc.value.status_code == 404
    run_async(_test())


def test_service_get_product_price():
    async def _test():
        service = make_mock_catalog_service()
        # Found
        pr = await service.get_product_price("curry-cut-skinless")
        assert pr.product_id == "curry-cut-skinless"
        assert pr.price_per_unit is None  # Unconfirmed price
        assert pr.currency == "INR"
        assert pr.pricing_unit == "kg"
        assert pr.availability == "unconfirmed"

        # 404 Not Found
        with pytest.raises(HTTPException) as exc:
            await service.get_product_price("non-existent-product")
        assert exc.value.status_code == 404
    run_async(_test())


# --- 3. Packaging & Eggs Verification ---

def test_egg_products_packaging_rules():
    async def _test():
        service = make_mock_catalog_service()
        brown_eggs = await service.get_product_by_id("farm-fresh-brown-eggs")
        assert brown_eggs.unit_type == "tray"
        assert brown_eggs.default_weight is None
        assert brown_eggs.is_catch_weight is False
        assert brown_eggs.pieces_per_unit is None
        assert brown_eggs.price_per_unit is None

        white_eggs = await service.get_product_by_id("farm-fresh-white-eggs")
        assert white_eggs.unit_type == "pack"
        assert white_eggs.default_weight is None
        assert white_eggs.is_catch_weight is False
        assert white_eggs.pieces_per_unit is None
        assert white_eggs.price_per_unit is None
    run_async(_test())


# --- 4. Database Timeout & Error Handling Tests ---

def test_database_timeout_returns_503():
    async def _test():
        async def timeout_handler(request: httpx.Request):
            raise httpx.TimeoutException("Database query timed out")

        transport = httpx.MockTransport(timeout_handler)
        client = httpx.AsyncClient(transport=transport, base_url="https://timeout-supabase.co")
        service = CatalogService(http_client=client)

        with pytest.raises(HTTPException) as exc:
            await service.get_catalog()
        assert exc.value.status_code == 503
        assert "timed out" in exc.value.detail.lower()
    run_async(_test())


def test_database_error_returns_503():
    async def _test():
        async def error_handler(request: httpx.Request):
            return httpx.Response(500, text="Internal Server Error")

        transport = httpx.MockTransport(error_handler)
        client = httpx.AsyncClient(transport=transport, base_url="https://error-supabase.co")
        service = CatalogService(http_client=client)

        with pytest.raises(HTTPException) as exc:
            await service.get_catalog()
        assert exc.value.status_code == 503
        assert "failed" in exc.value.detail.lower() or "unavailable" in exc.value.detail.lower()
    run_async(_test())


# --- 5. Dev Fallback Gating Tests ---

def test_dev_fallback_gating(monkeypatch):
    async def _test():
        # When ENABLE_DEV_CATALOG_FALLBACK is False -> raises 503 on unconfigured database
        monkeypatch.setattr(settings, "ENABLE_DEV_CATALOG_FALLBACK", False)
        monkeypatch.setattr(settings, "SUPABASE_URL", "https://your-project.supabase.co")
        service = CatalogService()

        with pytest.raises(HTTPException) as exc:
            await service.get_catalog()
        assert exc.value.status_code == 503

        # When ENABLE_DEV_CATALOG_FALLBACK is True and in dev -> returns verified seed catalog
        monkeypatch.setattr(settings, "ENABLE_DEV_CATALOG_FALLBACK", True)
        monkeypatch.setattr(settings, "ENV", "development")
        fallback_cat = await service.get_catalog()
        assert len(fallback_cat.categories) == 7
        assert len(fallback_cat.products) == 12
    run_async(_test())


# --- 6. Security & Client Isolation Tests ---

def test_secret_client_never_used_in_catalog():
    """Verify create_secret_admin_client is never imported or used in catalog service or router."""
    import inspect
    import app.services.catalog as cat_service_mod
    import app.api.v1.catalog as cat_router_mod

    service_source = inspect.getsource(cat_service_mod)
    router_source = inspect.getsource(cat_router_mod)

    assert "create_secret_admin_client" not in service_source
    assert "create_secret_admin_client" not in router_source
    assert "SUPABASE_SECRET_KEY" not in service_source
    assert "SUPABASE_SECRET_KEY" not in router_source


def test_public_client_headers():
    """Verify create_public_client strictly sends publishable key and no Authorization."""
    client = create_public_client()
    assert client.headers.get("apikey") == settings.publishable_key
    assert "Authorization" not in client.headers


# --- 7. Full ASGI Pipeline End-to-End Endpoint Tests ---

def test_fastapi_catalog_endpoints_end_to_end():
    """Executes all 5 catalog endpoints end-to-end via in-memory ASGI transport."""
    async def _test():
        mock_service = make_mock_catalog_service()
        app.dependency_overrides[get_catalog_service] = lambda: mock_service

        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. GET /catalog and GET /api/v1/catalog
                res1 = await client.get("/catalog")
                assert res1.status_code == 200
                data1 = res1.json()
                assert "categories" in data1 and "products" in data1
                assert len(data1["categories"]) == 7
                assert len(data1["products"]) == 12

                res1_v1 = await client.get("/api/v1/catalog")
                assert res1_v1.status_code == 200
                assert res1_v1.json() == data1

                # 2. GET /catalog/categories
                res2 = await client.get("/catalog/categories")
                assert res2.status_code == 200
                cats = res2.json()
                assert len(cats) == 7
                assert cats[0]["id"] == "curry-cut"
                assert cats[0]["iconName"] == "Utensils"

                # 3. GET /catalog/products and filtering
                res3 = await client.get("/catalog/products")
                assert res3.status_code == 200
                assert len(res3.json()) == 12

                res3_filtered = await client.get("/catalog/products?category=curry-cut")
                assert res3_filtered.status_code == 200
                filtered = res3_filtered.json()
                assert len(filtered) == 2
                assert all(p["categoryId"] == "curry-cut" for p in filtered)

                # 4. GET /catalog/products/{product_id}
                res4 = await client.get("/catalog/products/curry-cut-skinless")
                assert res4.status_code == 200
                p4 = res4.json()
                assert p4["id"] == "curry-cut-skinless"
                assert p4["unitType"] == "kg"
                assert p4["pricePerUnit"] is None

                res4_404 = await client.get("/catalog/products/unknown-product-xyz")
                assert res4_404.status_code == 404

                # 5. GET /catalog/products/{product_id}/price
                res5 = await client.get("/catalog/products/curry-cut-skinless/price")
                assert res5.status_code == 200
                pr5 = res5.json()
                assert pr5["productId"] == "curry-cut-skinless"
                assert pr5["pricePerUnit"] is None
                assert pr5["currency"] == "INR"
                assert pr5["availability"] == "unconfirmed"
                assert "availabilityStatus" not in pr5

                res5_404 = await client.get("/catalog/products/unknown-product-xyz/price")
                assert res5_404.status_code == 404

        finally:
            app.dependency_overrides.clear()

    run_async(_test())
