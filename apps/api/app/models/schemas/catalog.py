"""
Pydantic v2 Data Transfer Objects (DTOs) and Validation Schemas.
Synchronized 1:1 with PostgreSQL domain models and TypeScript contracts in apps/web/src/types/catalog.ts.
"""
from typing import Any, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

UnitType = Literal["kg", "pack", "tray", "piece"]
AvailabilityStatus = Literal["available", "unconfirmed", "unavailable"]
AdminRole = Literal["owner", "staff"]

PieceSizeOption = Literal["Small (Curry)", "Medium (Standard)", "Large (Biryani)"]
SkinOption = Literal["Skin Off", "Skin On"]
KeemaOption = Literal["Regular Cut (Not Minced)", "Fine Keema (Minced)", "Coarse Keema"]
CleaningOption = Literal[
    "Standard Dressing",
    "Standard Whole Bird Dressing",
    "Cut into Halves",
    "Portioned into 4 Quarters"
]


class BaseSchema(BaseModel):
    """Base schema enforcing camelCase alias serialization and strict typing."""
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class CustomizationCapabilitiesSchema(BaseSchema):
    supports_piece_size: bool = False
    piece_sizes: List[str] = Field(default_factory=list)
    supports_skin_option: bool = False
    skin_options: List[str] = Field(default_factory=list)
    supports_keema: bool = False
    keema_options: List[str] = Field(default_factory=list)
    supports_cleaning_style: bool = False
    cleaning_options: List[str] = Field(default_factory=list)
    custom_notes_allowed: bool = True


class CategoryResponse(BaseSchema):
    id: str
    name: str
    tagline: str
    icon_name: str
    display_order: int


class ProductResponse(BaseSchema):
    id: str
    category_id: str
    category_name: str
    name: str
    description: str
    culinary_use: str
    image_src: Optional[str] = None
    unit_type: UnitType
    default_weight: Optional[float] = None
    is_catch_weight: bool = True
    pieces_per_unit: Optional[int] = None
    display_order: Optional[int] = None
    price_per_unit: Optional[float] = None
    currency: str = "INR"
    pricing_unit: Optional[UnitType] = None
    availability: AvailabilityStatus = "unconfirmed"
    customizations: CustomizationCapabilitiesSchema


class CatalogResponse(BaseSchema):
    categories: List[CategoryResponse]
    products: List[ProductResponse]


class PriceResponse(BaseSchema):
    product_id: str
    price_per_unit: Optional[float] = None
    currency: str = "INR"
    pricing_unit: Optional[UnitType] = None
    availability: AvailabilityStatus = "unconfirmed"

    @model_validator(mode="before")
    @classmethod
    def populate_availability(cls, data: Any) -> Any:
        if isinstance(data, dict):
            status = data.get("availability") or data.get("availability_status") or "unconfirmed"
            data["availability"] = status
        elif hasattr(data, "__dict__"):
            status = getattr(data, "availability", None) or getattr(data, "availability_status", None) or "unconfirmed"
            setattr(data, "availability", status)
        return data


class PricePublishRequest(BaseSchema):
    product_id: str
    pricing_unit: UnitType
    new_price: Optional[float] = Field(None, ge=0)
    currency: str = "INR"
    reason: Optional[str] = None


class AvailabilityPublishRequest(BaseSchema):
    product_id: str
    new_status: AvailabilityStatus
    internal_notes: Optional[str] = None
    reason_code: Optional[str] = None


class CartItemAdapter(BaseSchema):
    """Validates compatibility with frontend shopping cart selections."""
    product_id: str
    weight_amount: float = Field(..., gt=0)
    unit_type: UnitType
    quantity: int = Field(..., ge=1)
    price_per_unit: Optional[float] = None

    def calculate_item_total(self) -> Optional[float]:
        """Calculates item subtotal; returns None if price is unconfirmed."""
        if self.price_per_unit is None:
            return None
        return round(self.price_per_unit * self.weight_amount * self.quantity, 2)
