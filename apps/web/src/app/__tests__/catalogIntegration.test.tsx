import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, act, waitFor, within } from "@testing-library/react";
import { CartProvider } from "@/context/CartContext";
import ProductCatalog from "@/components/catalog/ProductCatalog";
import ProductCard from "@/components/catalog/ProductCard";
import ProductDetailsDialog from "@/components/catalog/ProductDetailsDialog";
import {
  adaptProduct,
  adaptCategory,
  fetchCatalog,
  fetchProductPrice,
  BackendProduct,
  BackendCategory,
} from "@/services/catalogApi";
import { Product } from "@/types/catalog";

// Mock next/image
vi.mock("next/image", () => ({
  __default: vi.fn(),
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} />
  ),
}));

describe("Phase 4 Step 4.6: Frontend Customer Catalog Integration", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("Backend DTO Adaptation & Type Safety", () => {
    it("preserves null defaultWeight for discrete packaging (eggs)", () => {
      const backendEgg: BackendProduct = {
        id: "farm-fresh-brown-eggs",
        categoryId: "eggs",
        categoryName: "Farm Fresh Eggs",
        name: "Farm Fresh Brown Eggs (Tray of 30)",
        description: "Table brown eggs",
        culinaryUse: "Breakfast",
        imageSrc: null,
        unitType: "tray",
        defaultWeight: null,
        isCatchWeight: false,
        piecesPerUnit: 30,
        pricePerUnit: null,
        currency: "INR",
        availability: "unconfirmed",
        customizations: {
          supportsPieceSize: false,
          pieceSizes: [],
          supportsSkinOption: false,
          skinOptions: [],
          supportsKeema: false,
          keemaOptions: [],
          supportsCleaningStyle: false,
          cleaningOptions: [],
          customNotesAllowed: false,
        },
      };

      const adapted = adaptProduct(backendEgg);
      expect(adapted.defaultWeight).toBeNull();
      expect(adapted.unitType).toBe("tray");
      expect(adapted.pricePerUnit).toBeNull();
      expect(adapted.availability).toBe("unconfirmed");
    });

    it("preserves confirmed prices and catch-weight values for chicken cuts", () => {
      const backendChicken: BackendProduct = {
        id: "curry-cut-skinless",
        categoryId: "curry-cut",
        categoryName: "Curry Cut Chicken",
        name: "Curry Cut Chicken (Skinless)",
        description: "Even pieces",
        culinaryUse: "Curry",
        imageSrc: "/assets/images/diced-cubes.jpg",
        unitType: "kg",
        defaultWeight: 1.0,
        isCatchWeight: true,
        piecesPerUnit: null,
        pricePerUnit: 240.0,
        currency: "INR",
        availability: "available",
        customizations: {
          supportsPieceSize: true,
          pieceSizes: ["Small (Curry)", "Medium (Standard)", "Large (Biryani)"],
          supportsSkinOption: false,
          skinOptions: [],
          supportsKeema: false,
          keemaOptions: [],
          supportsCleaningStyle: false,
          cleaningOptions: [],
          customNotesAllowed: true,
        },
      };

      const adapted = adaptProduct(backendChicken);
      expect(adapted.defaultWeight).toBe(1.0);
      expect(adapted.pricePerUnit).toBe(240.0);
      expect(adapted.availability).toBe("available");
      expect(adapted.customizations.supportsPieceSize).toBe(true);
    });

    it("adapts categories and applies fallback for unknown icon names", () => {
      const backendCat: BackendCategory = {
        id: "special-cuts",
        name: "Special Cuts",
        tagline: "Custom butchered delicacies",
        iconName: "UnknownIcon",
        displayOrder: 1,
      };

      const adapted = adaptCategory(backendCat);
      expect(adapted.id).toBe("special-cuts");
      expect(adapted.name).toBe("Special Cuts");
      expect(adapted.iconName).toBe("Sparkles"); // safe fallback
    });
  });

  describe("API Client & Fallback Resilience", () => {
    it("returns adapted products when FastAPI endpoint succeeds", async () => {
      const mockBackendData = {
        categories: [
          {
            id: "curry-cut",
            name: "Curry Cut Chicken",
            tagline: "Portioned cuts",
            iconName: "Utensils",
            displayOrder: 1,
          },
        ],
        products: [
          {
            id: "curry-cut-skinless",
            categoryId: "curry-cut",
            categoryName: "Curry Cut Chicken",
            name: "Curry Cut Chicken (Skinless)",
            description: "Fresh cuts",
            culinaryUse: "Curry",
            imageSrc: null,
            unitType: "kg",
            defaultWeight: 1.0,
            isCatchWeight: true,
            piecesPerUnit: null,
            pricePerUnit: 250.0,
            currency: "INR",
            availability: "available",
            customizations: {
              supportsPieceSize: true,
              pieceSizes: ["Medium (Standard)"],
              supportsSkinOption: false,
              skinOptions: [],
              supportsKeema: false,
              keemaOptions: [],
              supportsCleaningStyle: false,
              cleaningOptions: [],
              customNotesAllowed: true,
            },
          },
        ],
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockBackendData,
      } as Response);

      const result = await fetchCatalog();
      expect(result.isLive).toBe(true);
      expect(result.products).toHaveLength(1);
      expect(result.products[0].pricePerUnit).toBe(250.0);
      expect(result.categories.some((c) => c.id === "all")).toBe(true);
    });

    it("smoothly falls back to static seed data when API returns 500 error", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      } as Response);

      const result = await fetchCatalog();
      expect(result.isLive).toBe(false);
      expect(result.products.length).toBeGreaterThan(5);
      expect(result.categories.length).toBeGreaterThan(5);
    });

    it("smoothly falls back to static seed data when network throws", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("Network connection refused"));

      const result = await fetchCatalog();
      expect(result.isLive).toBe(false);
      expect(result.products.length).toBeGreaterThan(5);
    });

    it("fetches single product price and availability", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          productId: "curry-cut-skinless",
          pricePerUnit: 245.0,
          currency: "INR",
          pricingUnit: "kg",
          availability: "available",
        }),
      } as Response);

      const price = await fetchProductPrice("curry-cut-skinless");
      expect(price?.pricePerUnit).toBe(245.0);
      expect(price?.availability).toBe("available");
    });
  });

  describe("Customer UI Integration & State Handling", () => {
    it("renders live market rates badge when API is active", async () => {
      const mockBackendData = {
        categories: [
          {
            id: "curry-cut",
            name: "Curry Cut Chicken",
            tagline: "Portioned cuts",
            iconName: "Utensils",
            displayOrder: 1,
          },
        ],
        products: [
          {
            id: "curry-cut-skinless",
            categoryId: "curry-cut",
            categoryName: "Curry Cut Chicken",
            name: "Curry Cut Chicken (Skinless)",
            description: "Fresh cuts",
            culinaryUse: "Curry",
            imageSrc: null,
            unitType: "kg",
            defaultWeight: 1.0,
            isCatchWeight: true,
            piecesPerUnit: null,
            pricePerUnit: 250.0,
            currency: "INR",
            availability: "available",
            customizations: {},
          },
        ],
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockBackendData,
      } as Response);

      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      await waitFor(() => {
        expect(screen.getByText(/Live Market Rates & Stock/i)).toBeDefined();
      });
    });

    it("displays In Stock badge and confirmed price on live available product card", () => {
      const product: Product = {
        id: "curry-cut-skinless",
        categoryId: "curry-cut",
        categoryName: "Curry Cut Chicken",
        name: "Curry Cut Chicken (Skinless)",
        description: "Fresh cuts",
        culinaryUse: "Curry",
        imageSrc: null,
        unitType: "kg",
        defaultWeight: 1.0,
        pricePerUnit: 240,
        availability: "available",
        customizations: {},
      };

      render(<ProductCard product={product} onOpenDetails={vi.fn()} />);

      expect(screen.getByText("In Stock")).toBeDefined();
      expect(screen.getByText("₹240")).toBeDefined();
      expect(screen.getByText("/kg")).toBeDefined();
    });

    it("displays Currently Unavailable on out-of-stock product card and disables adding in details dialog", () => {
      const product: Product = {
        id: "farm-fresh-brown-eggs",
        categoryId: "eggs",
        categoryName: "Farm Fresh Eggs",
        name: "Farm Fresh Brown Eggs (Tray of 30)",
        description: "Fresh eggs",
        culinaryUse: "Breakfast",
        imageSrc: null,
        unitType: "tray",
        defaultWeight: null,
        pricePerUnit: 210,
        availability: "unavailable",
        customizations: {},
      };

      const { rerender } = render(<ProductCard product={product} onOpenDetails={vi.fn()} />);
      expect(screen.getByText("Currently Unavailable")).toBeDefined();

      rerender(
        <CartProvider>
          <ProductDetailsDialog product={product} isOpen={true} onClose={vi.fn()} />
        </CartProvider>
      );

      expect(screen.getByText("Currently Unavailable (Out of Stock)")).toBeDefined();
      const addBtn = screen.getByRole("button", { name: /Currently Unavailable/i });
      expect(addBtn).toBeDefined();
      expect(addBtn.hasAttribute("disabled")).toBe(true);
    });

    it("correctly handles null defaultWeight in ProductDetailsDialog without NaN", () => {
      const eggProduct: Product = {
        id: "farm-fresh-white-eggs",
        categoryId: "eggs",
        categoryName: "Farm Fresh Eggs",
        name: "Farm Fresh White Eggs (Pack of 12)",
        description: "Table eggs",
        culinaryUse: "Breakfast",
        imageSrc: null,
        unitType: "pack",
        defaultWeight: null,
        pricePerUnit: 90,
        availability: "available",
        customizations: {},
      };

      render(
        <CartProvider>
          <ProductDetailsDialog product={eggProduct} isOpen={true} onClose={vi.fn()} />
        </CartProvider>
      );

      // Should default discrete unit portion to 1 pack, not NaN
      expect(screen.getByText("1 pack")).toBeDefined();
      expect(screen.queryByText(/NaN/i)).toBeNull();
    });
  });
});
