import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { CartProvider, useCart } from "@/context/CartContext";
import ProductCatalog from "@/components/catalog/ProductCatalog";
import WeightSelector from "@/components/catalog/WeightSelector";
import ProductPlaceholderImage from "@/components/catalog/ProductPlaceholderImage";
import ProductCard from "@/components/catalog/ProductCard";
import ProductDetailsDialog from "@/components/catalog/ProductDetailsDialog";
import { resetBodyScrollLock, getBodyScrollLockCount } from "@/utils/scrollLock";
import { Product } from "@/types/catalog";

// Mock next/image
vi.mock("next/image", () => ({
  __default: vi.fn(),
  default: ({
    src,
    alt,
    className,
  }: {
    src: string;
    alt: string;
    className?: string;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} />
  ),
}));

describe("Phase 3: Product Catalog & Shopping UI", () => {
  beforeEach(() => {
    resetBodyScrollLock();
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
    if (!window.matchMedia) {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    }
  });

  afterEach(() => {
    resetBodyScrollLock();
    vi.clearAllMocks();
  });

  describe("Category-Wise Product Catalog", () => {
    it("renders the 7 planned categories plus All Products filter", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const nav = screen.getByRole("group", { name: /Filter products by category/i });
      expect(within(nav).getByText("All Products")).toBeDefined();
      expect(within(nav).getByText("Curry Cut Chicken")).toBeDefined();
      expect(within(nav).getByText("Boneless Chicken")).toBeDefined();
      expect(within(nav).getByText("Legs & Drumsticks")).toBeDefined();
      expect(within(nav).getByText("Lollipop & Wings")).toBeDefined();
      expect(within(nav).getByText("Whole Dressed Chicken")).toBeDefined();
      expect(within(nav).getByText("Country / Desi Chicken")).toBeDefined();
      expect(within(nav).getByText("Farm Fresh Eggs")).toBeDefined();
    });

    it("filters products correctly when a category is selected", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      expect(screen.getAllByRole("heading", { level: 3 }).length).toBeGreaterThan(5);

      const eggsBtn = screen.getByRole("button", { name: /Farm Fresh Eggs/i });
      await act(async () => {
        fireEvent.click(eggsBtn);
      });

      expect(screen.getByText("Farm Fresh White Eggs (Pack of 12)")).toBeDefined();
      expect(screen.getByText("Farm Fresh Brown Eggs (Tray of 30)")).toBeDefined();
      expect(screen.queryByText("Curry Cut Chicken (Skinless)")).toBeNull();
    });

    it("displays unconfirmed availability badges on unconfirmed product cards", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const badges = screen.getAllByText(/To be confirmed by shop/i);
      expect(badges.length).toBeGreaterThan(0);
    });
  });

  describe("Distinct Availability States (available, unconfirmed, unavailable)", () => {
    const baseProduct: Product = {
      id: "test-item",
      name: "Test Poultry Cut",
      categoryId: "curry-cut",
      categoryName: "Curry Cut Chicken",
      description: "Test description for availability testing.",
      culinaryUse: "Curry",
      imageSrc: null,
      unitType: "kg",
      defaultWeight: 1.0,
      pricePerUnit: null,
      availability: "unconfirmed",
      customizations: {
        supportsPieceSize: true,
        pieceSizes: ["Medium (Standard)"],
      },
    };

    it("handles available state distinctly: displays In Stock and enables ordering", () => {
      const product: Product = { ...baseProduct, availability: "available" };
      const onOpen = vi.fn();
      render(<ProductCard product={product} onOpenDetails={onOpen} />);

      expect(screen.getByText("In Stock")).toBeDefined();
      expect(screen.queryByText(/To be confirmed by shop/i)).toBeNull();
      expect(screen.queryByText(/Currently Unavailable/i)).toBeNull();

      const btn = screen.getByRole("button", { name: /Configure portion and cut options for Test Poultry Cut/i });
      expect(btn.textContent).toContain("Configure Portion");
    });

    it("handles unconfirmed state distinctly: displays To be confirmed by shop", () => {
      const product: Product = { ...baseProduct, availability: "unconfirmed" };
      const onOpen = vi.fn();
      render(<ProductCard product={product} onOpenDetails={onOpen} />);

      expect(screen.getByText("To be confirmed by shop")).toBeDefined();
      expect(screen.queryByText("In Stock")).toBeNull();
      expect(screen.queryByText(/Currently Unavailable/i)).toBeNull();
    });

    it("handles unavailable state distinctly: never labels unavailable products as awaiting confirmation", () => {
      const product: Product = { ...baseProduct, availability: "unavailable" };
      const onOpen = vi.fn();
      render(<ProductCard product={product} onOpenDetails={onOpen} />);

      // MUST display Currently Unavailable
      expect(screen.getByText("Currently Unavailable")).toBeDefined();
      // MUST NEVER display To be confirmed by shop or In Stock
      expect(screen.queryByText(/To be confirmed by shop/i)).toBeNull();
      expect(screen.queryByText("In Stock")).toBeNull();

      const btn = screen.getByRole("button", { name: /Configure portion and cut options for Test Poultry Cut/i });
      expect(btn.textContent).toContain("View Details");
    });

    it("disables Add to Cart button when product is unavailable in ProductDetailsDialog", () => {
      const product: Product = { ...baseProduct, availability: "unavailable" };
      render(
        <CartProvider>
          <ProductDetailsDialog product={product} isOpen={true} onClose={vi.fn()} />
        </CartProvider>
      );

      expect(screen.getByText("Currently Unavailable (Out of Stock)")).toBeDefined();
      expect(screen.queryByText(/Subject to shop confirmation/i)).toBeNull();

      const addBtn = screen.getByRole("button", { name: /Currently Unavailable/i });
      expect(addBtn.hasAttribute("disabled")).toBe(true);
    });
  });

  describe("Product Details & Customization Dialog", () => {
    it("opens accessible product details dialog on Configure Portion click", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });

      await act(async () => {
        fireEvent.click(configureBtn);
      });

      const dialog = screen.getByRole("dialog");
      expect(dialog).toBeDefined();
      expect(dialog.getAttribute("aria-modal")).toBe("true");

      const title = within(dialog).getByRole("heading", { level: 2, name: "Curry Cut Chicken (Skinless)" });
      expect(title).toBeDefined();

      expect(within(dialog).getByText(/Subject to shop confirmation/i)).toBeDefined();
    });

    it("closes dialog when Escape key is pressed", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });

      await act(async () => {
        fireEvent.click(configureBtn);
      });

      expect(screen.getByRole("dialog")).toBeDefined();

      await act(async () => {
        fireEvent.keyDown(window, { key: "Escape" });
      });

      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("renders relevant customization options only where supported and non-conflicting", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      // 1. Curry Cut Skinless: must NOT allow Skin On
      const skinlessBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      await act(async () => {
        fireEvent.click(skinlessBtn);
      });
      expect(screen.getByText("Piece Size")).toBeDefined();
      expect(screen.queryByText("Skin Preference")).toBeNull();

      // Close modal
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Close details" }));
      });

      // 2. Open Boneless Breast (supports keema and piece sizing, but not carcass dressing)
      const bonelessBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Boneless Breast Fillet/i,
      });
      await act(async () => {
        fireEvent.click(bonelessBtn);
      });

      expect(screen.getByText("Piece Size")).toBeDefined();
      expect(screen.getByText("Mince / Keema Cut")).toBeDefined();
      expect(screen.queryByText("Whole Bird Dressing Style")).toBeNull();

      // Close modal
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Close details" }));
      });

      // 3. Filter and open Eggs (supports NO meat cuts, piece sizing, or skinning)
      const eggsNavBtn = screen.getByRole("button", { name: /Farm Fresh Eggs/i });
      await act(async () => {
        fireEvent.click(eggsNavBtn);
      });

      const eggsDetailBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Farm Fresh White Eggs/i,
      });
      await act(async () => {
        fireEvent.click(eggsDetailBtn);
      });

      expect(screen.queryByText("Piece Size")).toBeNull();
      expect(screen.queryByText("Skin Preference")).toBeNull();
      expect(screen.queryByText("Mince / Keema Cut")).toBeNull();
      expect(screen.queryByText("Whole Bird Dressing Style")).toBeNull();
    });
  });

  describe("Weight Selector & Validation", () => {
    it("handles preset weight selection and toggles custom mode", async () => {
      const handleWeightChange = vi.fn();
      await act(async () => {
        render(
          <WeightSelector
            unitType="kg"
            selectedWeight={1.0}
            onWeightChange={handleWeightChange}
          />
        );
      });

      const preset500g = screen.getByRole("button", { name: /500 g/i });
      await act(async () => {
        fireEvent.click(preset500g);
      });
      expect(handleWeightChange).toHaveBeenCalledWith(0.5);

      const customBtn = screen.getByRole("button", { name: /Custom/i });
      await act(async () => {
        fireEvent.click(customBtn);
      });

      const input = screen.getByRole("spinbutton");
      expect(input).toBeDefined();
    });

    it("strictly validates custom weight inputs and rejects invalid/zero/negative values", async () => {
      const handleWeightChange = vi.fn();
      const handleValidityChange = vi.fn();
      await act(async () => {
        render(
          <WeightSelector
            unitType="kg"
            selectedWeight={1.0}
            onWeightChange={handleWeightChange}
            onValidityChange={handleValidityChange}
          />
        );
      });

      const customBtn = screen.getByRole("button", { name: /Custom/i });
      await act(async () => {
        fireEvent.click(customBtn);
      });

      const input = screen.getByRole("spinbutton");

      // Enter zero: should show error and reject
      await act(async () => {
        fireEvent.change(input, { target: { value: "0" } });
      });
      expect(screen.getByText("Weight must be greater than zero.")).toBeDefined();
      expect(handleValidityChange).toHaveBeenLastCalledWith(false);

      // Enter negative: should show error
      await act(async () => {
        fireEvent.change(input, { target: { value: "-1.5" } });
      });
      expect(screen.getByText("Weight must be greater than zero.")).toBeDefined();
      expect(handleValidityChange).toHaveBeenLastCalledWith(false);

      // Enter below provisional minimum 0.25 kg
      await act(async () => {
        fireEvent.change(input, { target: { value: "0.1" } });
      });
      expect(screen.getByText(/Minimum selection is 0.25 kg/i)).toBeDefined();
      expect(handleValidityChange).toHaveBeenLastCalledWith(false);

      // Enter exceeding provisional max 50 kg
      await act(async () => {
        fireEvent.change(input, { target: { value: "65" } });
      });
      expect(screen.getByText(/Maximum selection is 50 kg/i)).toBeDefined();
      expect(handleValidityChange).toHaveBeenLastCalledWith(false);

      // Valid value 2.5 kg
      await act(async () => {
        fireEvent.change(input, { target: { value: "2.5" } });
      });
      expect(screen.queryByRole("alert")).toBeNull();
      expect(handleWeightChange).toHaveBeenCalledWith(2.5);
      expect(handleValidityChange).toHaveBeenLastCalledWith(true);
    });

    it("regression test: invalid custom weight input blocks Add to Cart and does not use previous valid weight", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      await act(async () => {
        fireEvent.click(configureBtn);
      });

      const customBtn = screen.getByRole("button", { name: /Custom/i });
      await act(async () => {
        fireEvent.click(customBtn);
      });

      const weightInput = screen.getByRole("spinbutton");

      // Type invalid weight 0.05 (below provisional limit 0.25)
      await act(async () => {
        fireEvent.change(weightInput, { target: { value: "0.05" } });
      });

      expect(screen.getByRole("alert")).toBeDefined();

      const addToCartBtn = screen.getByRole("button", { name: /Add 1 to Cart/i });
      expect(addToCartBtn.hasAttribute("disabled")).toBe(true);

      await act(async () => {
        fireEvent.click(addToCartBtn);
      });

      expect(screen.queryByRole("dialog", { name: /Shopping Cart/i })).toBeNull();
    });
  });

  describe("Cart Accessibility: Focus Containment, Disabled Controls & Escape", () => {
    it("contains keyboard focus within CartDrawer using Tab and Shift+Tab", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      // Add item to cart
      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      await act(async () => {
        fireEvent.click(configureBtn);
      });

      const addToCartBtn = screen.getByRole("button", { name: /Add 1 to Cart/i });
      await act(async () => {
        fireEvent.click(addToCartBtn);
      });

      const cartDrawer = screen.getByRole("dialog", { name: /Shopping Cart/i });
      expect(cartDrawer).toBeDefined();

      // Find all focusable elements inside cart drawer excluding disabled ones
      const focusable = cartDrawer.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href]:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])'
      );
      expect(focusable.length).toBeGreaterThan(1);

      const firstElement = focusable[0];
      const lastElement = focusable[focusable.length - 1];

      // 1. Shift+Tab on first element should wrap to last element
      firstElement.focus();
      expect(document.activeElement).toBe(firstElement);

      fireEvent.keyDown(cartDrawer, { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(lastElement);

      // 2. Tab on last element should wrap to first element
      lastElement.focus();
      expect(document.activeElement).toBe(lastElement);

      fireEvent.keyDown(cartDrawer, { key: "Tab", shiftKey: false });
      expect(document.activeElement).toBe(firstElement);
    });

    it("skips disabled controls in cart focus containment", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      // Add 1 item (quantity: 1)
      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      await act(async () => {
        fireEvent.click(configureBtn);
      });

      const addToCartBtn = screen.getByRole("button", { name: /Add 1 to Cart/i });
      await act(async () => {
        fireEvent.click(addToCartBtn);
      });

      const cartDrawer = screen.getByRole("dialog", { name: /Shopping Cart/i });

      // The decrease quantity button is disabled because quantity is 1
      const decreaseBtn = within(cartDrawer).getByRole("button", {
        name: /Decrease quantity of Curry Cut Chicken/i,
      });
      expect(decreaseBtn.hasAttribute("disabled")).toBe(true);

      // Verify disabled button is NOT included in focusable elements
      const focusable = Array.from(
        cartDrawer.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href]:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])'
        )
      );
      expect(focusable.includes(decreaseBtn)).toBe(false);
    });

    it("closes CartDrawer when Escape key is pressed", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      // Open empty cart
      const viewCartBtn = screen.getByRole("button", { name: /Open shopping cart with 0 items/i });
      await act(async () => {
        fireEvent.click(viewCartBtn);
      });

      expect(screen.getByRole("dialog", { name: /Shopping Cart/i })).toBeDefined();

      // Press Escape
      await act(async () => {
        fireEvent.keyDown(window, { key: "Escape" });
      });

      expect(screen.queryByRole("dialog", { name: /Shopping Cart/i })).toBeNull();
    });

    it("focus restoration: restores focus to persistent View Cart trigger when opened from dialog and closed", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const viewCartTrigger = document.getElementById("view-cart-trigger");
      expect(viewCartTrigger).toBeDefined();

      // 1. Open dialog from product card
      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      await act(async () => {
        fireEvent.click(configureBtn);
      });

      // 2. Click Add to Cart inside dialog
      const addToCartBtn = screen.getByRole("button", { name: /Add 1 to Cart/i });
      await act(async () => {
        fireEvent.click(addToCartBtn);
      });

      // 3. Wait for ProductDetailsDialog to complete its 400ms close timeout and unmount
      await act(async () => {
        await new Promise((r) => setTimeout(r, 450));
      });

      // At this point, the dialog's Add to Cart button is UNMOUNTED from the DOM
      expect(screen.queryByRole("button", { name: /Add 1 to Cart/i })).toBeNull();

      // Cart drawer is open
      const cartDrawer = screen.getByRole("dialog", { name: /Shopping Cart/i });
      expect(cartDrawer).toBeDefined();

      // 4. Close the cart drawer
      const closeCartBtn = within(cartDrawer).getByRole("button", { name: /Close cart/i });
      await act(async () => {
        fireEvent.click(closeCartBtn);
      });

      // 5. Focus MUST be safely restored to the persistent View Cart trigger, NOT lost or on unmounted element!
      expect(document.activeElement).toBe(viewCartTrigger);
    });
  });

  describe("Cart Functionality, Integrity & Accessibility", () => {
    it("adds item to cart with selected options, preserves categoryId, and maintains pricing integrity", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      await act(async () => {
        fireEvent.click(configureBtn);
      });

      const addToCartBtn = screen.getByRole("button", { name: /Add 1 to Cart/i });
      await act(async () => {
        fireEvent.click(addToCartBtn);
      });

      const cartDrawer = screen.getByRole("dialog", { name: /Shopping Cart/i });
      expect(cartDrawer).toBeDefined();

      expect(within(cartDrawer).getByText("Curry Cut Chicken (Skinless)")).toBeDefined();
      expect(within(cartDrawer).getByText(/Local selection tool/i)).toBeDefined();

      expect(within(cartDrawer).getAllByText(/Price to be confirmed/i).length).toBeGreaterThanOrEqual(1);
      expect(within(cartDrawer).getByText(/To be confirmed by shop/i)).toBeDefined();
    });

    it("removes an item using the trash button", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      await act(async () => {
        fireEvent.click(configureBtn);
      });

      const addToCartBtn = screen.getByRole("button", { name: /Add 1 to Cart/i });
      await act(async () => {
        fireEvent.click(addToCartBtn);
      });

      const cartDrawer = screen.getByRole("dialog", { name: /Shopping Cart/i });

      const removeBtn = within(cartDrawer).getByRole("button", {
        name: /Remove Curry Cut Chicken \(Skinless\) from cart/i,
      });
      await act(async () => {
        fireEvent.click(removeBtn);
      });

      expect(within(cartDrawer).getByText("Your cart is empty")).toBeDefined();
    });

    it("updates quantity, and clears the cart", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      await act(async () => {
        fireEvent.click(configureBtn);
      });

      const addToCartBtn = screen.getByRole("button", { name: /Add 1 to Cart/i });
      await act(async () => {
        fireEvent.click(addToCartBtn);
      });

      const cartDrawer = screen.getByRole("dialog", { name: /Shopping Cart/i });

      const incBtn = within(cartDrawer).getByRole("button", {
        name: /Increase quantity of Curry Cut Chicken/i,
      });
      await act(async () => {
        fireEvent.click(incBtn);
      });

      expect(within(cartDrawer).getAllByText("2").length).toBe(2);

      const clearBtn = within(cartDrawer).getByRole("button", { name: /Clear Cart/i });
      await act(async () => {
        fireEvent.click(clearBtn);
      });

      expect(within(cartDrawer).getByText("Your cart is empty")).toBeDefined();
    });

    it("coordinates shared body-scroll lock across dialog and drawer", async () => {
      await act(async () => {
        render(
          <CartProvider>
            <ProductCatalog />
          </CartProvider>
        );
      });

      expect(getBodyScrollLockCount()).toBe(0);

      const configureBtn = screen.getByRole("button", {
        name: /Configure portion and cut options for Curry Cut Chicken \(Skinless\)/i,
      });
      configureBtn.focus();

      await act(async () => {
        fireEvent.click(configureBtn);
      });

      expect(getBodyScrollLockCount()).toBe(1);
      expect(document.body.style.overflow).toBe("hidden");

      const addToCartBtn = screen.getByRole("button", { name: /Add 1 to Cart/i });
      await act(async () => {
        fireEvent.click(addToCartBtn);
      });

      await act(async () => {
        await new Promise((r) => setTimeout(r, 450));
      });

      // Product dialog has closed, but Cart is still open:
      // Verifies: Closing the product dialog must not unlock body scrolling while the cart remains open.
      expect(getBodyScrollLockCount()).toBe(1);
      expect(document.body.style.overflow).toBe("hidden");

      const closeCartBtn = screen.getByRole("button", { name: /Close cart/i });
      await act(async () => {
        fireEvent.click(closeCartBtn);
      });

      expect(getBodyScrollLockCount()).toBe(0);
      expect(document.body.style.overflow).toBe("");
    });

    it("renders category-specific icon and non-meat representation for eggs in ProductPlaceholderImage", () => {
      // Eggs: must display "Table Eggs" and NOT "Custom Butcher Cut"
      const { container: eggsContainer } = render(
        <ProductPlaceholderImage categoryId="eggs" productName="Test Eggs" />
      );
      expect(eggsContainer.querySelector("svg")).toBeDefined();
      expect(screen.getByText("Table Eggs")).toBeDefined();
      expect(screen.queryByText("Custom Butcher Cut")).toBeNull();

      // Wings
      const { container: wingsContainer } = render(
        <ProductPlaceholderImage categoryId="lollipop-wings" productName="Test Wings" />
      );
      expect(wingsContainer.querySelector("svg")).toBeDefined();
      expect(screen.getByText("Portioned Cut")).toBeDefined();

      // Country Chicken
      const { container: desiContainer } = render(
        <ProductPlaceholderImage categoryId="country-chicken" productName="Desi Chicken" />
      );
      expect(desiContainer.querySelector("svg")).toBeDefined();
    });

    it("correctly calculates confirmed price subtotal when prices are confirmed, and leaves subtotal null when unconfirmed", () => {
      function CartTestHarness() {
        const { addItem, subtotal, isPricingConfirmed } = useCart();
        return (
          <div>
            <span data-testid="confirmed">{isPricingConfirmed ? "yes" : "no"}</span>
            <span data-testid="subtotal">{subtotal === null ? "null" : subtotal.toString()}</span>
            <button
              onClick={() =>
                addItem({
                  productId: "test-confirmed",
                  productName: "Test Confirmed Product",
                  categoryId: "curry-cut",
                  categoryName: "Curry Cut",
                  imageSrc: null,
                  weightAmount: 2.0,
                  unitType: "kg",
                  quantity: 3,
                  customizations: {},
                  pricePerUnit: 250,
                })
              }
            >
              Add Confirmed
            </button>
            <button
              onClick={() =>
                addItem({
                  productId: "test-unconfirmed",
                  productName: "Test Unconfirmed Product",
                  categoryId: "curry-cut",
                  categoryName: "Curry Cut",
                  imageSrc: null,
                  weightAmount: 1.0,
                  unitType: "kg",
                  quantity: 1,
                  customizations: {},
                  pricePerUnit: null,
                })
              }
            >
              Add Unconfirmed
            </button>
          </div>
        );
      }

      render(
        <CartProvider>
          <CartTestHarness />
        </CartProvider>
      );

      // Initially empty: confirmed false, subtotal 0
      expect(screen.getByTestId("subtotal").textContent).toBe("0");

      // Add item with confirmed price 250/kg, weight 2.0 kg, quantity 3 = ₹1500
      fireEvent.click(screen.getByText("Add Confirmed"));
      expect(screen.getByTestId("confirmed").textContent).toBe("yes");
      expect(screen.getByTestId("subtotal").textContent).toBe("1500");

      // Add item with unconfirmed price: subtotal MUST become null!
      fireEvent.click(screen.getByText("Add Unconfirmed"));
      expect(screen.getByTestId("confirmed").textContent).toBe("no");
      expect(screen.getByTestId("subtotal").textContent).toBe("null");
    });
  });
});
