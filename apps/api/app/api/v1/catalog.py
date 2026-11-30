"""
Public Catalog API Router.
Provides public, unauthenticated access to verified categories, products,
and real-time intraday pricing/availability.
Powered strictly by the read-only public.public_catalog_items database view.
"""
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status

from app.models.schemas.catalog import (
    CatalogResponse,
    CategoryResponse,
    PriceResponse,
    ProductResponse,
)
from app.services.catalog import CatalogService, get_catalog_service

router = APIRouter()


@router.get(
    "",
    response_model=CatalogResponse,
    summary="Get Public Catalog",
    description="Returns all active product categories and active catalog items with current intraday pricing and availability.",
)
async def get_catalog(
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogResponse:
    return await service.get_catalog()


@router.get(
    "/categories",
    response_model=List[CategoryResponse],
    summary="Get Catalog Categories",
    description="Returns all active product categories ordered by display sequence.",
)
async def get_categories(
    service: CatalogService = Depends(get_catalog_service),
) -> List[CategoryResponse]:
    return await service.get_categories()


@router.get(
    "/products",
    response_model=List[ProductResponse],
    summary="Get Catalog Products",
    description="Returns active catalog products, optionally filtered by category ID.",
)
async def get_products(
    category: Optional[str] = Query(None, description="Filter products by category ID (e.g. 'curry-cut')"),
    service: CatalogService = Depends(get_catalog_service),
) -> List[ProductResponse]:
    return await service.get_products(category_id=category)


@router.get(
    "/products/{product_id}",
    response_model=ProductResponse,
    summary="Get Single Product",
    description="Returns active product details, packaging, and customization capabilities by ID. Returns HTTP 404 if not found.",
)
async def get_product_by_id(
    product_id: str,
    service: CatalogService = Depends(get_catalog_service),
) -> ProductResponse:
    return await service.get_product_by_id(product_id=product_id)


@router.get(
    "/products/{product_id}/price",
    response_model=PriceResponse,
    summary="Get Current Product Price & Availability",
    description="Returns the active current price and inventory availability status. If price is unconfirmed, pricePerUnit is null. Never fabricates prices.",
)
async def get_product_price(
    product_id: str,
    service: CatalogService = Depends(get_catalog_service),
) -> PriceResponse:
    return await service.get_product_price(product_id=product_id)
