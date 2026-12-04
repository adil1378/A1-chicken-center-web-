import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AdminAuthProvider, useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi, ApiError } from "@/services/adminApi";
import { AdminLayoutClient } from "@/components/admin/AdminLayoutClient";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { OwnerGuard } from "@/components/admin/OwnerGuard";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { MetricCard } from "@/components/admin/MetricCard";
import AdminDashboardPage from "@/app/admin/page";
import OperationalReportsPage from "@/app/admin/reports/page";
import PricingManagementPage from "@/app/admin/pricing/page";
import PriceHistoryPage from "@/app/admin/price-history/page";
import AvailabilityManagementPage from "@/app/admin/availability/page";
import AvailabilityHistoryPage from "@/app/admin/availability-history/page";
import ProductsManagementPage from "@/app/admin/products/page";
import CategoriesManagementPage from "@/app/admin/categories/page";
import ProcurementManagementPage from "@/app/admin/procurement/page";
import OperatingExpensesPage from "@/app/admin/expenses/page";
import StaffManagementPage from "@/app/admin/staff/page";
import FinancialAnalyticsPage from "@/app/admin/analytics/page";
import { formatLocalCalendarDate, getLocalMonthToDateRange } from "@/utils/localDate";
import {
  AdminAvailabilityItem,
  AdminCategory,
  AdminPricingItem,
  AdminProduct,
  AdminProfile,
  FinancialAnalyticsReport,
  OperatingExpense,
  OperationalStockReport,
  PriceHistoryItem,
  AvailabilityHistoryItem,
  PurchaseBatch,
} from "@/types/admin";

// Mock next/navigation
const mockPathname = vi.fn().mockReturnValue("/admin");
const mockSearchParams = new URLSearchParams({ product: "curry-cut-skinless" });

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname(),
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
}));

// Controlled test session harness replacing removed demo auth
let activeMockSessionRole: "owner" | "staff" | "inactive" | "none" = "owner";
const mockSupabaseSignOut = vi.fn().mockResolvedValue({ error: null });
const mockSupabaseSignIn = vi.fn();

const TEST_TOKENS = {
  owner: "real-supabase-owner-jwt-fixture",
  staff: "real-supabase-staff-jwt-fixture",
  inactive: "real-supabase-inactive-jwt-fixture",
};

vi.mock("@/lib/supabaseClient", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseBrowserClient: () => ({
    auth: {
      getSession: vi.fn(async () => {
        if (activeMockSessionRole === "none") {
          return { data: { session: null }, error: null };
        }
        return {
          data: {
            session: {
              access_token: TEST_TOKENS[activeMockSessionRole],
              user: { email: `${activeMockSessionRole}@a1chickencenter.in` },
            },
          },
          error: null,
        };
      }),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signInWithPassword: mockSupabaseSignIn,
      signOut: mockSupabaseSignOut,
    },
  }),
}));

function AuthenticatedTestGate({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useAdminAuth();
  if (isLoading || !isAuthenticated) return null;
  return <>{children}</>;
}

function renderAuthenticatedPage(ui: React.ReactNode) {
  return render(
    <AdminAuthProvider>
      <AuthenticatedTestGate>{ui}</AuthenticatedTestGate>
    </AdminAuthProvider>
  );
}

// Mock Data Fixtures
const MOCK_CATEGORIES: AdminCategory[] = [
  {
    id: "fresh-chicken",
    name: "Fresh Chicken",
    tagline: "Daily fresh cuts",
    iconName: "Drumstick",
    displayOrder: 1,
    isActive: true,
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-20T00:00:00Z",
  },
  {
    id: "eggs",
    name: "Farm Eggs",
    tagline: "Farm fresh eggs",
    iconName: "Egg",
    displayOrder: 2,
    isActive: true,
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-20T00:00:00Z",
  },
];

const MOCK_PRODUCTS: AdminProduct[] = [
  {
    id: "curry-cut-skinless",
    categoryId: "fresh-chicken",
    name: "Whole Broiler Chicken (Skin-Off)",
    description: "Tender, hygienic chicken cut for curries.",
    culinaryUse: "Curries & biryanis",
    imageSrc: "/images/products/curry-cut.jpg",
    unitType: "kg",
    defaultWeight: 1.0,
    isCatchWeight: true,
    piecesPerUnit: null,
    minOrderWeight: 0.5,
    maxOrderWeight: 5.0,
    customizations: {},
    displayOrder: 1,
    isActive: true,
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-20T00:00:00Z",
  },
  {
    id: "fresh-farm-eggs-tray-30",
    categoryId: "eggs",
    name: "Fresh Farm Eggs (Tray of 30)",
    description: "Farm fresh table eggs.",
    culinaryUse: "Daily breakfast & baking",
    imageSrc: "/images/products/eggs-tray.jpg",
    unitType: "tray",
    defaultWeight: null,
    isCatchWeight: false,
    piecesPerUnit: 30,
    minOrderWeight: null,
    maxOrderWeight: null,
    customizations: {},
    displayOrder: 2,
    isActive: true,
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-20T00:00:00Z",
  },
];

const MOCK_PRICING_ITEMS: AdminPricingItem[] = [
  {
    productId: "curry-cut-skinless",
    categoryId: "fresh-chicken",
    name: "Whole Broiler Chicken (Skin-Off)",
    unitType: "kg",
    isCatchWeight: true,
    displayOrder: 1,
    isActive: true,
    pricePerUnit: 220,
    currency: "INR",
    pricingUnit: "kg",
    effectiveFrom: "2026-12-04T06:00:00Z",
    reasonForChange: "Morning baseline rate",
    recordedByType: "admin",
    hasCurrentPriceRecord: true,
  },
  {
    productId: "fresh-farm-eggs-tray-30",
    categoryId: "eggs",
    name: "Fresh Farm Eggs (Tray of 30)",
    unitType: "tray",
    isCatchWeight: false,
    displayOrder: 2,
    isActive: true,
    pricePerUnit: null,
    currency: "INR",
    pricingUnit: "tray",
    effectiveFrom: "2026-11-20T00:00:00Z",
    reasonForChange: "Initial catalog seed awaiting daily counter pricing",
    recordedByType: "system",
    hasCurrentPriceRecord: true,
  },
];

const MOCK_AVAILABILITY_ITEMS: AdminAvailabilityItem[] = [
  {
    productId: "curry-cut-skinless",
    categoryId: "fresh-chicken",
    name: "Whole Broiler Chicken (Skin-Off)",
    unitType: "kg",
    isCatchWeight: true,
    displayOrder: 1,
    isActive: true,
    availabilityStatus: "available",
    reasonCode: "IN_STOCK",
    internalNotes: "Fresh intake batch #104",
    effectiveFrom: "2026-12-04T06:30:00Z",
    recordedByType: "admin",
    hasCurrentAvailabilityRecord: true,
  },
  {
    productId: "fresh-farm-eggs-tray-30",
    categoryId: "eggs",
    name: "Fresh Farm Eggs (Tray of 30)",
    unitType: "tray",
    isCatchWeight: false,
    displayOrder: 2,
    isActive: true,
    availabilityStatus: "unconfirmed",
    reasonCode: "INITIAL_CATALOG_SEED",
    internalNotes: "Awaiting counter confirmation",
    effectiveFrom: "2026-11-20T00:00:00Z",
    recordedByType: "system",
    hasCurrentAvailabilityRecord: true,
  },
];

const MOCK_OPERATIONAL_REPORT: OperationalStockReport = {
  timestamp: "2026-11-25T10:00:00Z",
  activeProductsCount: 12,
  inStockCount: 10,
  unconfirmedStockCount: 1,
  unavailableCount: 1,
  pendingPricesCount: 0,
};

const MOCK_FINANCIAL_REPORT: FinancialAnalyticsReport = {
  businessTimezone: "Asia/Kolkata",
  reportingWindow: {
    startDate: "2026-11-01",
    endDate: "2026-11-25",
    days: 25,
  },
  procurementExpenditureInr: 180000,
  operatingExpensesInr: 25000,
  grossSalesRevenueInr: null,
  costOfGoodsSoldInr: null,
  grossProfitInr: null,
  netProfitInr: null,
  profitStatus: "insufficient_data",
  auditNote:
    "Gross/Net profit calculations require Phase 5 verified sales orders and batch slaughter deduction records.",
};

const MOCK_PRICE_HISTORY: PriceHistoryItem[] = [
  {
    id: "price-hist-1",
    productId: "curry-cut-skinless",
    pricingUnit: "kg",
    pricePerUnit: 220,
    currency: "INR",
    reasonForChange: "Morning baseline rate",
    effectiveFrom: "2026-11-25T06:00:00Z",
    effectiveTo: null,
    isCurrent: true,
    recordedByType: "admin_profile",
    updatedBy: "11111111-1111-1111-1111-111111111111",
  },
  {
    id: "price-hist-2",
    productId: "curry-cut-skinless",
    pricingUnit: "kg",
    pricePerUnit: 210,
    currency: "INR",
    reasonForChange: "Previous rate",
    effectiveFrom: "2026-11-24T06:00:00Z",
    effectiveTo: "2026-11-25T06:00:00Z",
    isCurrent: false,
    recordedByType: "admin_profile",
    updatedBy: "11111111-1111-1111-1111-111111111111",
  },
];

const MOCK_AVAILABILITY_HISTORY: AvailabilityHistoryItem[] = [
  {
    id: "avail-hist-1",
    productId: "curry-cut-skinless",
    status: "available",
    reasonCode: "morning_intake",
    internalNotes: "Fresh intake batch #104",
    effectiveFrom: "2026-11-25T06:00:00Z",
    effectiveTo: null,
    isCurrent: true,
    recordedByType: "admin_profile",
    updatedBy: "11111111-1111-1111-1111-111111111111",
  },
];

const MOCK_STAFF_LIST: AdminProfile[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    role: "owner",
    fullName: "Aadil Qureshi",
    isActive: true,
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-20T00:00:00Z",
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    role: "staff",
    fullName: "Asif Bhai",
    isActive: true,
    createdAt: "2026-11-21T00:00:00Z",
    updatedAt: "2026-11-21T00:00:00Z",
  },
];

