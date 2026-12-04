"""
Admin API Router for A1 Chicken Center.
Enforces role-based operational segregation:
- Active Staff & Owner: intraday pricing, availability, operational stock reports.
- Active Owner Only: commercial analytics, staff management, catalog products/categories,
  and procurement/operating expenses.
All mutations preserve audit integrity and soft-delete conventions.
"""
from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, Path, Query, status

from app.core.security import AdminUser, require_admin_role
from app.models.schemas.admin import (
    AdminAvailabilityItem,
    AdminCategoryResponse,
    AdminPricingItem,
    AdminProductResponse,
    AdminProfileResponse,
    AdminSessionResponse,
    AvailabilityHistoryItem,
    AvailabilityPublishRequest,
    CategoryCreateRequest,
    CategoryStatusUpdateRequest,
    CategoryUpdateRequest,
    FinancialAnalyticsReport,
    OperatingExpenseCreateRequest,
    OperatingExpenseResponse,
    OperationalStockReport,
    PriceHistoryItem,
    PricePublishRequest,
    ProductCreateRequest,
    ProductStatusUpdateRequest,
    ProductUpdateRequest,
    PublishAvailabilityResponse,
    PublishPriceResponse,
    PurchaseBatchCreateRequest,
    PurchaseBatchResponse,
    StaffManageRequest,
    StaffManageResponse,
)
from app.services.admin import AdminService, get_admin_service

router = APIRouter()


# =====================================================================
# 0. Current Authenticated Admin Session Verification (Staff & Owner)
# =====================================================================

@router.get(
    "/me",
    response_model=AdminSessionResponse,
    summary="Verify Current Admin Session",
    description="Cryptographically verifies the caller's Supabase JWT and returns the authoritative active role and profile from PostgreSQL admin_profiles.",
)
async def get_current_admin_session(
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
) -> AdminSessionResponse:
    return AdminSessionResponse(
        id=str(admin_user.user_id),
        email=admin_user.email,
        role=admin_user.role,
        full_name=admin_user.full_name,
        is_active=admin_user.is_active,
    )


# =====================================================================
# 1. Intraday Pricing Endpoints (Staff & Owner)
# =====================================================================

