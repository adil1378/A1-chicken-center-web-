/**
 * A1 Chicken Center - Admin Dashboard TypeScript Definitions
 * Aligned with Phase 4 Step 4.4 FastAPI backend schemas and PostgreSQL database models.
 */
import { UnitType } from "./catalog";

export type AdminRole = "owner" | "staff";

export interface AdminProfile {
  id: string;
  role: AdminRole;
  fullName: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSessionProfile {
  id: string;
  email?: string | null;
  role: AdminRole;
  fullName: string;
  isActive: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  role: AdminRole;
  fullName: string;
  isActive: boolean;
}

// --- 1. Products & Categories ---

export interface AdminProduct {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  culinaryUse: string;
  imageSrc: string | null;
  unitType: UnitType;
  defaultWeight: number | null;
  isCatchWeight: boolean;
  piecesPerUnit: number | null;
  minOrderWeight: number | null;
  maxOrderWeight: number | null;
  customizations: Record<string, any>;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCreatePayload {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  culinaryUse: string;
  imageSrc?: string | null;
  unitType: UnitType;
  defaultWeight?: number | null;
  isCatchWeight: boolean;
  piecesPerUnit?: number | null;
  minOrderWeight?: number | null;
  maxOrderWeight?: number | null;
  customizations?: Record<string, any>;
  displayOrder?: number;
  isActive?: boolean;
}

export interface ProductUpdatePayload {
  name?: string;
  description?: string;
  culinaryUse?: string;
  imageSrc?: string | null;
  displayOrder?: number;
  customizations?: Record<string, any>;
  piecesPerUnit?: number | null;
  minOrderWeight?: number | null;
  maxOrderWeight?: number | null;
  isActive?: boolean;
}

export interface AdminCategory {
  id: string;
  name: string;
  tagline: string;
  iconName: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryCreatePayload {
  id: string;
  name: string;
  tagline: string;
  iconName?: string;
  displayOrder?: number;
  isActive?: boolean;
}

export interface CategoryUpdatePayload {
  name?: string;
  tagline?: string;
  iconName?: string;
  displayOrder?: number;
  isActive?: boolean;
}

// --- 2. Intraday Pricing ---

export interface PricePublishPayload {
  productId: string;
  pricingUnit: UnitType;
  newPrice: number | null;
  currency?: string;
  reason?: string | null;
}

export interface AdminPricingItem {
  productId: string;
  categoryId: string;
  name: string;
  unitType: UnitType;
  isCatchWeight: boolean;
  displayOrder: number;
  isActive: boolean;
  pricePerUnit: number | null;
  currency: string | null;
  pricingUnit: UnitType | null;
  effectiveFrom: string | null;
  reasonForChange?: string | null;
  recordedByType?: string | null;
  hasCurrentPriceRecord: boolean;
}

export interface PublishPriceResponse {
  status: string;
  priceId: string;
}

export interface PriceHistoryItem {
  id: string;
  productId?: string;
  pricingUnit: UnitType;
  pricePerUnit: number | null;
  currency: string;
  reasonForChange?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  isCurrent: boolean;
  recordedByType: string;
  updatedBy?: string | null;
}

// --- 3. Intraday Availability ---

export type AvailabilityStatus = "available" | "unavailable" | "unconfirmed";

export interface AvailabilityPublishPayload {
  productId: string;
  newStatus: AvailabilityStatus;
  internalNotes?: string | null;
  reasonCode?: string | null;
}

export interface AdminAvailabilityItem {
  productId: string;
  categoryId: string;
  name: string;
  unitType: UnitType;
  isCatchWeight: boolean;
  displayOrder: number;
  isActive: boolean;
  availabilityStatus: AvailabilityStatus | null;
  reasonCode?: string | null;
  internalNotes?: string | null;
  effectiveFrom: string | null;
  recordedByType?: string | null;
  hasCurrentAvailabilityRecord: boolean;
}

export interface PublishAvailabilityResponse {
  status: string;
  logId: string;
}

export interface AvailabilityHistoryItem {
  id: string;
  productId?: string;
  status: AvailabilityStatus;
  internalNotes?: string | null;
  reasonCode?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  isCurrent: boolean;
  recordedByType: string;
  updatedBy?: string | null;
}

// --- 4. Reports & Financials ---

export interface OperationalStockReport {
  timestamp: string;
  activeProductsCount: number;
  inStockCount: number;
  unconfirmedStockCount: number;
  unavailableCount: number;
  pendingPricesCount: number;
}

export type ProfitStatus = "insufficient_data" | "partial" | "complete";

export interface FinancialReportingWindow {
  startDate: string;
  endDate: string;
  days: number;
}

export interface FinancialAnalyticsReport {
  businessTimezone: string;
  reportingWindow: FinancialReportingWindow;
  procurementExpenditureInr: number;
  operatingExpensesInr: number;
  grossSalesRevenueInr: number | null;
  costOfGoodsSoldInr: number | null;
  grossProfitInr: number | null;
  netProfitInr: number | null;
  profitStatus: ProfitStatus;
  auditNote: string;
}

// --- 5. Procurement & Operating Expenses ---

export interface PurchaseBatch {
  id: string;
  batchDate: string;
  supplierName: string;
  supplierInvoiceRef?: string | null;
  birdCount?: number | null;
  liveWeightKg: number;
  totalPurchaseCost: number;
  effectiveCostPerKg?: number | null;
  actualDressedWeightKg?: number | null;
  recordedWasteKg?: number | null;
  notes?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

export interface PurchaseBatchCreatePayload {
  batchDate?: string;
  supplierName: string;
  supplierInvoiceRef?: string | null;
  birdCount?: number | null;
  liveWeightKg: number;
  totalPurchaseCost: number;
  actualDressedWeightKg?: number | null;
  recordedWasteKg?: number | null;
  notes?: string | null;
}

export type ExpenseCategory =
  | "ice"
  | "electricity"
  | "labor"
  | "packaging"
  | "transport"
  | "rent"
  | "equipment_maintenance"
  | "miscellaneous";

export interface OperatingExpense {
  id: string;
  expenseDate: string;
  category: ExpenseCategory;
  amount: number;
  description: string;
  receiptReference?: string | null;
  loggedBy?: string | null;
  createdAt: string;
}

export interface OperatingExpenseCreatePayload {
  expenseDate?: string;
  category: ExpenseCategory;
  amount: number;
  description: string;
  receiptReference?: string | null;
}

// --- 6. Staff Management ---

export interface StaffManagePayload {
  targetUserId: string;
  role: AdminRole;
  isActive: boolean;
  fullName: string;
}

export interface StaffManageResponse {
  status: string;
  targetId: string;
}
