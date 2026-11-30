"""
Catalog Service Layer.
Enforces read-only PostgREST access strictly through public.public_catalog_items
using create_public_client() and SUPABASE_PUBLISHABLE_KEY.
Zero secret key usage, zero direct base table access, zero price/availability history queries.
"""
from typing import Any, Dict, List, Optional
import json
import logging
import httpx
from fastapi import HTTPException, status

from app.core.config import settings
from app.core.database import create_public_client
from app.models.schemas.catalog import (
    CatalogResponse,
    CategoryResponse,
    CustomizationCapabilitiesSchema,
    PriceResponse,
    ProductResponse,
)

logger = logging.getLogger(__name__)

# Verified 7 Canonical Categories Metadata (Synchronized with Phase 3 & Database Seed)
CANONICAL_CATEGORIES_METADATA: List[Dict[str, Any]] = [
    {
        "id": "curry-cut",
        "name": "Curry Cut Chicken",
        "tagline": "Portioned bone-in pieces for homestyle gravies and curries",
        "icon_name": "Utensils",
        "display_order": 1,
    },
    {
        "id": "boneless",
        "name": "Boneless Chicken",
        "tagline": "Tender breast meat, tikka cubes, and freshly minced keema",
        "icon_name": "Sparkles",
        "display_order": 2,
    },
    {
        "id": "legs-drumsticks",
        "name": "Legs & Drumsticks",
        "tagline": "Juicy bone-in dark meat cuts for biryanis, roasts, and grills",
        "icon_name": "Flame",
        "display_order": 3,
    },
    {
        "id": "lollipop-wings",
        "name": "Lollipop & Wings",
        "tagline": "Specialty cut wings and party lollipops ready for cooking",
        "icon_name": "Feather",
        "display_order": 4,
    },
    {
        "id": "whole-chicken",
        "name": "Whole Dressed Chicken",
        "tagline": "Clean dressed whole carcass for roasting or custom cutting",
        "icon_name": "Layers",
        "display_order": 5,
    },
    {
        "id": "country-chicken",
        "name": "Country / Desi Chicken",
        "tagline": "Traditional chicken cuts with firm texture suited for slow cooking",
        "icon_name": "Flame",
        "display_order": 6,
    },
    {
        "id": "eggs",
        "name": "Farm Fresh Eggs",
        "tagline": "Table eggs in convenient packs and trays",
        "icon_name": "Egg",
        "display_order": 7,
    },
]

CANONICAL_CATEGORIES_BY_ID = {c["id"]: c for c in CANONICAL_CATEGORIES_METADATA}