@router.get(
    "/pricing",
    response_model=List[AdminPricingItem],
    summary="List Current Product Pricing (Admin Context)",
    description="Retrieves all products with their current SCD Type-2 pricing record (null when unconfirmed). Allowed for Active Staff and Store Owners.",
)
async def list_pricing_overview(
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> List[AdminPricingItem]:
    return await service.get_pricing_overview(admin_user)


@router.post(
    "/pricing",
    response_model=PublishPriceResponse,
    status_code=status.HTTP_200_OK,
    summary="Publish Intraday Price",
    description="Publishes an atomic intraday price transition via SCD Type-2. Allowed for Active Staff and Store Owners.",
)
async def publish_price(
    request: PricePublishRequest,
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> PublishPriceResponse:
    return await service.publish_price(admin_user, request)


@router.post(
    "/products/{product_id}/price",
    response_model=PublishPriceResponse,
    status_code=status.HTTP_200_OK,
    summary="Publish Product Price by ID",
    description="Publishes an atomic price transition for a specific product. Product ID in path overrides body if needed.",
)
async def publish_product_price(
    request: PricePublishRequest,
    product_id: str = Path(..., description="Target product ID"),
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> PublishPriceResponse:
    if request.product_id != product_id:
        request.product_id = product_id
    return await service.publish_price(admin_user, request)


@router.get(
    "/products/{product_id}/price-history",
    response_model=List[PriceHistoryItem],
    summary="Get Product Price History",
    description="Retrieves chronological SCD Type-2 price transitions, actors, and reasons. Allowed for Active Staff and Store Owners.",
)
async def get_price_history(
    product_id: str = Path(..., description="Target product ID"),
    limit: int = Query(50, ge=1, le=500, description="Max history records to return"),
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> List[PriceHistoryItem]:
    return await service.get_price_history(admin_user, product_id, limit)


# =====================================================================
# 2. Intraday Availability Endpoints (Staff & Owner)
# =====================================================================

@router.get(
    "/availability",
    response_model=List[AdminAvailabilityItem],
    summary="List Current Product Availability (Admin Context)",
    description="Retrieves all products with their current SCD Type-2 stock availability log. Allowed for Active Staff and Store Owners.",
)
async def list_availability_overview(
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> List[AdminAvailabilityItem]:
    return await service.get_availability_overview(admin_user)


@router.post(
    "/availability",
    response_model=PublishAvailabilityResponse,
    status_code=status.HTTP_200_OK,
    summary="Publish Intraday Stock Availability",
    description="Publishes an atomic stock availability transition with notes and reason codes. Allowed for Active Staff and Store Owners.",
)
async def publish_availability(
    request: AvailabilityPublishRequest,
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> PublishAvailabilityResponse:
    return await service.publish_availability(admin_user, request)


@router.post(
    "/products/{product_id}/availability",
    response_model=PublishAvailabilityResponse,
    status_code=status.HTTP_200_OK,
    summary="Publish Product Stock Availability by ID",
    description="Publishes an atomic stock availability transition for a specific product.",
)
async def publish_product_availability(
    request: AvailabilityPublishRequest,
    product_id: str = Path(..., description="Target product ID"),
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> PublishAvailabilityResponse:
    if request.product_id != product_id:
        request.product_id = product_id
    return await service.publish_availability(admin_user, request)


@router.get(
    "/products/{product_id}/availability-history",
    response_model=List[AvailabilityHistoryItem],
    summary="Get Product Availability History",
    description="Retrieves chronological availability transition records, operational notes, and actors. Allowed for Active Staff and Store Owners.",
)
async def get_availability_history(
    product_id: str = Path(..., description="Target product ID"),
    limit: int = Query(50, ge=1, le=500, description="Max history records to return"),
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> List[AvailabilityHistoryItem]:
    return await service.get_availability_history(admin_user, product_id, limit)


# =====================================================================
# 3. Operational Stock Reporting (Staff & Owner)
# =====================================================================

@router.get(
    "/reports/operational",
    response_model=OperationalStockReport,
    summary="Get Operational Stock Report",
    description="Returns aggregate inventory health metrics, in-stock counts, and pending prices. Allowed for Active Staff and Store Owners.",
)
async def get_operational_report(
    admin_user: AdminUser = Depends(require_admin_role(["owner", "staff"])),
    service: AdminService = Depends(get_admin_service),
) -> OperationalStockReport:
    return await service.get_operational_report(admin_user)


# =====================================================================
# 4. Commercial Financial Analytics (STRICTLY OWNER ONLY)
# =====================================================================

@router.get(
    "/analytics/financials",
    response_model=FinancialAnalyticsReport,
    summary="Get Commercial Financial Analytics",
    description="Returns procurement, operating expenses, and expenditure analytics. Restricted strictly to Store Owners (Staff receives HTTP 403).",
)
async def get_financial_analytics(
    start_date: date = Query(..., description="Reporting window start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="Reporting window end date (YYYY-MM-DD)"),
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> FinancialAnalyticsReport:
    return await service.get_financial_analytics(admin_user, start_date, end_date)


# =====================================================================
# 5. Staff Profile Administration (STRICTLY OWNER ONLY)
# =====================================================================

@router.get(
    "/staff",
    response_model=List[AdminProfileResponse],
    summary="List Staff and Admin Accounts",
    description="Retrieves active and inactive administrative accounts. Restricted strictly to Store Owners (Staff receives HTTP 403).",
)
async def list_staff_profiles(
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> List[AdminProfileResponse]:
    return await service.get_staff_list(admin_user)


@router.post(
    "/staff",
    response_model=StaffManageResponse,
    summary="Manage Staff Profile",
    description="Creates, promotes, demotes, or deactivates administrator profiles. Protected by sole-owner trigger. Restricted strictly to Store Owners.",
)
async def manage_staff_profile(
    request: StaffManageRequest,
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> StaffManageResponse:
    return await service.manage_staff_profile(admin_user, request)


# =====================================================================
# 6. Product Management (STRICTLY OWNER ONLY)
# =====================================================================

@router.get(
    "/products",
    response_model=List[AdminProductResponse],
    summary="List Products (Admin Context)",
    description="Retrieves full product list including inactive items, packaging details, and display orders. Restricted to Store Owners.",
)
async def list_products_admin(
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> List[AdminProductResponse]:
    return await service.get_products_admin(admin_user)


@router.post(
    "/products",
    response_model=AdminProductResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Product",
    description="Creates a new catalog product with validated packaging constraints. Restricted to Store Owners.",
)
async def create_product(
    request: ProductCreateRequest,
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> AdminProductResponse:
    return await service.create_product(admin_user, request)


@router.patch(
    "/products/{product_id}",
    response_model=AdminProductResponse,
    summary="Update Product",
    description="Updates product metadata, culinary info, and display settings. Restricted to Store Owners.",
)
async def update_product(
    request: ProductUpdateRequest,
    product_id: str = Path(..., description="Target product ID"),
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> AdminProductResponse:
    return await service.update_product(admin_user, product_id, request)


@router.patch(
    "/products/{product_id}/status",
    response_model=AdminProductResponse,
    summary="Toggle Product Status (Soft Delete)",
    description="Activates or deactivates a product. Preserves historical price, availability, and order records. Restricted to Store Owners.",
)
async def toggle_product_status(
    request: ProductStatusUpdateRequest,
    product_id: str = Path(..., description="Target product ID"),
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> AdminProductResponse:
    return await service.set_product_status(admin_user, product_id, request.is_active)


# =====================================================================
# 7. Category Management (STRICTLY OWNER ONLY)
# =====================================================================

@router.get(
    "/categories",
    response_model=List[AdminCategoryResponse],
    summary="List Categories (Admin Context)",
    description="Retrieves all categories including inactive ones. Restricted to Store Owners.",
)
async def list_categories_admin(
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> List[AdminCategoryResponse]:
    return await service.get_categories_admin(admin_user)


@router.post(
    "/categories",
    response_model=AdminCategoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Category",
    description="Creates a new product category. Restricted to Store Owners.",
)
async def create_category(
    request: CategoryCreateRequest,
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> AdminCategoryResponse:
    return await service.create_category(admin_user, request)


@router.patch(
    "/categories/{category_id}",
    response_model=AdminCategoryResponse,
    summary="Update Category",
    description="Updates category metadata and display properties. Restricted to Store Owners.",
)
async def update_category(
    request: CategoryUpdateRequest,
    category_id: str = Path(..., description="Target category ID"),
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> AdminCategoryResponse:
    return await service.update_category(admin_user, category_id, request)


@router.patch(
    "/categories/{category_id}/status",
    response_model=AdminCategoryResponse,
    summary="Toggle Category Status (Soft Delete)",
    description="Activates or deactivates a category. Restricted to Store Owners.",
)
async def toggle_category_status(
    request: CategoryStatusUpdateRequest,
    category_id: str = Path(..., description="Target category ID"),
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> AdminCategoryResponse:
    return await service.set_category_status(admin_user, category_id, request.is_active)


# =====================================================================
# 8. Procurement Batches (STRICTLY OWNER ONLY)
# =====================================================================

@router.get(
    "/procurement/batches",
    response_model=List[PurchaseBatchResponse],
    summary="List Procurement Batches",
    description="Retrieves raw broiler procurement lots and costs. Restricted to Store Owners (Staff receives HTTP 403).",
)
async def list_purchase_batches(
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> List[PurchaseBatchResponse]:
    return await service.get_purchase_batches(admin_user)


@router.post(
    "/procurement/batches",
    response_model=PurchaseBatchResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record Procurement Batch",
    description="Records a new raw broiler lot purchase with bird counts and weights. Restricted to Store Owners.",
)
async def create_purchase_batch(
    request: PurchaseBatchCreateRequest,
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> PurchaseBatchResponse:
    return await service.create_purchase_batch(admin_user, request)


# =====================================================================
# 9. Operating Expenses (STRICTLY OWNER ONLY)
# =====================================================================

@router.get(
    "/expenses",
    response_model=List[OperatingExpenseResponse],
    summary="List Operating Expenses",
    description="Retrieves store overhead records. Restricted to Store Owners (Staff receives HTTP 403).",
)
async def list_operating_expenses(
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> List[OperatingExpenseResponse]:
    return await service.get_operating_expenses(admin_user)


@router.post(
    "/expenses",
    response_model=OperatingExpenseResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record Operating Expense",
    description="Logs store overhead (OPEX) including ice, transport, and utilities. Restricted to Store Owners.",
)
async def create_operating_expense(
    request: OperatingExpenseCreateRequest,
    admin_user: AdminUser = Depends(require_admin_role(["owner"])),
    service: AdminService = Depends(get_admin_service),
) -> OperatingExpenseResponse:
    return await service.create_operating_expense(admin_user, request)
