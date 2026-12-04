"""
Pydantic v2 Schemas for Admin Foundation, Intraday SCD Type-2 Publishing,
Staff Administration, Commercial Analytics, Product/Category Management,
and Procurement/Operating Expenses.
"""
from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator
from pydantic.alias_generators import to_camel

from app.models.schemas.catalog import BaseSchema, UnitType, AvailabilityStatus, AdminRole

ProfitStatus = Literal["insufficient_data", "partial", "complete"]

ExpenseCategory = Literal[
    "ice",
    "electricity",
    "labor",
    "packaging",
    "transport",
    "rent",
    "equipment_maintenance",
    "miscellaneous",
]


# --- 1. Intraday Pricing & Availability ---

class PricePublishRequest(BaseSchema):
    """Payload for publishing intraday product price transitions."""
    product_id: str = Field(..., min_length=1, description="Target product ID")
    pricing_unit: UnitType = Field(..., description="Target pricing unit (must match product packaging)")
    new_price: Optional[float] = Field(None, ge=0, description="New price per unit; null preserves unconfirmed state")
    currency: str = Field("INR", min_length=3, max_length=3, description="Currency code")
    reason: Optional[str] = Field(None, max_length=255, description="Reason for price change")


class PublishPriceResponse(BaseSchema):
    status: str = "published"
    price_id: str


class AvailabilityPublishRequest(BaseSchema):
    """Payload for publishing intraday product inventory status transitions."""
    product_id: str = Field(..., min_length=1, description="Target product ID")
    new_status: AvailabilityStatus = Field(..., description="Target stock availability status")
    internal_notes: Optional[str] = Field(None, max_length=500, description="Internal operational butcher notes")
    reason_code: Optional[str] = Field(None, max_length=50, description="Structured stock reason code (e.g. OUT_OF_STOCK)")


class PublishAvailabilityResponse(BaseSchema):
    status: str = "published"
    log_id: str


class AdminPricingItem(BaseSchema):
    """Current SCD Type-2 pricing overview per product (Owner & Staff)."""
    product_id: str
    category_id: str
    name: str
    unit_type: UnitType
    is_catch_weight: bool
    display_order: int = 0
    is_active: bool
    price_per_unit: Optional[float] = None
    currency: Optional[str] = None
    pricing_unit: Optional[UnitType] = None
    effective_from: Optional[datetime] = None
    reason_for_change: Optional[str] = None
    recorded_by_type: Optional[str] = None
    has_current_price_record: bool = False


class AdminAvailabilityItem(BaseSchema):
    """Current SCD Type-2 availability overview per product (Owner & Staff)."""
    product_id: str
    category_id: str
    name: str
    unit_type: UnitType
    is_catch_weight: bool
    display_order: int = 0
    is_active: bool
    availability_status: Optional[AvailabilityStatus] = None
    reason_code: Optional[str] = None
    internal_notes: Optional[str] = None
    effective_from: Optional[datetime] = None
    recorded_by_type: Optional[str] = None
    has_current_availability_record: bool = False


