import {
  CategoryId,
  Category,
  Product,
  UnitType,
  CustomizationCapabilities,
} from "@/types/catalog";
import { CATEGORIES as FALLBACK_CATEGORIES, PRODUCTS as FALLBACK_PRODUCTS } from "@/data/products";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface BackendCategory {
  id: string;
  name: string;
  tagline: string;
  iconName: string;
  displayOrder: number;
}

export interface BackendProduct {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string;
  culinaryUse: string;
  imageSrc: string | null;
  unitType: UnitType;
  defaultWeight: number | null;
  isCatchWeight: boolean;
  piecesPerUnit: number | null;
  displayOrder?: number | null;
  pricePerUnit: number | null;
  currency: string;
  pricingUnit?: UnitType | null;
  availability: "available" | "unconfirmed" | "unavailable";
  customizations: CustomizationCapabilities;
}

export interface BackendCatalogResponse {
  categories: BackendCategory[];
  products: BackendProduct[];
}

export interface BackendPriceResponse {
  productId: string;
  pricePerUnit: number | null;
  currency: string;
  pricingUnit?: UnitType | null;
  availability: "available" | "unconfirmed" | "unavailable";
}

const VALID_ICONS = new Set([
  "Flame",
  "Utensils",
  "Sparkles",
  "Layers",
  "Feather",
  "Egg",
  "Grid",
]);

/**
 * Adapts backend category DTO to frontend domain Category model.
 */
export function adaptCategory(bc: BackendCategory): Category {
  const icon = VALID_ICONS.has(bc.iconName)
    ? (bc.iconName as Category["iconName"])
    : "Sparkles";

  return {
    id: bc.id as CategoryId,
    name: bc.name,
    tagline: bc.tagline,
    iconName: icon,
  };
}

/**
 * Adapts backend product DTO to frontend domain Product model.
 * Preserves nullable physical packaging weight (e.g. null for egg cartons/trays).
 * Strictly preserves null price when today's intraday rate is unconfirmed.
 */
export function adaptProduct(bp: BackendProduct): Product {
  return {
    id: bp.id,
    name: bp.name,
    categoryId: bp.categoryId as CategoryId,
    categoryName: bp.categoryName,
    description: bp.description,
    culinaryUse: bp.culinaryUse,
    imageSrc: bp.imageSrc,
    unitType: bp.unitType,
    defaultWeight: bp.defaultWeight ?? null,
    pricePerUnit: bp.pricePerUnit,
    availability: bp.availability || "unconfirmed",
    customizations: {
      supportsPieceSize: bp.customizations?.supportsPieceSize ?? false,
      pieceSizes: bp.customizations?.pieceSizes ?? [],
      supportsSkinOption: bp.customizations?.supportsSkinOption ?? false,
      skinOptions: bp.customizations?.skinOptions ?? [],
      supportsKeema: bp.customizations?.supportsKeema ?? false,
      keemaOptions: bp.customizations?.keemaOptions ?? [],
      supportsCleaningStyle: bp.customizations?.supportsCleaningStyle ?? false,
      cleaningOptions: bp.customizations?.cleaningOptions ?? [],
      customNotesAllowed: bp.customizations?.customNotesAllowed ?? true,
    },
  };
}

/**
 * Fetches public catalog from FastAPI /api/v1/catalog endpoint.
 * Returns adapted live data. If offline or request fails, callers can
 * smoothly fallback to static seed data without crashing.
 */
export async function fetchCatalog(): Promise<{
  categories: Category[];
  products: Product[];
  isLive: boolean;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/catalog`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`API returned HTTP ${res.status}`);
    }

    const data: BackendCatalogResponse = await res.json();
    const adaptedProducts = data.products.map(adaptProduct);

    // Ensure the synthetic "all" category is present at index 0 for category filter
    const adaptedCategories = data.categories.map(adaptCategory);
    const hasAll = adaptedCategories.some((c) => c.id === "all");
    const categories = hasAll
      ? adaptedCategories
      : [
          {
            id: "all" as CategoryId,
            name: "All Products",
            tagline: "Explore our full range of fresh poultry and cut varieties",
            iconName: "Grid" as const,
          },
          ...adaptedCategories,
        ];

    return {
      categories,
      products: adaptedProducts,
      isLive: true,
    };
  } catch (error) {
    // Return approved Phase 3 static fallback data
    return {
      categories: FALLBACK_CATEGORIES,
      products: FALLBACK_PRODUCTS,
      isLive: false,
    };
  }
}

/**
 * Fetches categories list.
 */
export async function fetchCategories(): Promise<Category[]> {
  const result = await fetchCatalog();
  return result.categories;
}

/**
 * Fetches products list, optionally filtered by category.
 */
export async function fetchProducts(categoryId?: string): Promise<Product[]> {
  try {
    const url = categoryId
      ? `${API_BASE_URL}/api/v1/catalog/products?category=${encodeURIComponent(categoryId)}`
      : `${API_BASE_URL}/api/v1/catalog/products`;

    const res = await fetch(url, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: BackendProduct[] = await res.json();
    return data.map(adaptProduct);
  } catch {
    if (categoryId && categoryId !== "all") {
      return FALLBACK_PRODUCTS.filter((p) => p.categoryId === categoryId);
    }
    return FALLBACK_PRODUCTS;
  }
}

/**
 * Fetches single product details by product ID.
 */
export async function fetchProduct(productId: string): Promise<Product | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/catalog/products/${encodeURIComponent(productId)}`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: BackendProduct = await res.json();
    return adaptProduct(data);
  } catch {
    return FALLBACK_PRODUCTS.find((p) => p.id === productId) || null;
  }
}

/**
 * Fetches current dynamic price and availability status for a product.
 */
export async function fetchProductPrice(productId: string): Promise<BackendPriceResponse | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/catalog/products/${encodeURIComponent(productId)}/price`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    const fallback = FALLBACK_PRODUCTS.find((p) => p.id === productId);
    if (!fallback) return null;
    return {
      productId,
      pricePerUnit: fallback.pricePerUnit,
      currency: "INR",
      pricingUnit: fallback.unitType,
      availability: fallback.availability,
    };
  }
}

export const catalogApi = {
  fetchCatalog,
  fetchCategories,
  fetchProducts,
  fetchProduct,
  fetchProductPrice,
  adaptProduct,
  adaptCategory,
};
