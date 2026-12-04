"""
Admin Service Layer for A1 Chicken Center.
Enforces request-scoped user authorization via PostgREST RPC execution and
RLS-governed table operations.
Preserves PostgreSQL SECURITY DEFINER audit logging, SCD Type-2 boundaries,
role segregation logic, and soft-delete conventions.
"""
from datetime import date
import logging
from typing import Any, Dict, List, Optional
import httpx
from fastapi import HTTPException, status
from pydantic import ValidationError

from app.core.config import settings
from app.core.database import create_secret_admin_client, create_user_scoped_client
from app.core.security import AdminUser
from app.models.schemas.admin import (
    AdminAvailabilityItem,
    AdminCategoryResponse,
    AdminPricingItem,
    AdminProductResponse,
    AdminProfileResponse,
    AvailabilityHistoryItem,
    AvailabilityPublishRequest,
    CategoryCreateRequest,
    CategoryUpdateRequest,
    FinancialAnalyticsReport,
    OperatingExpenseCreateRequest,
    OperatingExpenseResponse,
    OperationalStockReport,
    PriceHistoryItem,
    PricePublishRequest,
    ProductCreateRequest,
    ProductUpdateRequest,
    PublishAvailabilityResponse,
    PublishPriceResponse,
    PurchaseBatchCreateRequest,
    PurchaseBatchResponse,
    StaffManageRequest,
    StaffManageResponse,
)

logger = logging.getLogger(__name__)


def _handle_db_error(response: httpx.Response) -> None:
    """Translates PostgREST database and RPC error payloads into appropriate HTTPExceptions."""
    try:
        err_json = response.json()
        message = err_json.get("message") or err_json.get("details") or response.text
    except Exception:
        message = response.text

    msg_lower = message.lower()

    if "unauthorized" in msg_lower or "active administrator status required" in msg_lower:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active administrator status required.",
        )
    if "access denied" in msg_lower or "owner role required" in msg_lower or "permission denied" in msg_lower:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: Owner role required.",
        )
    if "product does not exist or is inactive" in msg_lower:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product does not exist or is inactive.",
        )
    if "packaging unit mismatch" in msg_lower:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Packaging unit mismatch with target product.",
        )
    if "products_pkey" in msg_lower or ("duplicate key" in msg_lower and "products" in msg_lower):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Product ID already exists.",
        )
    if "categories_pkey" in msg_lower or ("duplicate key" in msg_lower and "categories" in msg_lower):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Category ID already exists.",
        )
    if "products_category_id_fkey" in msg_lower or "violates foreign key constraint" in msg_lower:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid category reference: target category does not exist.",
        )
    if "cannot demote or deactivate the sole active store owner" in msg_lower:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Operation Aborted: Cannot demote or deactivate the sole active store owner.",
        )
    if "cannot delete the sole active store owner" in msg_lower:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Operation Aborted: Cannot delete the sole active store owner.",
        )
    if "invalid date range" in msg_lower or "reporting window" in msg_lower or "future end_date" in msg_lower:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=message,
        )

    # Generic database error
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST if response.status_code < 500 else status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=f"Database operation failed: {message}",
    )