const MOCK_PURCHASE_BATCHES: PurchaseBatch[] = [
  {
    id: "batch-1",
    batchDate: "2026-11-25",
    supplierName: "Venkateshwara Hatcheries",
    supplierInvoiceRef: "INV-9901",
    birdCount: 150,
    liveWeightKg: 300,
    totalPurchaseCost: 45000,
    effectiveCostPerKg: 150,
    actualDressedWeightKg: 210,
    recordedWasteKg: 90,
    notes: "Healthy morning broilers",
    createdAt: "2026-11-25T06:00:00Z",
  },
];

const MOCK_EXPENSES: OperatingExpense[] = [
  {
    id: "exp-1",
    expenseDate: "2026-11-25",
    category: "ice",
    amount: 450,
    description: "Block ice for daily display chilling",
    receiptReference: "REC-102",
    createdAt: "2026-11-25T07:00:00Z",
  },
];

describe("Phase 4, Step 4.5: Admin Dashboard UI Comprehensive Test Suite", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    activeMockSessionRole = "owner";

    vi.spyOn(adminApi, "getCurrentAdminSession").mockImplementation(async (tok) => {
      if (tok === TEST_TOKENS.owner) {
        return {
          id: "11111111-1111-1111-1111-111111111111",
          email: "owner@a1chickencenter.in",
          role: "owner",
          fullName: "Aadil Qureshi (Store Owner)",
          isActive: true,
        };
      }
      if (tok === TEST_TOKENS.staff) {
        return {
          id: "22222222-2222-2222-2222-222222222222",
          email: "butcher@a1chickencenter.in",
          role: "staff",
          fullName: "Asif Bhai (Operations Staff)",
          isActive: true,
        };
      }
      throw new ApiError("Admin account is inactive or deactivated.", 403);
    });

    // Wire authoritative API mocks
    vi.spyOn(adminApi, "getOperationalReport").mockResolvedValue(MOCK_OPERATIONAL_REPORT);
    vi.spyOn(adminApi, "getFinancialAnalytics").mockResolvedValue(MOCK_FINANCIAL_REPORT);
    vi.spyOn(adminApi, "getProducts").mockResolvedValue(MOCK_PRODUCTS);
    vi.spyOn(adminApi, "getPricingItems").mockResolvedValue(MOCK_PRICING_ITEMS);
    vi.spyOn(adminApi, "getAvailabilityItems").mockResolvedValue(MOCK_AVAILABILITY_ITEMS);
    vi.spyOn(adminApi, "getCategories").mockResolvedValue(MOCK_CATEGORIES);
    vi.spyOn(adminApi, "getPriceHistory").mockResolvedValue(MOCK_PRICE_HISTORY);
    vi.spyOn(adminApi, "getAvailabilityHistory").mockResolvedValue(MOCK_AVAILABILITY_HISTORY);
    vi.spyOn(adminApi, "getStaffList").mockResolvedValue(MOCK_STAFF_LIST);
    vi.spyOn(adminApi, "getPurchaseBatches").mockResolvedValue(MOCK_PURCHASE_BATCHES);
    vi.spyOn(adminApi, "getOperatingExpenses").mockResolvedValue(MOCK_EXPENSES);

    vi.spyOn(adminApi, "publishPrice").mockResolvedValue({
      status: "success",
      priceId: "price-trans-12345",
    });

    vi.spyOn(adminApi, "publishAvailability").mockResolvedValue({
      status: "success",
      logId: "avail-trans-12345",
    });

    vi.spyOn(adminApi, "createProduct").mockResolvedValue({
      ...MOCK_PRODUCTS[0],
      id: "fresh-wings",
      name: "Fresh Chicken Wings",
    });

    vi.spyOn(adminApi, "updateProduct").mockResolvedValue({
      ...MOCK_PRODUCTS[0],
      name: "Updated Product Name",
    });

    vi.spyOn(adminApi, "toggleProductStatus").mockResolvedValue({
      ...MOCK_PRODUCTS[0],
      isActive: false,
    });

    vi.spyOn(adminApi, "createCategory").mockResolvedValue({
      id: "ready-to-cook",
      name: "Ready to Cook",
      tagline: "Marinated cuts",
      iconName: "Flame",
      displayOrder: 3,
      isActive: true,
      createdAt: "2026-11-25T00:00:00Z",
      updatedAt: "2026-11-25T00:00:00Z",
    });

    vi.spyOn(adminApi, "toggleCategoryStatus").mockResolvedValue({
      ...MOCK_CATEGORIES[0],
      isActive: false,
    });

    vi.spyOn(adminApi, "createPurchaseBatch").mockResolvedValue({
      ...MOCK_PURCHASE_BATCHES[0],
      id: "batch-2",
    });

    vi.spyOn(adminApi, "createOperatingExpense").mockResolvedValue({
      ...MOCK_EXPENSES[0],
      id: "exp-2",
    });

    vi.spyOn(adminApi, "manageStaff").mockResolvedValue({
      status: "success",
      targetId: "22222222-2222-2222-2222-222222222222",
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. Reusable Admin Components
  // =========================================================================
  describe("1. Reusable Admin Components", () => {
    it("renders StatusBadge with appropriate styles and icons for all variants", () => {
      const { rerender } = render(<StatusBadge status="available" />);
      expect(screen.getByText(/available/i)).toBeDefined();

      rerender(<StatusBadge status="unavailable" />);
      expect(screen.getByText(/unavailable/i)).toBeDefined();

      rerender(<StatusBadge status="unconfirmed" />);
      expect(screen.getByText(/unconfirmed/i)).toBeDefined();

      rerender(<StatusBadge status="active" />);
      expect(screen.getByText(/active/i)).toBeDefined();

      rerender(<StatusBadge status="inactive" />);
      expect(screen.getByText(/inactive/i)).toBeDefined();

      rerender(<StatusBadge status="owner" />);
      expect(screen.getByText(/owner/i)).toBeDefined();

      rerender(<StatusBadge status="staff" />);
      expect(screen.getByText(/staff/i)).toBeDefined();
    });

    it("renders MetricCard with title, value, subtitle and handles loading/error states", () => {
      const onRetry = vi.fn();
      const { rerender } = render(
        <MetricCard
          title="Daily Sales"
          value="₹45,000"
          subtitle="Updated 5m ago"
        />
      );
      expect(screen.getByText("Daily Sales")).toBeDefined();
      expect(screen.getByText("₹45,000")).toBeDefined();
      expect(screen.getByText("Updated 5m ago")).toBeDefined();

      // Loading state
      rerender(<MetricCard title="Daily Sales" value="0" isLoading={true} />);
      expect(document.querySelector(".animate-pulse")).toBeDefined();

      // Error state with retry callback
      rerender(<MetricCard title="Daily Sales" value="0" error="Network timeout" onRetry={onRetry} />);
      expect(screen.getByText("Network timeout")).toBeDefined();
      const retryBtn = screen.getByText("Retry Loading");
      fireEvent.click(retryBtn);
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it("OwnerGuard permits rendering for owner role", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <OwnerGuard featureTitle="Financial Reports">
            <div data-testid="protected-content">Secret Owner Data</div>
          </OwnerGuard>
        </AdminAuthProvider>
      );
      await waitFor(() => {
        expect(screen.getByTestId("protected-content")).toBeDefined();
      });
      expect(screen.queryByText("Store Owner Privilege Required")).toBeNull();
    });

    it("OwnerGuard blocks rendering and displays access denied for staff role without demo switch", async () => {
      activeMockSessionRole = "staff";
      render(
        <AdminAuthProvider>
          <OwnerGuard featureTitle="Financial Reports">
            <div data-testid="protected-content">Secret Owner Data</div>
          </OwnerGuard>
        </AdminAuthProvider>
      );
      await waitFor(() => {
        expect(screen.getByText("Store Owner Privilege Required")).toBeDefined();
      });
      expect(screen.queryByTestId("protected-content")).toBeNull();
      expect(screen.getByText("Return to Overview")).toBeDefined();
      expect(screen.queryByText(/Switch to Owner Session/i)).toBeNull();
    });
  });

  // =========================================================================
  // 2. Admin Layout, Navigation & Role Segregation
  // =========================================================================
  describe("2. Admin Layout, Navigation & Role Segregation", () => {
    it("renders real login form when user session is missing or inactive (no demo bypass)", async () => {
      activeMockSessionRole = "inactive";
      render(
        <AdminAuthProvider>
          <AdminLayoutClient>
            <div>Admin Dashboard Body</div>
          </AdminLayoutClient>
        </AdminAuthProvider>
      );
      await waitFor(() => {
        expect(screen.getByText("Administrative Sign In")).toBeDefined();
      });
      expect(screen.getByLabelText("Email Address")).toBeDefined();
      expect(screen.getByLabelText("Password")).toBeDefined();
      expect(screen.getByRole("button", { name: "Sign In" })).toBeDefined();
      expect(screen.queryByText("Enter as Store Owner")).toBeNull();
      expect(screen.queryByText("Enter as Operations Staff")).toBeNull();
      expect(screen.queryByText("Admin Dashboard Body")).toBeNull();
    });

    it("renders sidebar with Staff permitted views only when role is staff", async () => {
      activeMockSessionRole = "staff";
      render(
        <AdminAuthProvider>
          <AdminSidebar />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Overview")).toBeDefined();
      });

      // Staff-permitted links should exist
      expect(screen.getByText("Pricing")).toBeDefined();
      expect(screen.getByText("Availability")).toBeDefined();
      expect(screen.getByText("Price History")).toBeDefined();
      expect(screen.getByText("Availability History")).toBeDefined();
      expect(screen.getByText("Operational Reports")).toBeDefined();

      // Owner-only links and Role Simulator MUST NOT exist for staff
      expect(screen.queryByText("Products")).toBeNull();
      expect(screen.queryByText("Categories")).toBeNull();
      expect(screen.queryByText("Procurement")).toBeNull();
      expect(screen.queryByText("Expenses")).toBeNull();
      expect(screen.queryByText("Staff Management")).toBeNull();
      expect(screen.queryByText("Financial Analytics")).toBeNull();
      expect(screen.queryByText(/Role Simulator/i)).toBeNull();
    });

    it("renders sidebar with ALL 12 views when role is owner", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <AdminSidebar />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Products")).toBeDefined();
      });

      // Both operational and owner views should exist
      expect(screen.getByText("Overview")).toBeDefined();
      expect(screen.getByText("Pricing")).toBeDefined();
      expect(screen.getByText("Availability")).toBeDefined();
      expect(screen.getByText("Price History")).toBeDefined();
      expect(screen.getByText("Availability History")).toBeDefined();
      expect(screen.getByText("Operational Reports")).toBeDefined();
      expect(screen.getByText("Categories")).toBeDefined();
      expect(screen.getByText("Procurement")).toBeDefined();
      expect(screen.getByText("Expenses")).toBeDefined();
      expect(screen.getByText("Staff Management")).toBeDefined();
      expect(screen.getByText("Financial Analytics")).toBeDefined();
    });

    it("renders AdminHeader with brand identity, user role badge, and profile info", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <AdminHeader onMenuToggle={vi.fn()} isMobileMenuOpen={false} />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Aadil Qureshi (Store Owner)")).toBeDefined();
      });
      expect(screen.getByText("A1 CHICKEN CENTER")).toBeDefined();
      expect(screen.getAllByText(/owner/i).length).toBeGreaterThan(0);
    });

    it("signs out cleanly via Supabase auth and removes demo role simulator from sidebar", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <AdminSidebar />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Products")).toBeDefined();
      });
      expect(screen.queryByText(/Role Simulator/i)).toBeNull();

      const signOutBtn = screen.getByTitle("Sign out");
      fireEvent.click(signOutBtn);

      await waitFor(() => {
        expect(mockSupabaseSignOut).toHaveBeenCalledTimes(1);
      });
    });
  });

  // =========================================================================
  // 3. Dashboard Overview Page (/admin)
  // =========================================================================
  describe("3. Dashboard Overview (/admin)", () => {
    it("renders operational KPIs and Owner financial metrics when logged in as Owner", async () => {
      activeMockSessionRole = "owner";
      renderAuthenticatedPage(<AdminDashboardPage />);

      await waitFor(() => {
        expect(screen.getByText("Store Operations Overview")).toBeDefined();
        expect(screen.getByText("Broiler Procurement")).toBeDefined();
      });

      // Operational KPIs
      expect(screen.getByText("Active Products")).toBeDefined();
      expect(screen.getByText("In-Stock & Ready")).toBeDefined();
      expect(screen.getByText("Unconfirmed Stock")).toBeDefined();
      expect(screen.getByText("Pending Prices")).toBeDefined();

      // Owner Financial Cards (strictly separated; unmeasured P&L shows Insufficient Data)
      expect(screen.getByText("Commercial Financial Analytics (Owner Only)")).toBeDefined();
      expect(screen.getByText("Broiler Procurement")).toBeDefined();
      expect(screen.getByText("Operating Expenses")).toBeDefined();
      expect(screen.getByText("Net Profit Status")).toBeDefined();
      expect(screen.getByText("Insufficient Data")).toBeDefined();
      expect(screen.queryByText("Total Expenditure")).toBeNull();
    });

    it("hides financial summary cards when logged in as Staff", async () => {
      activeMockSessionRole = "staff";
      renderAuthenticatedPage(<AdminDashboardPage />);

      await waitFor(() => {
        expect(screen.getByText("Store Operations Overview")).toBeDefined();
        expect(screen.getByText("Active Products")).toBeDefined();
      });

      // Operational KPIs exist
      expect(screen.getByText("Active Products")).toBeDefined();

      // Financial metrics MUST NOT be present
      expect(screen.queryByText("Commercial Financial Analytics (Owner Only)")).toBeNull();
      expect(screen.queryByText("Net Profit Status")).toBeNull();
    });

    it("does not substitute ₹0 or show a success badge when financial analytics is unavailable", async () => {
      activeMockSessionRole = "owner";
      vi.spyOn(adminApi, "getFinancialAnalytics").mockRejectedValueOnce(new Error("RPC error"));

      renderAuthenticatedPage(<AdminDashboardPage />);

      await waitFor(() => {
        expect(screen.getByText("Broiler Procurement")).toBeDefined();
        expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
      });

      expect(screen.queryByText("₹0")).toBeNull();
      expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);

      // Pending badge MUST use warning styling (amber), never success styling (emerald)
      const pendingBadge = screen.getByText("Pending");
      expect(pendingBadge.className).toContain("bg-amber-50");
      expect(pendingBadge.className).toContain("text-amber-700");
      expect(pendingBadge.className).not.toContain("bg-emerald-50");
      expect(pendingBadge.className).not.toContain("text-emerald-700");
    });

    it("shows warning badge (not success) when netProfitInr is explicitly null", async () => {
      activeMockSessionRole = "owner";
      renderAuthenticatedPage(<AdminDashboardPage />);

      await waitFor(() => {
        expect(screen.getByText("insufficient data")).toBeDefined();
      });

      const statusBadge = screen.getByText("insufficient data");
      expect(statusBadge.className).toContain("bg-amber-50");
      expect(statusBadge.className).not.toContain("bg-emerald-50");
    });

    it("handles operational report fetch error gracefully with retry trigger", async () => {
      vi.spyOn(adminApi, "getOperationalReport").mockRejectedValueOnce(new Error("Database connection refused"));

      renderAuthenticatedPage(<AdminDashboardPage />);

      await waitFor(() => {
        expect(screen.getByText("Database connection refused")).toBeDefined();
      });

      const retryBtn = screen.getByText("Retry");
      fireEvent.click(retryBtn);

      await waitFor(() => {
        expect(adminApi.getOperationalReport).toHaveBeenCalled();
      });
    });
  });

  // =========================================================================
  // 4. Operational Reports Page (/admin/reports)
  // =========================================================================
  describe("4. Operational Reports (/admin/reports)", () => {
    it("renders operational readiness progress bar and category breakdown", async () => {
      render(
        <AdminAuthProvider>
          <OperationalReportsPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Operational Stock & Readiness Report")).toBeDefined();
      });

      expect(screen.getByText("Inventory Availability Ratio")).toBeDefined();
      expect(screen.getByText("Pricing Confirmation Ratio")).toBeDefined();
      expect(screen.getByText("Active Cuts")).toBeDefined();
      expect(screen.getByText("In Stock")).toBeDefined();
    });
  });

  // =========================================================================
  // 5. Intraday Pricing Management (/admin/pricing)
  // =========================================================================
  describe("5. Intraday Pricing Management (/admin/pricing)", () => {
    it("renders product pricing cards and opens modal to publish updated price", async () => {
      renderAuthenticatedPage(<PricingManagementPage />);

      await waitFor(() => {
        expect(screen.getByText("Intraday Pricing Management")).toBeDefined();
        expect(screen.getByText("Whole Broiler Chicken (Skin-Off)")).toBeDefined();
      });

      // Displays real DB-backed pricing & unconfirmed state (never hardcoded "Active" or ₹0)
      expect(screen.getByText(/₹220\.00/)).toBeDefined();
      expect(screen.getByText("Confirmed")).toBeDefined();
      expect(screen.getByText("Unconfirmed (NULL)")).toBeDefined();
      expect(screen.getByText("Unconfirmed")).toBeDefined();
      expect(screen.queryByText("₹0.00")).toBeNull();

      // Click Update Price on first product
      const updateButtons = screen.getAllByText("Update Price");
      fireEvent.click(updateButtons[0]);

      // Modal opens
      expect(screen.getByText(/Publish Price: Whole Broiler Chicken/i)).toBeDefined();

      // Enter new price
      const priceInput = screen.getByPlaceholderText("e.g. 260.00");
      fireEvent.change(priceInput, { target: { value: "235" } });

      const reasonInput = screen.getByPlaceholderText(/Morning broiler market rate update/i);
      fireEvent.change(reasonInput, { target: { value: "Wholesale mandi rate adjustment" } });

      // Submit
      const publishBtn = screen.getByText("Publish Transition");
      fireEvent.click(publishBtn);

      await waitFor(() => {
        expect(adminApi.publishPrice).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            productId: "curry-cut-skinless",
            newPrice: 235,
            reason: "Wholesale mandi rate adjustment",
          })
        );
      });
    });

    it("allows publishing a NULL price when market price toggle is checked", async () => {
      renderAuthenticatedPage(<PricingManagementPage />);

      await waitFor(() => {
        expect(screen.getByText("Whole Broiler Chicken (Skin-Off)")).toBeDefined();
      });

      const updateButtons = screen.getAllByText("Update Price");
      fireEvent.click(updateButtons[0]);

      // Check NULL price toggle
      const nullToggle = screen.getByRole("checkbox");
      fireEvent.click(nullToggle);

      // Submit
      const publishBtn = screen.getByText("Publish Transition");
      fireEvent.click(publishBtn);

      await waitFor(() => {
        expect(adminApi.publishPrice).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            productId: "curry-cut-skinless",
            newPrice: null,
          })
        );
      });
    });

    it("rejects negative price submissions", async () => {
      renderAuthenticatedPage(<PricingManagementPage />);

      await waitFor(() => {
        expect(screen.getByText("Whole Broiler Chicken (Skin-Off)")).toBeDefined();
      });

      const updateButtons = screen.getAllByText("Update Price");
      fireEvent.click(updateButtons[0]);

      const priceInput = screen.getByPlaceholderText("e.g. 260.00");
      fireEvent.change(priceInput, { target: { value: "-50" } });

      const form = priceInput.closest("form")!;
      fireEvent.submit(form);

      await waitFor(() => {
        expect(screen.getByText("Please enter a valid non-negative price.")).toBeDefined();
        expect(adminApi.publishPrice).not.toHaveBeenCalled();
      });
    });

    it("renders missing price record, loading, empty, error/retry states, and allows Staff access", async () => {
      activeMockSessionRole = "staff";
      vi.spyOn(adminApi, "getPricingItems")
        .mockRejectedValueOnce(new Error("Pricing RPC unavailable"))
        .mockResolvedValueOnce([
          {
            productId: "new-unseeded-cut",
            categoryId: "fresh-chicken",
            name: "Unseeded New Cut",
            unitType: "kg",
            isCatchWeight: true,
            displayOrder: 3,
            isActive: false,
            pricePerUnit: null,
            currency: null,
            pricingUnit: null,
            effectiveFrom: null,
            reasonForChange: null,
            hasCurrentPriceRecord: false,
          },
        ])
        .mockResolvedValueOnce([]);

      renderAuthenticatedPage(<PricingManagementPage />);

      await waitFor(() => {
        expect(screen.getByText("Pricing RPC unavailable")).toBeDefined();
      });
      expect(adminApi.getProducts).not.toHaveBeenCalled();

      // Trigger retry -> deferred promise lets us observe explicit loading state before resolution
      let resolveRetry!: (rows: AdminPricingItem[]) => void;
      vi.spyOn(adminApi, "getPricingItems").mockImplementationOnce(
        () =>
          new Promise<AdminPricingItem[]>((resolve) => {
            resolveRetry = resolve;
          })
      );

      fireEvent.click(screen.getByText("Retry"));
      await waitFor(() => {
        expect(screen.getByText("Loading products and pricing records...")).toBeDefined();
      });

      resolveRetry([
        {
          productId: "new-unseeded-cut",
          categoryId: "fresh-chicken",
          name: "Unseeded New Cut",
          unitType: "kg",
          isCatchWeight: true,
          displayOrder: 3,
          isActive: false,
          pricePerUnit: null,
          currency: null,
          pricingUnit: null,
          effectiveFrom: null,
          reasonForChange: null,
          hasCurrentPriceRecord: false,
        },
      ]);

      await waitFor(() => {
        expect(screen.getByText("No Price Record")).toBeDefined();
        expect(screen.getByText("Not Set")).toBeDefined();
        expect(screen.getByText("Inactive")).toBeDefined();
      });

      // Refresh into empty DB response
      vi.spyOn(adminApi, "getPricingItems").mockResolvedValueOnce([]);
      fireEvent.click(screen.getByText("Refresh"));
      await waitFor(() => {
        expect(screen.getByText("No pricing records returned by the server.")).toBeDefined();
      });
    });
  });

  // =========================================================================
  // 6. Price History Audit Logs (/admin/price-history)
  // =========================================================================
  describe("6. Price History Audit Logs (/admin/price-history)", () => {
    it("renders SCD Type-2 price audit logs with effective from/to dates", async () => {
      render(
        <AdminAuthProvider>
          <PriceHistoryPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("SCD Type-2 Price History Audit")).toBeDefined();
      });

      // Shows price history records
      await waitFor(() => {
        expect(screen.getByText(/₹220.00/i)).toBeDefined();
        expect(screen.getByText("Morning baseline rate")).toBeDefined();
        expect(screen.getByText(/₹210.00/i)).toBeDefined();
        expect(screen.getByText("Previous rate")).toBeDefined();
      });
    });
  });

  // =========================================================================
  // 7. Live Availability Management (/admin/availability)
  // =========================================================================
  describe("7. Live Availability Management (/admin/availability)", () => {
    it("renders products and allows updating stock status with reason code and notes", async () => {
      renderAuthenticatedPage(<AvailabilityManagementPage />);

      await waitFor(() => {
        expect(screen.getByText("Intraday Stock Availability")).toBeDefined();
        expect(screen.getByText("Whole Broiler Chicken (Skin-Off)")).toBeDefined();
      });

      // Renders real availability states from API (never hardcoded Available for all rows)
      expect(screen.getByText("Available")).toBeDefined();
      expect(screen.getByText("Unconfirmed")).toBeDefined();
      expect(screen.getByText(/Fresh intake batch #104/i)).toBeDefined();

      // Click Update Stock
      const updateButtons = screen.getAllByText("Update Stock");
      fireEvent.click(updateButtons[0]);

      expect(screen.getByText(/Update Stock: Whole Broiler Chicken/i)).toBeDefined();

      // Starts on existing applicable reason ('IN_STOCK' for 'available')
      const reasonSelect = screen.getByLabelText(/Structured Reason Code/i) as HTMLSelectElement;
      expect(reasonSelect.value).toBe("IN_STOCK");

      // Changing to 'unavailable' clears incompatible 'IN_STOCK' reason code
      const outOfStockBtn = screen.getByRole("button", { name: /Out of Stock/i });
      fireEvent.click(outOfStockBtn);
      expect(reasonSelect.value).toBe("");

      // Operator explicitly selects 'OUT_OF_STOCK'
      fireEvent.change(reasonSelect, { target: { value: "OUT_OF_STOCK" } });

      // Enter butcher note
      const notesInput = screen.getByPlaceholderText(/15 kg dressed ready on counter/i);
      fireEvent.change(notesInput, { target: { value: "All morning stock cleared" } });

      // Submit
      const submitBtn = screen.getByText("Publish Stock State");
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(adminApi.publishAvailability).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            productId: "curry-cut-skinless",
            newStatus: "unavailable",
            reasonCode: "OUT_OF_STOCK",
            internalNotes: "All morning stock cleared",
          })
        );
      });
    });

    it("never infers Available when availability is missing/null and handles Unavailable, empty, and API errors", async () => {
      activeMockSessionRole = "staff";
      vi.spyOn(adminApi, "getAvailabilityItems")
        .mockRejectedValueOnce(new Error("Availability fetch failed"))
        .mockResolvedValueOnce([
          {
            productId: "chicken-wings",
            categoryId: "lollipop-wings",
            name: "Chicken Wings",
            unitType: "kg",
            isCatchWeight: true,
            displayOrder: 1,
            isActive: true,
            availabilityStatus: "unavailable",
            reasonCode: "OUT_OF_STOCK",
            internalNotes: "Morning batch sold out",
            effectiveFrom: "2026-12-04T07:00:00Z",
            hasCurrentAvailabilityRecord: true,
          },
          {
            productId: "missing-avail-cut",
            categoryId: "curry-cut",
            name: "Missing Log Cut",
            unitType: "kg",
            isCatchWeight: true,
            displayOrder: 2,
            isActive: true,
            availabilityStatus: null,
            reasonCode: null,
            internalNotes: null,
            effectiveFrom: null,
            hasCurrentAvailabilityRecord: false,
          },
        ])
        .mockResolvedValueOnce([]);

      renderAuthenticatedPage(<AvailabilityManagementPage />);

      await waitFor(() => {
        expect(screen.getByText("Availability fetch failed")).toBeDefined();
      });
      expect(adminApi.getProducts).not.toHaveBeenCalled();

      // Trigger retry -> deferred promise lets us observe explicit loading state
      let resolveRetry!: (rows: AdminAvailabilityItem[]) => void;
      vi.spyOn(adminApi, "getAvailabilityItems").mockImplementationOnce(
        () =>
          new Promise<AdminAvailabilityItem[]>((resolve) => {
            resolveRetry = resolve;
          })
      );

      fireEvent.click(screen.getByText("Retry"));
      await waitFor(() => {
        expect(screen.getByText("Loading stock availability records...")).toBeDefined();
      });

      resolveRetry([
        {
          productId: "chicken-wings",
          categoryId: "lollipop-wings",
          name: "Chicken Wings",
          unitType: "kg",
          isCatchWeight: true,
          displayOrder: 1,
          isActive: true,
          availabilityStatus: "unavailable",
          reasonCode: "OUT_OF_STOCK",
          internalNotes: "Morning batch sold out",
          effectiveFrom: "2026-12-04T07:00:00Z",
          hasCurrentAvailabilityRecord: true,
        },
        {
          productId: "missing-avail-cut",
          categoryId: "curry-cut",
          name: "Missing Log Cut",
          unitType: "kg",
          isCatchWeight: true,
          displayOrder: 2,
          isActive: true,
          availabilityStatus: null,
          reasonCode: null,
          internalNotes: null,
          effectiveFrom: null,
          hasCurrentAvailabilityRecord: false,
        },
      ]);

      await waitFor(() => {
        expect(screen.getByText("Unavailable")).toBeDefined();
        expect(screen.getByText("Not Set")).toBeDefined();
        expect(screen.getByText("No availability log recorded")).toBeDefined();
      });
      expect(screen.queryByText("Available")).toBeNull();

      // Opening modal on missing-log item MUST default to Unconfirmed, never Available, and MUST NOT assign IN_STOCK
      const updateBtns = screen.getAllByText("Update Stock");
      fireEvent.click(updateBtns[1]);
      const unconfirmedChoice = screen.getByRole("button", { name: /Unconfirmed/i });
      expect(unconfirmedChoice.className).toContain("ring-brand-600");
      const missingReasonSelect = screen.getByLabelText(/Structured Reason Code/i) as HTMLSelectElement;
      expect(missingReasonSelect.value).toBe("");
      fireEvent.click(screen.getByText("Cancel"));

      // Refresh into empty DB response
      vi.spyOn(adminApi, "getAvailabilityItems").mockResolvedValueOnce([]);
      fireEvent.click(screen.getByText("Refresh"));
      await waitFor(() => {
        expect(screen.getByText("No availability records returned by the server.")).toBeDefined();
      });
    });

    it("enforces reason-code applicability across status transitions and allows optional blank reason", async () => {
      vi.spyOn(adminApi, "getAvailabilityItems").mockResolvedValue([
        {
          productId: "seeded-unconfirmed",
          categoryId: "curry-cut",
          name: "Seeded Cut",
          unitType: "kg",
          isCatchWeight: true,
          displayOrder: 1,
          isActive: true,
          availabilityStatus: "unconfirmed",
          reasonCode: "INITIAL_CATALOG_SEED",
          internalNotes: null,
          effectiveFrom: "2026-12-04T05:00:00Z",
          hasCurrentAvailabilityRecord: true,
        },
        {
          productId: "available-with-in-stock",
          categoryId: "curry-cut",
          name: "In Stock Cut",
          unitType: "kg",
          isCatchWeight: true,
          displayOrder: 2,
          isActive: true,
          availabilityStatus: "available",
          reasonCode: "IN_STOCK",
          internalNotes: null,
          effectiveFrom: "2026-12-04T06:00:00Z",
          hasCurrentAvailabilityRecord: true,
        },
        {
          productId: "delayed-cut",
          categoryId: "curry-cut",
          name: "Delayed Cut",
          unitType: "kg",
          isCatchWeight: true,
          displayOrder: 3,
          isActive: true,
          availabilityStatus: "unavailable",
          reasonCode: "SUPPLIER_DELAY",
          internalNotes: null,
          effectiveFrom: "2026-12-04T06:30:00Z",
          hasCurrentAvailabilityRecord: true,
        },
      ]);

      renderAuthenticatedPage(<AvailabilityManagementPage />);

      await waitFor(() => {
        expect(screen.getByText("Seeded Cut")).toBeDefined();
        expect(screen.getByText("In Stock Cut")).toBeDefined();
        expect(screen.getByText("Delayed Cut")).toBeDefined();
      });

      const updateButtons = screen.getAllByText("Update Stock");

      // 1. Seeded product without recognized editable reason MUST open with blank reason (never IN_STOCK)
      fireEvent.click(updateButtons[0]);
      let reasonSelect = screen.getByLabelText(/Structured Reason Code/i) as HTMLSelectElement;
      expect(reasonSelect.value).toBe("");

      // Switch seeded unconfirmed -> unavailable without choosing reason -> submits without reasonCode
      fireEvent.click(screen.getByRole("button", { name: /Out of Stock/i }));
      expect(reasonSelect.value).toBe("");
      fireEvent.click(screen.getByText("Publish Stock State"));

      await waitFor(() => {
        expect(adminApi.publishAvailability).toHaveBeenLastCalledWith(
          expect.any(String),
          expect.objectContaining({
            productId: "seeded-unconfirmed",
            newStatus: "unavailable",
            reasonCode: undefined,
          })
        );
      });

      // Wait or close modal cleanly before next case
      fireEvent.click(screen.getByText("Cancel"));

      // 2. Product starting available + IN_STOCK cleared when switched to unconfirmed, and submits without IN_STOCK
      fireEvent.click(updateButtons[1]);
      reasonSelect = screen.getByLabelText(/Structured Reason Code/i) as HTMLSelectElement;
      expect(reasonSelect.value).toBe("IN_STOCK");

      fireEvent.click(screen.getByRole("button", { name: /^Unconfirmed$/i }));
      expect(reasonSelect.value).toBe("");
      fireEvent.click(screen.getByText("Publish Stock State"));

      await waitFor(() => {
        expect(adminApi.publishAvailability).toHaveBeenLastCalledWith(
          expect.any(String),
          expect.objectContaining({
            productId: "available-with-in-stock",
            newStatus: "unconfirmed",
            reasonCode: undefined,
          })
        );
      });
      fireEvent.click(screen.getByText("Cancel"));

      // 3. Preserves reason only when still applicable (unavailable SUPPLIER_DELAY -> unconfirmed keeps SUPPLIER_DELAY; then -> available clears it)
      fireEvent.click(updateButtons[2]);
      reasonSelect = screen.getByLabelText(/Structured Reason Code/i) as HTMLSelectElement;
      expect(reasonSelect.value).toBe("SUPPLIER_DELAY");

      fireEvent.click(screen.getByRole("button", { name: /^Unconfirmed$/i }));
      expect(reasonSelect.value).toBe("SUPPLIER_DELAY");

      fireEvent.click(screen.getByRole("button", { name: /In Stock/i }));
      expect(reasonSelect.value).toBe("");
    });
  });

  // =========================================================================
  // 8. Availability History Audit Logs (/admin/availability-history)
  // =========================================================================
  describe("8. Availability History Audit Logs (/admin/availability-history)", () => {
    it("renders availability audit logs with reason codes and internal notes", async () => {
      render(
        <AdminAuthProvider>
          <AvailabilityHistoryPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Stock Availability Audit History")).toBeDefined();
        expect(screen.getByText(/Fresh intake batch #104/i)).toBeDefined();
      });
    });
  });

  // =========================================================================
  // 9. Product Management (/admin/products) - Owner Only
  // =========================================================================
  describe("9. Product Catalog Management (/admin/products)", () => {
    it("enforces catch-weight vs packaging constraints when creating a product", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <ProductsManagementPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Catalog Product Management")).toBeDefined();
      });

      // Open Add Product Modal
      const addBtn = screen.getByText("Create New Product");
      fireEvent.click(addBtn);

      expect(screen.getByText("Create New Catalog Product")).toBeDefined();

      // Case A: Fixed pack with defaultWeight should be cleared/disabled
      const packBtn = screen.getByRole("button", { name: /Per pack/i });
      fireEvent.click(packBtn);

      const weightInput = screen.getByPlaceholderText(/NULL for non-kg/i) as HTMLInputElement;
      expect(weightInput.disabled).toBe(true);

      // Case B: Catch-weight 'kg' re-enables default weight input
      const kgBtn = screen.getByRole("button", { name: /Per kg/i });
      fireEvent.click(kgBtn);
      expect(weightInput.disabled).toBe(false);

      // Fill valid product
      fireEvent.change(screen.getByPlaceholderText("e.g. fresh-wings"), {
        target: { value: "fresh-wings" },
      });
      fireEvent.change(screen.getByPlaceholderText("e.g. Fresh Chicken Wings"), {
        target: { value: "Fresh Chicken Wings" },
      });
      fireEvent.change(screen.getByPlaceholderText(/Best for tandoori grilling/i), {
        target: { value: "Grills and roasts" },
      });
      fireEvent.change(screen.getByPlaceholderText(/Detailed customer-facing product description/i), {
        target: { value: "Tender skinless fillet" },
      });
      fireEvent.change(weightInput, { target: { value: "0.5" } });

      const saveBtn = screen.getByText("Create Catalog Product");
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(adminApi.createProduct).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            id: "fresh-wings",
            name: "Fresh Chicken Wings",
            unitType: "kg",
            defaultWeight: 0.5,
          })
        );
      });
    });

    it("allows toggling product active/inactive status", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <ProductsManagementPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Whole Broiler Chicken (Skin-Off)")).toBeDefined();
      });

      // Click Deactivate on first product
      const deactivateButtons = screen.getAllByText("Deactivate");
      fireEvent.click(deactivateButtons[0]);

      await waitFor(() => {
        expect(adminApi.toggleProductStatus).toHaveBeenCalledWith(
          expect.any(String),
          "curry-cut-skinless",
          false
        );
      });
    });
  });

  // =========================================================================
  // 10. Category Management (/admin/categories) - Owner Only
  // =========================================================================
  describe("10. Category Management (/admin/categories)", () => {
    it("renders categories and supports creating a new category", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <CategoriesManagementPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Category Management")).toBeDefined();
        expect(screen.getByText("Fresh Chicken")).toBeDefined();
      });

      // Open Add Category Modal
      const createButtons = screen.getAllByRole("button", { name: "Create Category" });
      fireEvent.click(createButtons[0]);

      expect(screen.getByText("Create New Category")).toBeDefined();

      fireEvent.change(screen.getByPlaceholderText("e.g. ready-to-cook"), {
        target: { value: "ready-to-cook" },
      });
      fireEvent.change(screen.getByPlaceholderText("e.g. Ready to Cook"), {
        target: { value: "Ready to Cook" },
      });
      fireEvent.change(screen.getByPlaceholderText(/Pre-marinated chicken cuts/i), {
        target: { value: "Marinated cuts" },
      });

      // Submit modal form
      const submitButtons = screen.getAllByRole("button", { name: "Create Category" });
      fireEvent.click(submitButtons[submitButtons.length - 1]);

      await waitFor(() => {
        expect(adminApi.createCategory).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            id: "ready-to-cook",
            name: "Ready to Cook",
            tagline: "Marinated cuts",
          })
        );
      });
    });
  });

  // =========================================================================
  // 11. Broiler Procurement (/admin/procurement) - Owner Only
  // =========================================================================
  describe("11. Broiler Procurement Management (/admin/procurement)", () => {
    it("calculates effective rate per kg automatically and submits intake batch", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <ProcurementManagementPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Raw Broiler Lot Procurement")).toBeDefined();
      });

      // Open Intake Modal
      const intakeButtons = screen.getAllByRole("button", { name: "Record Procurement Lot" });
      fireEvent.click(intakeButtons[0]);

      expect(screen.getByText("Record Raw Broiler Procurement Lot")).toBeDefined();

      fireEvent.change(screen.getByPlaceholderText(/Baramati Agro Farm/i), {
        target: { value: "Venkateshwara Hatcheries" },
      });
      fireEvent.change(screen.getByPlaceholderText("e.g. 1100.0"), {
        target: { value: "500" },
      });
      fireEvent.change(screen.getByPlaceholderText("e.g. 121000.0"), {
        target: { value: "75000" },
      });

      // Verification of computed effective rate: ₹150.00 / kg
      expect(screen.getByText(/₹150.00 \/ kg/i)).toBeDefined();

      const submitButtons = screen.getAllByRole("button", { name: "Record Procurement Lot" });
      fireEvent.click(submitButtons[submitButtons.length - 1]);

      await waitFor(() => {
        expect(adminApi.createPurchaseBatch).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            supplierName: "Venkateshwara Hatcheries",
            liveWeightKg: 500,
            totalPurchaseCost: 75000,
          })
        );
      });
    });
  });

  // =========================================================================
  // 12. Operating Expenses (/admin/expenses) - Owner Only
  // =========================================================================
  describe("12. Store Operating Expenses (/admin/expenses)", () => {
    it("renders expense logs and allows logging a new store expenditure", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <OperatingExpensesPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Operating Expenses (OPEX)")).toBeDefined();
        expect(screen.getByText("Block ice for daily display chilling")).toBeDefined();
      });

      // Open Log Expense Modal
      const logBtn = screen.getByText("Record New Expense");
      fireEvent.click(logBtn);

      expect(screen.getByText("Record Operating Expense (OPEX)")).toBeDefined();

      // Change category
      const select = screen.getByDisplayValue(/Ice \(Food-Grade/i);
      fireEvent.change(select, { target: { value: "packaging" } });

      fireEvent.change(screen.getByPlaceholderText("e.g. 450.00"), {
        target: { value: "1200" },
      });
      fireEvent.change(screen.getByPlaceholderText(/50kg commercial food-grade ice blocks/i), {
        target: { value: "Food-grade butcher bags and wrap" },
      });

      const saveBtn = screen.getByRole("button", { name: "Record Expense" });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(adminApi.createOperatingExpense).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            category: "packaging",
            amount: 1200,
            description: "Food-grade butcher bags and wrap",
          })
        );
      });
    });
  });

  // =========================================================================
  // 13. Staff Management (/admin/staff) - Owner Only
  // =========================================================================
  describe("13. Staff & Role Administration (/admin/staff)", () => {
    it("displays active staff profiles, sole-owner advisory, and allows editing staff", async () => {
      activeMockSessionRole = "owner";
      render(
        <AdminAuthProvider>
          <StaffManagementPage />
        </AdminAuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Staff & Administrator Management")).toBeDefined();
        expect(screen.getByText("Aadil Qureshi")).toBeDefined();
        expect(screen.getByText("Asif Bhai")).toBeDefined();
      });

      // Sole-owner advisory notice is present
      expect(screen.getByText(/Database Security Protection/i)).toBeDefined();
      expect(screen.getByText(/sole active owner/i)).toBeDefined();

      // Click Manage Role on staff member
      const editButtons = screen.getAllByText("Manage Role");
      fireEvent.click(editButtons[1]); // Asif Bhai

      expect(screen.getByText("Manage Administrator Profile")).toBeDefined();

      // Decheck Account Active toggle
      const activeCheckbox = screen.getByRole("checkbox");
      fireEvent.click(activeCheckbox);

      const saveBtn = screen.getByText("Save Profile Changes");
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(adminApi.manageStaff).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            targetUserId: "22222222-2222-2222-2222-222222222222",
            isActive: false,
          })
        );
      });
    });
  });

  // =========================================================================
  // 14. Financial Analytics (/admin/analytics) - Owner Only
  // =========================================================================
  describe("14. Commercial Financial Analytics (/admin/analytics)", () => {
    it("renders distinct procurement outlay, OPEX, and Insufficient Data for unmeasured COGS/revenue/profit", async () => {
      activeMockSessionRole = "owner";
      renderAuthenticatedPage(<FinancialAnalyticsPage />);

      await waitFor(() => {
        expect(screen.getByText("Commercial Financial Analytics")).toBeDefined();
        expect(screen.getByText("Procurement Outlay")).toBeDefined();
      });

      // Distinct outlays (procurement and OPEX are never blended)
      expect(screen.getByText("Procurement Outlay")).toBeDefined();
      expect(screen.getByText("₹1,80,000.00")).toBeDefined();
      expect(screen.getByText("Operating Expenses (OPEX)")).toBeDefined();
      expect(screen.getByText("₹25,000.00")).toBeDefined();
      expect(screen.queryByText("Total Outflow")).toBeNull();
      expect(screen.queryByText("₹2,05,000.00")).toBeNull();

      // Unmeasured metrics explicitly show Insufficient Data (never fabricated ₹0)
      expect(screen.getByText("Gross Sales Revenue")).toBeDefined();
      expect(screen.getByText("Cost of Goods Sold (COGS)")).toBeDefined();
      expect(screen.getByText("Gross Profit")).toBeDefined();
      expect(screen.getByText("Net Profit")).toBeDefined();
      expect(screen.getAllByText("Insufficient Data").length).toBe(4);
      expect(screen.getByText(/Asia\/Kolkata/)).toBeDefined();
      expect(screen.getByText(/Server Audit Note:/i)).toBeDefined();
    });

    it("formats Asia/Kolkata month-to-date window even when browser/process timezone is UTC", async () => {
      const prevTz = process.env.TZ;
      process.env.TZ = "UTC";
      // 2026-11-30T18:30:00.000Z == 2026-12-01 00:00:00 Asia/Kolkata (still Nov 30 in UTC)
      const istMidnightDec1 = new Date("2026-11-30T18:30:00.000Z");
      const justBeforeIstMidnight = new Date("2026-11-30T18:29:59.000Z");

      try {
        expect(formatLocalCalendarDate(justBeforeIstMidnight)).toBe("2026-11-30");
        expect(getLocalMonthToDateRange(justBeforeIstMidnight)).toEqual({
          startDate: "2026-11-01",
          endDate: "2026-11-30",
        });

        expect(formatLocalCalendarDate(istMidnightDec1)).toBe("2026-12-01");
        expect(getLocalMonthToDateRange(istMidnightDec1)).toEqual({
          startDate: "2026-12-01",
          endDate: "2026-12-01",
        });

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(istMidnightDec1);
        activeMockSessionRole = "owner";

        renderAuthenticatedPage(<FinancialAnalyticsPage />);

        await waitFor(() => {
          expect(adminApi.getFinancialAnalytics).toHaveBeenCalledWith(
            expect.any(String),
            "2026-12-01",
            "2026-12-01"
          );
        });
      } finally {
        vi.useRealTimers();
        if (prevTz === undefined) {
          delete process.env.TZ;
        } else {
          process.env.TZ = prevTz;
        }
      }
    });

    it("uses Asia/Kolkata month-to-date window on Overview even when process timezone is UTC", async () => {
      const prevTz = process.env.TZ;
      process.env.TZ = "UTC";
      const istMidnightDec1 = new Date("2026-11-30T18:30:00.000Z");

      try {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(istMidnightDec1);
        activeMockSessionRole = "owner";

        renderAuthenticatedPage(<AdminDashboardPage />);

        await waitFor(() => {
          expect(adminApi.getFinancialAnalytics).toHaveBeenCalledWith(
            expect.any(String),
            "2026-12-01",
            "2026-12-01"
          );
        });
      } finally {
        vi.useRealTimers();
        if (prevTz === undefined) {
          delete process.env.TZ;
        } else {
          process.env.TZ = prevTz;
        }
      }
    });
  });
});