# Verified 12 Seed Products for Gated Dev Fallback
CANONICAL_SEED_PRODUCTS: List[Dict[str, Any]] = [
    {
        "product_id": "curry-cut-skinless",
        "category_id": "curry-cut",
        "category_name": "Curry Cut Chicken",
        "product_name": "Curry Cut Chicken (Skinless)",
        "description": "Bone-in chicken cut into even pieces without skin. Balanced mix of breast, leg, and back portions for rich curries.",
        "culinary_use": "Home Chicken Curry, Tariwala Chicken, Korma, Handi",
        "image_src": "/assets/images/diced-cubes.jpg",
        "unit_type": "kg",
        "default_weight": 1.0,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 1,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": True,
            "pieceSizes": ["Small (Curry)", "Medium (Standard)", "Large (Biryani)"],
            "supportsSkinOption": False,
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "curry-cut-with-skin",
        "category_id": "curry-cut",
        "category_name": "Curry Cut Chicken",
        "product_name": "Curry Cut Chicken (With Skin)",
        "description": "Traditional bone-in chicken cut with skin intact, helping retain juiciness and natural poultry fat during slow braising.",
        "culinary_use": "Slow-Cooked Stews, Traditional Village Curries, Broths",
        "image_src": "/assets/images/diced-cubes.jpg",
        "unit_type": "kg",
        "default_weight": 1.0,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 2,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": True,
            "pieceSizes": ["Small (Curry)", "Medium (Standard)", "Large (Biryani)"],
            "supportsSkinOption": False,
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "boneless-breast-fillet",
        "category_id": "boneless",
        "category_name": "Boneless Chicken",
        "product_name": "Boneless Breast Fillet",
        "description": "Lean, skinless, and trimmed chicken breast fillets with exceptionally high protein and minimal intramuscular fat.",
        "culinary_use": "Pan-Seared Cutlets, Meal Prep, Salads, Stir-Fries",
        "image_src": "/assets/images/breast-fillet.jpg",
        "unit_type": "kg",
        "default_weight": 0.5,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 3,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": False,
            "supportsSkinOption": False,
            "supportsKeema": True,
            "keemaOptions": ["Regular Cut (Not Minced)", "Fine Keema (Minced)", "Coarse Keema"],
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "boneless-cubes-tikka",
        "category_id": "boneless",
        "category_name": "Boneless Chicken",
        "product_name": "Boneless Diced Cubes (Tikka Cut)",
        "description": "Hand-diced boneless pieces uniformly cut for skewering, marinating, and rapid even cooking without drying out.",
        "culinary_use": "Chicken Tikka, Kebabs, Tandoori Skewers, Chili Chicken",
        "image_src": "/assets/images/diced-cubes.jpg",
        "unit_type": "kg",
        "default_weight": 0.5,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 4,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": True,
            "pieceSizes": ["Small (Curry)", "Medium (Standard)", "Large (Biryani)"],
            "supportsSkinOption": False,
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "chicken-drumsticks",
        "category_id": "legs-drumsticks",
        "category_name": "Legs & Drumsticks",
        "product_name": "Chicken Drumsticks",
        "description": "Tender lower leg portions packed with succulent dark meat that stays moist and flavorful through frying or roasting.",
        "culinary_use": "Tandoori Tangdi, Fried Chicken, Slow-Cooked Curries, Barbecue",
        "image_src": "/assets/images/drumsticks.jpg",
        "unit_type": "kg",
        "default_weight": 1.0,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 5,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": False,
            "supportsSkinOption": True,
            "skinOptions": ["Skin Off", "Skin On"],
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "whole-leg-quarters",
        "category_id": "legs-drumsticks",
        "category_name": "Legs & Drumsticks",
        "product_name": "Whole Leg Quarters",
        "description": "Substantial cut combining drumstick and juicy thigh in one intact piece. Rich bone marrow and deep poultry flavor.",
        "culinary_use": "Chicken Biryani, Braised Roast, Oven-Baked Chicken",
        "image_src": "/assets/images/whole-chicken.jpg",
        "unit_type": "kg",
        "default_weight": 1.0,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 6,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": False,
            "supportsSkinOption": True,
            "skinOptions": ["Skin Off", "Skin On"],
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "chicken-lollipop",
        "category_id": "lollipop-wings",
        "category_name": "Lollipop & Wings",
        "product_name": "Chicken Lollipop (Cut & Frenched)",
        "description": "Expertly frenched chicken winglets with meat pushed cleanly to the tip to expose a clean bone handle for party appetizers.",
        "culinary_use": "Indo-Chinese Chicken Lollipop, Deep-Fried Wings, Schezwan Toss",
        "image_src": "/assets/images/drumsticks.jpg",
        "unit_type": "kg",
        "default_weight": 0.5,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 7,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": False,
            "supportsSkinOption": False,
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "chicken-wings",
        "category_id": "lollipop-wings",
        "category_name": "Lollipop & Wings",
        "product_name": "Chicken Wings (Drumettes & Flats)",
        "description": "Whole three-joint and two-joint wing portions with skin intact for achieving crispy exterior skin under intense heat.",
        "culinary_use": "Barbecue Glazed Wings, Crispy Fried Wings, Buffalo Wings",
        "image_src": "/assets/images/drumsticks.jpg",
        "unit_type": "kg",
        "default_weight": 0.5,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 8,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": False,
            "supportsSkinOption": False,
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "whole-dressed-chicken",
        "category_id": "whole-chicken",
        "category_name": "Whole Dressed Chicken",
        "product_name": "Whole Dressed Chicken",
        "description": "Complete bird expertly dressed, eviscerated, and cleaned with neck and wingtips intact. Ideal for festive feasts.",
        "culinary_use": "Sunday Whole Roast, Rotisserie, Tandoori Whole Murg, Soup Stock",
        "image_src": "/assets/images/whole-chicken.jpg",
        "unit_type": "kg",
        "default_weight": 1.2,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 9,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": False,
            "supportsSkinOption": True,
            "skinOptions": ["Skin Off", "Skin On"],
            "supportsKeema": False,
            "supportsCleaningStyle": True,
            "cleaningOptions": [
                "Standard Dressing",
                "Standard Whole Bird Dressing",
                "Cut into Halves",
                "Portioned into 4 Quarters",
            ],
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "country-desi-chicken",
        "category_id": "country-chicken",
        "category_name": "Country / Desi Chicken",
        "product_name": "Country / Desi Chicken (Nati Koli)",
        "description": "Free-foraging indigenous country breed known for muscular meat, darker marrow, and deeply concentrated chicken flavor.",
        "culinary_use": "Traditional Nati Style Saaru, Country Broth, Village Pepper Fry",
        "image_src": "/assets/images/whole-chicken.jpg",
        "unit_type": "kg",
        "default_weight": 1.0,
        "is_catch_weight": True,
        "pieces_per_unit": None,
        "display_order": 10,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "kg",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": True,
            "pieceSizes": ["Small (Curry)", "Medium (Standard)", "Large (Biryani)"],
            "supportsSkinOption": True,
            "skinOptions": ["Skin Off", "Skin On"],
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "farm-fresh-brown-eggs",
        "category_id": "eggs",
        "category_name": "Farm Fresh Eggs",
        "product_name": "Farm Fresh Brown Eggs",
        "description": "Farm-sourced brown table eggs with wholesome golden yolks, cleaned and securely packaged.",
        "culinary_use": "Boiled Eggs, Omelettes, Egg Curry, Baking, Scrambled Eggs",
        "image_src": "/assets/images/eggs-tray.jpg",
        "unit_type": "tray",
        "default_weight": None,
        "is_catch_weight": False,
        "pieces_per_unit": None,
        "display_order": 11,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "tray",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": False,
            "supportsSkinOption": False,
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
    {
        "product_id": "farm-fresh-white-eggs",
        "category_id": "eggs",
        "category_name": "Farm Fresh Eggs",
        "product_name": "Farm Fresh White Eggs",
        "description": "Graded white table eggs with clean shells, providing consistent baking texture and daily protein.",
        "culinary_use": "Breakfast Scramble, Bhurji, Half Fry, Souffles, Cakes",
        "image_src": "/assets/images/eggs-tray.jpg",
        "unit_type": "pack",
        "default_weight": None,
        "is_catch_weight": False,
        "pieces_per_unit": None,
        "display_order": 12,
        "price_per_unit": None,
        "currency": "INR",
        "pricing_unit": "pack",
        "availability_status": "unconfirmed",
        "customizations": {
            "supportsPieceSize": False,
            "supportsSkinOption": False,
            "supportsKeema": False,
            "customNotesAllowed": True,
        },
    },
]


def _map_row_to_product(row: Dict[str, Any]) -> ProductResponse:
    """Safely transforms a public.public_catalog_items database row into ProductResponse."""
    customizations_raw = row.get("customizations") or {}
    if isinstance(customizations_raw, str):
        try:
            customizations_raw = json.loads(customizations_raw)
        except Exception:
            customizations_raw = {}

    customizations = CustomizationCapabilitiesSchema.model_validate(customizations_raw)

    return ProductResponse(
        id=str(row["product_id"]),
        category_id=str(row["category_id"]),
        category_name=str(row["category_name"]),
        name=str(row["product_name"]),
        description=str(row.get("description") or ""),
        culinary_use=str(row.get("culinary_use") or ""),
        image_src=row.get("image_src"),
        unit_type=row.get("unit_type", "kg"),
        default_weight=float(row["default_weight"]) if row.get("default_weight") is not None else None,
        is_catch_weight=bool(row.get("is_catch_weight", True)),
        pieces_per_unit=int(row["pieces_per_unit"]) if row.get("pieces_per_unit") is not None else None,
        display_order=int(row["display_order"]) if row.get("display_order") is not None else None,
        price_per_unit=float(row["price_per_unit"]) if row.get("price_per_unit") is not None else None,
        currency=str(row.get("currency") or "INR"),
        pricing_unit=row.get("pricing_unit"),
        availability=row.get("availability_status") or "unconfirmed",
        customizations=customizations,
    )


def _extract_categories_from_rows(rows: List[Dict[str, Any]]) -> List[CategoryResponse]:
    """Extracts unique, ordered categories from catalog item rows and canonical metadata."""
    seen: Dict[str, CategoryResponse] = {}
    for r in rows:
        cat_id = r.get("category_id")
        if not cat_id or cat_id in seen:
            continue
        fallback_meta = CANONICAL_CATEGORIES_BY_ID.get(cat_id, {})
        tagline = r.get("category_tagline") or fallback_meta.get("tagline") or f"Fresh {r.get('category_name', '')}"
        icon_name = r.get("category_icon_name") or fallback_meta.get("icon_name") or "Grid"
        display_order = r.get("category_display_order") or fallback_meta.get("display_order") or 99
        seen[cat_id] = CategoryResponse(
            id=cat_id,
            name=r.get("category_name") or fallback_meta.get("name") or cat_id,
            tagline=tagline,
            icon_name=icon_name,
            display_order=int(display_order),
        )

    # If rows did not contain categories, populate from canonical list
    if not seen:
        return [CategoryResponse.model_validate(c) for c in CANONICAL_CATEGORIES_METADATA]

    return sorted(seen.values(), key=lambda c: (c.display_order, c.id))


class CatalogService:
    """
    Dedicated PostgREST client service for public catalog querying.
    Strictly queries public.public_catalog_items using publishable key.
    """

    def __init__(self, http_client: Optional[httpx.AsyncClient] = None):
        self._custom_client = http_client

    def _should_use_dev_fallback(self) -> bool:
        """Determines if the dev-only mock catalog fallback is allowed and active."""
        return (
            settings.ENABLE_DEV_CATALOG_FALLBACK
            and settings.ENV in ("development", "test")
        )

    async def _fetch_from_database(
        self,
        category_id: Optional[str] = None,
        product_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """Queries public.public_catalog_items via PostgREST with strict timeout and error gating."""
        params: Dict[str, str] = {
            "select": "*",
            "order": "display_order.asc,product_id.asc",
        }
        if category_id:
            params["category_id"] = f"eq.{category_id}"
        if product_id:
            params["product_id"] = f"eq.{product_id}"

        # If a custom client is provided (e.g. for testing with mock transport), execute directly
        if self._custom_client:
            try:
                response = await self._custom_client.get("/rest/v1/public_catalog_items", params=params)
                if response.status_code != 200:
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail="Database query failed. Please try again shortly."
                    )
                return response.json()
            except httpx.TimeoutException:
                logger.warning("Database request timed out after %ss", settings.DATABASE_TIMEOUT_SECONDS)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Database service timed out. Please try again shortly."
                )
            except HTTPException:
                raise
            except Exception as exc:
                logger.error("Database connection error: %s", str(exc))
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Database service temporarily unavailable. Please try again shortly."
                )

        # Standard client: check if running against placeholder Supabase URL in local development
        if settings.SUPABASE_URL == "https://your-project.supabase.co":
            if self._should_use_dev_fallback():
                return self._filter_seed_data(category_id=category_id, product_id=product_id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service unavailable: Supabase endpoint unconfigured."
            )

        try:
            async with create_public_client() as client:
                response = await client.get("/rest/v1/public_catalog_items", params=params)
                if response.status_code != 200:
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail="Database query failed. Please try again shortly."
                    )
                return response.json()

        except httpx.TimeoutException:
            logger.warning("Database request timed out after %ss", settings.DATABASE_TIMEOUT_SECONDS)
            if self._should_use_dev_fallback():
                return self._filter_seed_data(category_id=category_id, product_id=product_id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service timed out. Please try again shortly."
            )
        except HTTPException:
            raise
        except Exception as exc:
            logger.error("Database connection error: %s", str(exc))
            if self._should_use_dev_fallback():
                return self._filter_seed_data(category_id=category_id, product_id=product_id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service temporarily unavailable. Please try again shortly."
            )

    def _filter_seed_data(
        self,
        category_id: Optional[str] = None,
        product_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """Filters deterministic seed data for dev fallback."""
        results = CANONICAL_SEED_PRODUCTS
        if category_id:
            results = [p for p in results if p.get("category_id") == category_id]
        if product_id:
            results = [p for p in results if p.get("product_id") == product_id]
        return results

    async def get_catalog(self) -> CatalogResponse:
        """Retrieves complete public catalog with categories and active products."""
        rows = await self._fetch_from_database()
        categories = _extract_categories_from_rows(rows)
        products = [_map_row_to_product(r) for r in rows]
        return CatalogResponse(categories=categories, products=products)

    async def get_categories(self) -> List[CategoryResponse]:
        """Retrieves list of active categories ordered by display_order."""
        rows = await self._fetch_from_database()
        return _extract_categories_from_rows(rows)

    async def get_products(self, category_id: Optional[str] = None) -> List[ProductResponse]:
        """Retrieves active products, optionally filtered by category_id."""
        rows = await self._fetch_from_database(category_id=category_id)
        return [_map_row_to_product(r) for r in rows]

    async def get_product_by_id(self, product_id: str) -> ProductResponse:
        """Retrieves single active product by ID; raises HTTP 404 if not found."""
        rows = await self._fetch_from_database(product_id=product_id)
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product '{product_id}' not found or currently unavailable."
            )
        return _map_row_to_product(rows[0])

    async def get_product_price(self, product_id: str) -> PriceResponse:
        """
        Retrieves current price and availability status for a product.
        Preserves unconfirmed (null) pricing integrity; never falls back to estimated prices.
        """
        rows = await self._fetch_from_database(product_id=product_id)
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product '{product_id}' not found or currently unavailable."
            )
        row = rows[0]
        price_val = float(row["price_per_unit"]) if row.get("price_per_unit") is not None else None
        avail = row.get("availability_status") or "unconfirmed"
        return PriceResponse(
            product_id=str(row["product_id"]),
            price_per_unit=price_val,
            currency=str(row.get("currency") or "INR"),
            pricing_unit=row.get("pricing_unit"),
            availability=avail,
        )


_catalog_service_instance = CatalogService()


def get_catalog_service() -> CatalogService:
    """Dependency provider returning singleton CatalogService."""
    return _catalog_service_instance