class PriceHistoryItem(BaseSchema):
    """Historical SCD Type-2 price record."""
    id: UUID
    product_id: Optional[str] = None
    pricing_unit: UnitType
    price_per_unit: Optional[float] = None
    currency: str = "INR"
    reason_for_change: Optional[str] = None
    effective_from: datetime
    effective_to: Optional[datetime] = None
    is_current: bool
    recorded_by_type: str = "admin"
    updated_by: Optional[UUID] = None

    @model_validator(mode="before")
    @classmethod
    def map_price_id(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if "id" not in data and "price_id" in data:
                data["id"] = data["price_id"]
        return data


class AvailabilityHistoryItem(BaseSchema):
    """Historical SCD Type-2 availability log record."""
    id: UUID
    product_id: Optional[str] = None
    status: AvailabilityStatus
    internal_notes: Optional[str] = None
    reason_code: Optional[str] = None
    effective_from: datetime
    effective_to: Optional[datetime] = None
    is_current: bool
    recorded_by_type: str = "admin"
    updated_by: Optional[UUID] = None

    @model_validator(mode="before")
    @classmethod
    def map_log_id(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if "id" not in data and "log_id" in data:
                data["id"] = data["log_id"]
        return data


# --- 2. Operational & Financial Reporting ---

class OperationalStockReport(BaseSchema):
    """Operational stock statistics accessible to Staff and Owner."""
    timestamp: datetime
    active_products_count: int
    in_stock_count: int
    unconfirmed_stock_count: int
    unavailable_count: int
    pending_prices_count: int


class FinancialReportingWindow(BaseSchema):
    start_date: date
    end_date: date

    @model_validator(mode="after")
    def validate_window_order(self) -> "FinancialReportingWindow":
        if self.end_date < self.start_date:
            raise ValueError("end_date cannot be before start_date.")
        return self

    @computed_field
    @property
    def days(self) -> int:
        """Inclusive calendar day count matching SQL BETWEEN p_start_date AND p_end_date."""
        return (self.end_date - self.start_date).days + 1


class FinancialAnalyticsReport(BaseSchema):
    """
    Commercial financial analytics synchronized 1:1 with public.get_owner_financial_analytics RPC.
    Preserves strict accounting separation: procurement outlay, OPEX, COGS, revenue, and profits.
    """
    business_timezone: str = Field(..., min_length=1)
    reporting_window: FinancialReportingWindow
    procurement_expenditure_inr: float = Field(..., ge=0, allow_inf_nan=False)
    operating_expenses_inr: float = Field(..., ge=0, allow_inf_nan=False)
    gross_sales_revenue_inr: Optional[float] = Field(..., ge=0, allow_inf_nan=False)
    cost_of_goods_sold_inr: Optional[float] = Field(..., ge=0, allow_inf_nan=False)
    gross_profit_inr: Optional[float] = Field(..., allow_inf_nan=False)
    net_profit_inr: Optional[float] = Field(..., allow_inf_nan=False)
    profit_status: ProfitStatus
    audit_note: str = Field(..., min_length=1)

    @field_validator(
        "procurement_expenditure_inr",
        "operating_expenses_inr",
        "gross_sales_revenue_inr",
        "cost_of_goods_sold_inr",
        "gross_profit_inr",
        "net_profit_inr",
        mode="before",
    )
    @classmethod
    def reject_boolean_financial_amounts(cls, v: Any) -> Any:
        if isinstance(v, bool):
            raise ValueError("Financial amount cannot be a boolean.")
        return v


# --- 3. Staff Profile Administration ---

class StaffManageRequest(BaseSchema):
    """Owner payload for creating, updating, or deactivating staff administrative profiles."""
    target_user_id: UUID = Field(..., description="UUID of the user in auth.users")
    role: AdminRole = Field(..., description="Target role: owner or staff")
    is_active: bool = Field(True, description="Whether the administrator is active")
    full_name: str = Field(..., min_length=1, max_length=100, description="Full name of staff member")


class StaffManageResponse(BaseSchema):
    status: str
    target_id: str


class AdminProfileResponse(BaseSchema):
    """Staff and administrator profile entity."""
    id: UUID
    role: AdminRole
    full_name: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AdminSessionResponse(BaseSchema):
    """Server-verified current admin session profile returned by GET /admin/me."""
    id: str
    email: Optional[str] = None
    role: AdminRole
    full_name: str
    is_active: bool


# --- 4. Product Management Schemas ---

class AdminProductResponse(BaseSchema):
    """Product entity representation in administrative context."""
    id: str
    category_id: str
    name: str
    description: str
    culinary_use: str
    image_src: Optional[str] = None
    unit_type: UnitType
    default_weight: Optional[float] = None
    is_catch_weight: bool
    pieces_per_unit: Optional[int] = None
    min_order_weight: Optional[float] = None
    max_order_weight: Optional[float] = None
    customizations: Dict[str, Any] = {}
    display_order: int = 0
    is_active: bool = True
    created_at: datetime
    updated_at: datetime


class ProductCreateRequest(BaseSchema):
    """Payload for creating a new catalog product (Owner Only)."""
    id: str = Field(..., min_length=1, max_length=80, pattern=r"^[a-z0-9_-]+$", description="Slug-like product ID")
    category_id: str = Field(..., min_length=1, max_length=50, description="Existing category ID")
    name: str = Field(..., min_length=1, max_length=150, description="Product title")
    description: str = Field(..., min_length=1, description="Detailed product description")
    culinary_use: str = Field(..., min_length=1, description="Culinary instructions and recipe pairing")
    image_src: Optional[str] = Field(None, description="Image asset URI")
    unit_type: UnitType = Field("kg", description="Packaging unit type")
    default_weight: Optional[float] = Field(None, gt=0, description="Physical weight in kg (required if unit_type == 'kg')")
    is_catch_weight: bool = Field(True, description="True for fresh cuts weighed at scale; False for fixed-count packs")
    pieces_per_unit: Optional[int] = Field(None, gt=0, description="Piece count per pack/tray")
    min_order_weight: Optional[float] = Field(None, gt=0, description="Minimum orderable weight")
    max_order_weight: Optional[float] = Field(None, gt=0, description="Maximum orderable weight")
    customizations: Dict[str, Any] = Field(default_factory=dict, description="Allowed cuts and preparation options")
    display_order: int = Field(0, description="Sort order index")
    is_active: bool = Field(True, description="Whether product is active")

    @model_validator(mode="after")
    def validate_packaging_constraints(self) -> "ProductCreateRequest":
        # Catch-weight cuts must be kg; fixed packages must be pack/tray/piece
        if self.is_catch_weight and self.unit_type != "kg":
            raise ValueError("Catch-weight products must have unit_type 'kg'.")
        if not self.is_catch_weight and self.unit_type not in ("pack", "tray", "piece"):
            raise ValueError("Fixed-package products must have unit_type 'pack', 'tray', or 'piece'.")
        
        # default_weight required only for kg
        if self.unit_type == "kg" and self.default_weight is None:
            raise ValueError("default_weight is required when unit_type is 'kg'.")
        if self.unit_type != "kg" and self.default_weight is not None:
            raise ValueError("default_weight must be null when unit_type is not 'kg'.")

        # Order weight bounds
        if self.min_order_weight is not None and self.max_order_weight is not None:
            if self.max_order_weight < self.min_order_weight:
                raise ValueError("max_order_weight cannot be less than min_order_weight.")
        if self.max_order_weight is not None and self.min_order_weight is None:
            raise ValueError("min_order_weight must be specified when max_order_weight is set.")

        return self


class ProductUpdateRequest(BaseSchema):
    """Payload for updating product metadata (Owner Only). Soft modifications."""
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    description: Optional[str] = Field(None, min_length=1)
    culinary_use: Optional[str] = Field(None, min_length=1)
    image_src: Optional[str] = None
    display_order: Optional[int] = None
    customizations: Optional[Dict[str, Any]] = None
    pieces_per_unit: Optional[int] = Field(None, gt=0)
    min_order_weight: Optional[float] = Field(None, gt=0)
    max_order_weight: Optional[float] = Field(None, gt=0)
    is_active: Optional[bool] = None


class ProductStatusUpdateRequest(BaseSchema):
    """Payload for activating or deactivating a product (Soft-delete / Toggle)."""
    is_active: bool = Field(..., description="Target active status")


# --- 5. Category Management Schemas ---

class AdminCategoryResponse(BaseSchema):
    """Category entity representation in administrative context."""
    id: str
    name: str
    tagline: str
    icon_name: str
    display_order: int = 0
    is_active: bool = True
    created_at: datetime
    updated_at: datetime


class CategoryCreateRequest(BaseSchema):
    """Payload for creating a new category (Owner Only)."""
    id: str = Field(..., min_length=1, max_length=50, pattern=r"^[a-z0-9_-]+$", description="Slug-like category ID")
    name: str = Field(..., min_length=1, max_length=100, description="Category display title")
    tagline: str = Field(..., min_length=1, description="Category descriptive tagline")
    icon_name: str = Field("Grid", min_length=1, max_length=50, description="Lucide icon identifier")
    display_order: int = Field(0, description="Sort order index")
    is_active: bool = Field(True, description="Whether category is active")


class CategoryUpdateRequest(BaseSchema):
    """Payload for updating category metadata (Owner Only)."""
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    tagline: Optional[str] = Field(None, min_length=1)
    icon_name: Optional[str] = Field(None, min_length=1, max_length=50)
    display_order: Optional[int] = None
    is_active: Optional[bool] = None


class CategoryStatusUpdateRequest(BaseSchema):
    """Payload for activating or deactivating a category."""
    is_active: bool = Field(..., description="Target active status")


# --- 6. Procurement (Purchase Batches) Schemas ---

class PurchaseBatchResponse(BaseSchema):
    """Purchase batch record representing procurement lot."""
    id: UUID
    batch_date: date
    supplier_name: str
    supplier_invoice_ref: Optional[str] = None
    bird_count: Optional[int] = None
    live_weight_kg: float
    total_purchase_cost: float
    effective_cost_per_kg: Optional[float] = None
    actual_dressed_weight_kg: Optional[float] = None
    recorded_waste_kg: Optional[float] = None
    notes: Optional[str] = None
    created_by: Optional[UUID] = None
    created_at: datetime


class PurchaseBatchCreateRequest(BaseSchema):
    """Payload for recording a raw broiler procurement batch (Owner Only)."""
    batch_date: date = Field(default_factory=date.today, description="Procurement date")
    supplier_name: str = Field(..., min_length=1, max_length=150, description="Poultry farm or vendor name")
    supplier_invoice_ref: Optional[str] = Field(None, max_length=100, description="Invoice or challan reference number")
    bird_count: Optional[int] = Field(None, gt=0, description="Total bird count in lot")
    live_weight_kg: float = Field(..., gt=0, description="Total intake live weight in kilograms")
    total_purchase_cost: float = Field(..., gt=0, description="Total invoice cost in INR")
    actual_dressed_weight_kg: Optional[float] = Field(None, gt=0, description="Dressed meat yield in kilograms")
    recorded_waste_kg: Optional[float] = Field(None, ge=0, description="Recorded processing waste in kilograms")
    notes: Optional[str] = Field(None, max_length=500, description="Procurement batch notes")


# --- 7. Operating Expenses Schemas ---

class OperatingExpenseResponse(BaseSchema):
    """Operating expense record representing store overhead."""
    id: UUID
    expense_date: date
    category: ExpenseCategory
    amount: float
    description: str
    receipt_reference: Optional[str] = None
    logged_by: Optional[UUID] = None
    created_at: datetime


class OperatingExpenseCreateRequest(BaseSchema):
    """Payload for logging store overhead / OPEX (Owner Only)."""
    expense_date: date = Field(default_factory=date.today, description="Expense incurred date")
    category: ExpenseCategory = Field(..., description="OPEX category")
    amount: float = Field(..., gt=0, description="Total expense amount in INR")
    description: str = Field(..., min_length=1, description="Expense description or merchant")
    receipt_reference: Optional[str] = Field(None, max_length=100, description="Receipt or voucher number")