class AdminService:
    """
    Dedicated administrative service layer.
    Executes administrative stored procedures and table operations through user-scoped clients.
    """

    def __init__(self, custom_client: Optional[httpx.AsyncClient] = None) -> None:
        self._custom_client = custom_client

    def _get_client_for_user(self, admin_user: AdminUser) -> httpx.AsyncClient:
        if self._custom_client is not None:
            return self._custom_client
        return create_user_scoped_client(admin_user.token)

    async def _get_rest_rows(
        self,
        admin_user: AdminUser,
        url: str,
        resource_label: str,
    ) -> List[Dict[str, Any]]:
        async def _fetch(client: httpx.AsyncClient) -> List[Dict[str, Any]]:
            try:
                response = await client.get(url)
            except httpx.RequestError as exc:
                logger.error("Network failure fetching %s: %s", resource_label, exc)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="PostgREST database service unavailable.",
                )

            if response.status_code != 200:
                _handle_db_error(response)

            raw_items = response.json()
            return raw_items if isinstance(raw_items, list) else []

        if self._custom_client is not None:
            return await _fetch(self._custom_client)
        async with create_user_scoped_client(admin_user.token) as client:
            return await _fetch(client)

    async def _call_rpc(
        self,
        rpc_name: str,
        payload: Dict[str, Any],
        client: httpx.AsyncClient,
    ) -> Any:
        url = f"/rest/v1/rpc/{rpc_name}"
        try:
            response = await client.post(url, json=payload)
        except httpx.RequestError as exc:
            logger.error("Network failure connecting to PostgREST RPC %s: %s", rpc_name, exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"PostgREST database service unavailable for RPC: {rpc_name}",
            )

        if response.status_code != 200:
            _handle_db_error(response)

        return response.json()

    # --- 1. Intraday Pricing ---
    async def get_pricing_overview(
        self,
        admin_user: AdminUser,
    ) -> List[AdminPricingItem]:
        """Lists products paired with their authoritative current SCD Type-2 price record."""
        products = await self._get_rest_rows(
            admin_user,
            "/rest/v1/products?order=display_order.asc,id.asc",
            "products",
        )
        current_prices = await self._get_rest_rows(
            admin_user,
            "/rest/v1/product_price_history?is_current=eq.true",
            "product_price_history",
        )

        price_by_product_unit: Dict[tuple, Dict[str, Any]] = {}
        for row in current_prices:
            pid = row.get("product_id")
            unit = row.get("pricing_unit")
            if pid and unit:
                price_by_product_unit[(pid, unit)] = row

        items: List[AdminPricingItem] = []
        for prod in products:
            pid = prod["id"]
            unit_type = prod["unit_type"]
            pr = price_by_product_unit.get((pid, unit_type))
            items.append(
                AdminPricingItem(
                    product_id=pid,
                    category_id=prod["category_id"],
                    name=prod["name"],
                    unit_type=unit_type,
                    is_catch_weight=prod.get("is_catch_weight", True),
                    display_order=prod.get("display_order", 0),
                    is_active=prod.get("is_active", True),
                    price_per_unit=pr.get("price_per_unit") if pr is not None else None,
                    currency=pr.get("currency") if pr is not None else None,
                    pricing_unit=pr.get("pricing_unit") if pr is not None else None,
                    effective_from=pr.get("effective_from") if pr is not None else None,
                    reason_for_change=pr.get("reason_for_change") if pr is not None else None,
                    recorded_by_type=pr.get("recorded_by_type") if pr is not None else None,
                    has_current_price_record=pr is not None,
                )
            )
        return items

    async def publish_price(
        self,
        admin_user: AdminUser,
        request: PricePublishRequest,
    ) -> PublishPriceResponse:
        """Publishes an atomic intraday price transition via SCD Type-2."""
        payload = {
            "p_product_id": request.product_id,
            "p_pricing_unit": request.pricing_unit,
            "p_new_price": request.new_price,
            "p_currency": request.currency,
            "p_reason": request.reason,
        }
        client = self._get_client_for_user(admin_user)
        price_id = await self._call_rpc("publish_intraday_price", payload, client)
        return PublishPriceResponse(status="published", price_id=str(price_id))

    async def get_price_history(
        self,
        admin_user: AdminUser,
        product_id: str,
        limit: int = 50,
    ) -> List[PriceHistoryItem]:
        """Chronological SCD Type-2 price transitions."""
        payload = {
            "p_product_id": product_id,
            "p_limit": limit,
        }
        client = self._get_client_for_user(admin_user)
        raw_items = await self._call_rpc("get_price_history", payload, client)
        if not isinstance(raw_items, list):
            return []
        return [PriceHistoryItem.model_validate(item) for item in raw_items]

    # --- 2. Intraday Availability ---
    async def get_availability_overview(
        self,
        admin_user: AdminUser,
    ) -> List[AdminAvailabilityItem]:
        """Lists products paired with their authoritative current SCD Type-2 availability log."""
        products = await self._get_rest_rows(
            admin_user,
            "/rest/v1/products?order=display_order.asc,id.asc",
            "products",
        )
        current_logs = await self._get_rest_rows(
            admin_user,
            "/rest/v1/product_availability_logs?is_current=eq.true",
            "product_availability_logs",
        )

        avail_by_product: Dict[str, Dict[str, Any]] = {}
        for row in current_logs:
            pid = row.get("product_id")
            if pid:
                avail_by_product[pid] = row

        items: List[AdminAvailabilityItem] = []
        for prod in products:
            pid = prod["id"]
            av = avail_by_product.get(pid)
            items.append(
                AdminAvailabilityItem(
                    product_id=pid,
                    category_id=prod["category_id"],
                    name=prod["name"],
                    unit_type=prod["unit_type"],
                    is_catch_weight=prod.get("is_catch_weight", True),
                    display_order=prod.get("display_order", 0),
                    is_active=prod.get("is_active", True),
                    availability_status=av.get("status") if av is not None else None,
                    reason_code=av.get("reason_code") if av is not None else None,
                    internal_notes=av.get("internal_notes") if av is not None else None,
                    effective_from=av.get("effective_from") if av is not None else None,
                    recorded_by_type=av.get("recorded_by_type") if av is not None else None,
                    has_current_availability_record=av is not None,
                )
            )
        return items

    async def publish_availability(
        self,
        admin_user: AdminUser,
        request: AvailabilityPublishRequest,
    ) -> PublishAvailabilityResponse:
        """Publishes an atomic intraday availability transition."""
        payload = {
            "p_product_id": request.product_id,
            "p_new_status": request.new_status,
            "p_internal_notes": request.internal_notes,
            "p_reason_code": request.reason_code,
        }
        client = self._get_client_for_user(admin_user)
        log_id = await self._call_rpc("publish_intraday_availability", payload, client)
        return PublishAvailabilityResponse(status="published", log_id=str(log_id))

    async def get_availability_history(
        self,
        admin_user: AdminUser,
        product_id: str,
        limit: int = 50,
    ) -> List[AvailabilityHistoryItem]:
        """Chronological availability transition records."""
        payload = {
            "p_product_id": product_id,
            "p_limit": limit,
        }
        client = self._get_client_for_user(admin_user)
        raw_items = await self._call_rpc("get_availability_history", payload, client)
        if not isinstance(raw_items, list):
            return []
        return [AvailabilityHistoryItem.model_validate(item) for item in raw_items]

    # --- 3. Operational Stock Report ---
    async def get_operational_report(
        self,
        admin_user: AdminUser,
    ) -> OperationalStockReport:
        """Aggregate inventory health metrics for Staff and Owners."""
        client = self._get_client_for_user(admin_user)
        data = await self._call_rpc("get_staff_operational_report", {}, client)
        return OperationalStockReport.model_validate(data)

    # --- 4. Commercial Financial Analytics (Owner Only) ---
    async def get_financial_analytics(
        self,
        admin_user: AdminUser,
        start_date: date,
        end_date: date,
    ) -> FinancialAnalyticsReport:
        """Commercial financial metrics restricted to Store Owners."""
        payload = {
            "p_start_date": start_date.isoformat(),
            "p_end_date": end_date.isoformat(),
        }
        client = self._get_client_for_user(admin_user)
        data = await self._call_rpc("get_owner_financial_analytics", payload, client)
        if not isinstance(data, dict):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Malformed financial analytics payload returned by database.",
            )
        try:
            return FinancialAnalyticsReport.model_validate(data)
        except ValidationError as exc:
            logger.error("Financial analytics RPC response failed schema validation: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Invalid financial analytics payload structure from database.",
            )

    # --- 5. Staff Profile Administration (Owner Only) ---
    async def get_staff_list(
        self,
        admin_user: AdminUser,
    ) -> List[AdminProfileResponse]:
        """Lists staff and administrator profiles. Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        url = "/rest/v1/admin_profiles?order=created_at.desc"
        try:
            response = await client.get(url)
        except httpx.RequestError as exc:
            logger.error("Network failure fetching admin_profiles: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code != 200:
            _handle_db_error(response)

        raw_items = response.json()
        if not isinstance(raw_items, list):
            return []
        return [AdminProfileResponse.model_validate(item) for item in raw_items]

    async def manage_staff_profile(
        self,
        admin_user: AdminUser,
        request: StaffManageRequest,
    ) -> StaffManageResponse:
        """Creates, promotes, demotes, or deactivates staff accounts. Restricted to Store Owners."""
        payload = {
            "p_target_id": str(request.target_user_id),
            "p_new_role": request.role,
            "p_is_active": request.is_active,
            "p_full_name": request.full_name,
        }
        client = self._get_client_for_user(admin_user)
        data = await self._call_rpc("admin_manage_staff_profile", payload, client)
        return StaffManageResponse.model_validate(data)

    # --- 6. Product Management (Owner Only) ---
    async def get_products_admin(
        self,
        admin_user: AdminUser,
    ) -> List[AdminProductResponse]:
        """Lists all products including inactive items and packaging constraints in admin context."""
        client = self._get_client_for_user(admin_user)
        url = "/rest/v1/products?order=display_order.asc,id.asc"
        try:
            response = await client.get(url)
        except httpx.RequestError as exc:
            logger.error("Network failure fetching products: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code != 200:
            _handle_db_error(response)

        raw_items = response.json()
        if not isinstance(raw_items, list):
            return []
        return [AdminProductResponse.model_validate(item) for item in raw_items]

    async def create_product(
        self,
        admin_user: AdminUser,
        request: ProductCreateRequest,
    ) -> AdminProductResponse:
        """Creates a new product in the catalog. Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        payload = request.model_dump()
        url = "/rest/v1/products"
        headers = {"Prefer": "return=representation"}
        try:
            response = await client.post(url, json=payload, headers=headers)
        except httpx.RequestError as exc:
            logger.error("Network failure creating product: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code not in (200, 201):
            _handle_db_error(response)

        items = response.json()
        item = items[0] if isinstance(items, list) and items else items
        return AdminProductResponse.model_validate(item)

    async def update_product(
        self,
        admin_user: AdminUser,
        product_id: str,
        request: ProductUpdateRequest,
    ) -> AdminProductResponse:
        """Updates product metadata. Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        payload = request.model_dump(exclude_unset=True)
        url = f"/rest/v1/products?id=eq.{product_id}"
        headers = {"Prefer": "return=representation"}
        try:
            response = await client.patch(url, json=payload, headers=headers)
        except httpx.RequestError as exc:
            logger.error("Network failure updating product: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code not in (200, 204):
            _handle_db_error(response)

        items = response.json()
        if not items or (isinstance(items, list) and len(items) == 0):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product with ID '{product_id}' not found.",
            )
        item = items[0] if isinstance(items, list) else items
        return AdminProductResponse.model_validate(item)

    async def set_product_status(
        self,
        admin_user: AdminUser,
        product_id: str,
        is_active: bool,
    ) -> AdminProductResponse:
        """Activates or deactivates a product (Soft delete). Never hard deletes."""
        client = self._get_client_for_user(admin_user)
        url = f"/rest/v1/products?id=eq.{product_id}"
        headers = {"Prefer": "return=representation"}
        try:
            response = await client.patch(url, json={"is_active": is_active}, headers=headers)
        except httpx.RequestError as exc:
            logger.error("Network failure toggling product status: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code not in (200, 204):
            _handle_db_error(response)

        items = response.json()
        if not items or (isinstance(items, list) and len(items) == 0):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product with ID '{product_id}' not found.",
            )
        item = items[0] if isinstance(items, list) else items
        return AdminProductResponse.model_validate(item)

    # --- 7. Category Management (Owner Only) ---
    async def get_categories_admin(
        self,
        admin_user: AdminUser,
    ) -> List[AdminCategoryResponse]:
        """Lists all categories including inactive categories in admin context."""
        client = self._get_client_for_user(admin_user)
        url = "/rest/v1/categories?order=display_order.asc,id.asc"
        try:
            response = await client.get(url)
        except httpx.RequestError as exc:
            logger.error("Network failure fetching categories: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code != 200:
            _handle_db_error(response)

        raw_items = response.json()
        if not isinstance(raw_items, list):
            return []
        return [AdminCategoryResponse.model_validate(item) for item in raw_items]

    async def create_category(
        self,
        admin_user: AdminUser,
        request: CategoryCreateRequest,
    ) -> AdminCategoryResponse:
        """Creates a new category. Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        payload = request.model_dump()
        url = "/rest/v1/categories"
        headers = {"Prefer": "return=representation"}
        try:
            response = await client.post(url, json=payload, headers=headers)
        except httpx.RequestError as exc:
            logger.error("Network failure creating category: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code not in (200, 201):
            _handle_db_error(response)

        items = response.json()
        item = items[0] if isinstance(items, list) and items else items
        return AdminCategoryResponse.model_validate(item)

    async def update_category(
        self,
        admin_user: AdminUser,
        category_id: str,
        request: CategoryUpdateRequest,
    ) -> AdminCategoryResponse:
        """Updates category metadata. Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        payload = request.model_dump(exclude_unset=True)
        url = f"/rest/v1/categories?id=eq.{category_id}"
        headers = {"Prefer": "return=representation"}
        try:
            response = await client.patch(url, json=payload, headers=headers)
        except httpx.RequestError as exc:
            logger.error("Network failure updating category: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code not in (200, 204):
            _handle_db_error(response)

        items = response.json()
        if not items or (isinstance(items, list) and len(items) == 0):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Category with ID '{category_id}' not found.",
            )
        item = items[0] if isinstance(items, list) else items
        return AdminCategoryResponse.model_validate(item)

    async def set_category_status(
        self,
        admin_user: AdminUser,
        category_id: str,
        is_active: bool,
    ) -> AdminCategoryResponse:
        """Activates or deactivates a category (Soft delete). Never hard deletes."""
        client = self._get_client_for_user(admin_user)
        url = f"/rest/v1/categories?id=eq.{category_id}"
        headers = {"Prefer": "return=representation"}
        try:
            response = await client.patch(url, json={"is_active": is_active}, headers=headers)
        except httpx.RequestError as exc:
            logger.error("Network failure toggling category status: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code not in (200, 204):
            _handle_db_error(response)

        items = response.json()
        if not items or (isinstance(items, list) and len(items) == 0):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Category with ID '{category_id}' not found.",
            )
        item = items[0] if isinstance(items, list) else items
        return AdminCategoryResponse.model_validate(item)

    # --- 8. Procurement Batches (Owner Only) ---
    async def get_purchase_batches(
        self,
        admin_user: AdminUser,
    ) -> List[PurchaseBatchResponse]:
        """Lists purchase batches representing raw broiler lot procurement. Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        url = "/rest/v1/purchase_batches?order=batch_date.desc,created_at.desc"
        try:
            response = await client.get(url)
        except httpx.RequestError as exc:
            logger.error("Network failure fetching purchase batches: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code != 200:
            _handle_db_error(response)

        raw_items = response.json()
        if not isinstance(raw_items, list):
            return []
        return [PurchaseBatchResponse.model_validate(item) for item in raw_items]

    async def create_purchase_batch(
        self,
        admin_user: AdminUser,
        request: PurchaseBatchCreateRequest,
    ) -> PurchaseBatchResponse:
        """Records a new broiler procurement lot. Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        payload = request.model_dump(exclude_unset=True)
        payload["batch_date"] = request.batch_date.isoformat()
        payload["created_by"] = str(admin_user.user_id)
        url = "/rest/v1/purchase_batches"
        headers = {"Prefer": "return=representation"}
        try:
            response = await client.post(url, json=payload, headers=headers)
        except httpx.RequestError as exc:
            logger.error("Network failure recording purchase batch: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code not in (200, 201):
            _handle_db_error(response)

        items = response.json()
        item = items[0] if isinstance(items, list) and items else items
        return PurchaseBatchResponse.model_validate(item)

    # --- 9. Operating Expenses (Owner Only) ---
    async def get_operating_expenses(
        self,
        admin_user: AdminUser,
    ) -> List[OperatingExpenseResponse]:
        """Lists store operating expenses (OPEX). Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        url = "/rest/v1/operating_expenses?order=expense_date.desc,created_at.desc"
        try:
            response = await client.get(url)
        except httpx.RequestError as exc:
            logger.error("Network failure fetching operating expenses: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code != 200:
            _handle_db_error(response)

        raw_items = response.json()
        if not isinstance(raw_items, list):
            return []
        return [OperatingExpenseResponse.model_validate(item) for item in raw_items]

    async def create_operating_expense(
        self,
        admin_user: AdminUser,
        request: OperatingExpenseCreateRequest,
    ) -> OperatingExpenseResponse:
        """Logs an operating expense (OPEX). Restricted to Store Owners."""
        client = self._get_client_for_user(admin_user)
        payload = request.model_dump(exclude_unset=True)
        payload["expense_date"] = request.expense_date.isoformat()
        payload["logged_by"] = str(admin_user.user_id)
        url = "/rest/v1/operating_expenses"
        headers = {"Prefer": "return=representation"}
        try:
            response = await client.post(url, json=payload, headers=headers)
        except httpx.RequestError as exc:
            logger.error("Network failure recording operating expense: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="PostgREST database service unavailable.",
            )

        if response.status_code not in (200, 201):
            _handle_db_error(response)

        items = response.json()
        item = items[0] if isinstance(items, list) and items else items
        return OperatingExpenseResponse.model_validate(item)


_admin_service_instance = AdminService()


def get_admin_service() -> AdminService:
    """Dependency provider returning singleton AdminService."""
    return _admin_service_instance
