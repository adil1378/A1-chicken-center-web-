/**
 * A1 Chicken Center - Admin API Service Client
 * Connects Next.js frontend to Step 4.4 FastAPI backend.
 */
import {
  AdminAvailabilityItem,
  AdminCategory,
  AdminPricingItem,
  AdminProduct,
  AdminProfile,
  AdminSessionProfile,
  AvailabilityHistoryItem,
  AvailabilityPublishPayload,
  CategoryCreatePayload,
  CategoryUpdatePayload,
  FinancialAnalyticsReport,
  OperatingExpense,
  OperatingExpenseCreatePayload,
  OperationalStockReport,
  PriceHistoryItem,
  PricePublishPayload,
  ProductCreatePayload,
  ProductUpdatePayload,
  PublishAvailabilityResponse,
  PublishPriceResponse,
  PurchaseBatch,
  PurchaseBatchCreatePayload,
  StaffManagePayload,
  StaffManageResponse,
} from "@/types/admin";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://localhost:8000";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

class AdminApiClient {
  private getHeaders(token: string | null): HeadersInit {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    return headers;
  }

  private async handleResponse<T>(response: Response): Promise<T> {
    if (!response.ok) {
      let detail = `Request failed with status ${response.status}`;
      try {
        const errorJson = await response.json();
        detail = errorJson.detail || errorJson.message || detail;
      } catch {
        // Fallback to text
        const text = await response.text();
        if (text) detail = text;
      }
      throw new ApiError(detail, response.status);
    }
    return response.json() as Promise<T>;
  }

  // --- 0. Verify Current Admin Session & Authoritative Role ---
  async getCurrentAdminSession(token: string | null): Promise<AdminSessionProfile> {
    const res = await fetch(`${API_BASE_URL}/admin/me`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<AdminSessionProfile>(res);
  }

  // --- 1. Operational Stock Report ---
  async getOperationalReport(token: string | null): Promise<OperationalStockReport> {
    const res = await fetch(`${API_BASE_URL}/admin/reports/operational`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<OperationalStockReport>(res);
  }

  // --- 2. Intraday Pricing ---
  async getPricingItems(token: string | null): Promise<AdminPricingItem[]> {
    const res = await fetch(`${API_BASE_URL}/admin/pricing`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<AdminPricingItem[]>(res);
  }

  async publishPrice(
    token: string | null,
    payload: PricePublishPayload
  ): Promise<PublishPriceResponse> {
    const res = await fetch(`${API_BASE_URL}/admin/pricing`, {
      method: "POST",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<PublishPriceResponse>(res);
  }

  async getPriceHistory(
    token: string | null,
    productId: string,
    limit: number = 50
  ): Promise<PriceHistoryItem[]> {
    const res = await fetch(
      `${API_BASE_URL}/admin/products/${productId}/price-history?limit=${limit}`,
      {
        method: "GET",
        headers: this.getHeaders(token),
      }
    );
    return this.handleResponse<PriceHistoryItem[]>(res);
  }

  // --- 3. Intraday Availability ---
  async getAvailabilityItems(token: string | null): Promise<AdminAvailabilityItem[]> {
    const res = await fetch(`${API_BASE_URL}/admin/availability`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<AdminAvailabilityItem[]>(res);
  }

  async publishAvailability(
    token: string | null,
    payload: AvailabilityPublishPayload
  ): Promise<PublishAvailabilityResponse> {
    const res = await fetch(`${API_BASE_URL}/admin/availability`, {
      method: "POST",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<PublishAvailabilityResponse>(res);
  }

  async getAvailabilityHistory(
    token: string | null,
    productId: string,
    limit: number = 50
  ): Promise<AvailabilityHistoryItem[]> {
    const res = await fetch(
      `${API_BASE_URL}/admin/products/${productId}/availability-history?limit=${limit}`,
      {
        method: "GET",
        headers: this.getHeaders(token),
      }
    );
    return this.handleResponse<AvailabilityHistoryItem[]>(res);
  }

  // --- 4. Products (Owner Only) ---
  async getProducts(token: string | null): Promise<AdminProduct[]> {
    const res = await fetch(`${API_BASE_URL}/admin/products`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<AdminProduct[]>(res);
  }

  async createProduct(
    token: string | null,
    payload: ProductCreatePayload
  ): Promise<AdminProduct> {
    const res = await fetch(`${API_BASE_URL}/admin/products`, {
      method: "POST",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<AdminProduct>(res);
  }

  async updateProduct(
    token: string | null,
    productId: string,
    payload: ProductUpdatePayload
  ): Promise<AdminProduct> {
    const res = await fetch(`${API_BASE_URL}/admin/products/${productId}`, {
      method: "PATCH",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<AdminProduct>(res);
  }

  async toggleProductStatus(
    token: string | null,
    productId: string,
    isActive: boolean
  ): Promise<AdminProduct> {
    const res = await fetch(`${API_BASE_URL}/admin/products/${productId}/status`, {
      method: "PATCH",
      headers: this.getHeaders(token),
      body: JSON.stringify({ isActive }),
    });
    return this.handleResponse<AdminProduct>(res);
  }

  // --- 5. Categories (Owner Only) ---
  async getCategories(token: string | null): Promise<AdminCategory[]> {
    const res = await fetch(`${API_BASE_URL}/admin/categories`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<AdminCategory[]>(res);
  }

  async createCategory(
    token: string | null,
    payload: CategoryCreatePayload
  ): Promise<AdminCategory> {
    const res = await fetch(`${API_BASE_URL}/admin/categories`, {
      method: "POST",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<AdminCategory>(res);
  }

  async updateCategory(
    token: string | null,
    categoryId: string,
    payload: CategoryUpdatePayload
  ): Promise<AdminCategory> {
    const res = await fetch(`${API_BASE_URL}/admin/categories/${categoryId}`, {
      method: "PATCH",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<AdminCategory>(res);
  }

  async toggleCategoryStatus(
    token: string | null,
    categoryId: string,
    isActive: boolean
  ): Promise<AdminCategory> {
    const res = await fetch(`${API_BASE_URL}/admin/categories/${categoryId}/status`, {
      method: "PATCH",
      headers: this.getHeaders(token),
      body: JSON.stringify({ isActive }),
    });
    return this.handleResponse<AdminCategory>(res);
  }

  // --- 6. Procurement Batches (Owner Only) ---
  async getPurchaseBatches(token: string | null): Promise<PurchaseBatch[]> {
    const res = await fetch(`${API_BASE_URL}/admin/procurement/batches`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<PurchaseBatch[]>(res);
  }

  async createPurchaseBatch(
    token: string | null,
    payload: PurchaseBatchCreatePayload
  ): Promise<PurchaseBatch> {
    const res = await fetch(`${API_BASE_URL}/admin/procurement/batches`, {
      method: "POST",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<PurchaseBatch>(res);
  }

  // --- 7. Operating Expenses (Owner Only) ---
  async getOperatingExpenses(token: string | null): Promise<OperatingExpense[]> {
    const res = await fetch(`${API_BASE_URL}/admin/expenses`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<OperatingExpense[]>(res);
  }

  async createOperatingExpense(
    token: string | null,
    payload: OperatingExpenseCreatePayload
  ): Promise<OperatingExpense> {
    const res = await fetch(`${API_BASE_URL}/admin/expenses`, {
      method: "POST",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<OperatingExpense>(res);
  }

  // --- 8. Staff Management (Owner Only) ---
  async getStaffList(token: string | null): Promise<AdminProfile[]> {
    const res = await fetch(`${API_BASE_URL}/admin/staff`, {
      method: "GET",
      headers: this.getHeaders(token),
    });
    return this.handleResponse<AdminProfile[]>(res);
  }

  async manageStaff(
    token: string | null,
    payload: StaffManagePayload
  ): Promise<StaffManageResponse> {
    const res = await fetch(`${API_BASE_URL}/admin/staff`, {
      method: "POST",
      headers: this.getHeaders(token),
      body: JSON.stringify(payload),
    });
    return this.handleResponse<StaffManageResponse>(res);
  }

  // --- 9. Commercial Financial Analytics (Owner Only) ---
  async getFinancialAnalytics(
    token: string | null,
    startDate: string,
    endDate: string
  ): Promise<FinancialAnalyticsReport> {
    const res = await fetch(
      `${API_BASE_URL}/admin/analytics/financials?start_date=${startDate}&end_date=${endDate}`,
      {
        method: "GET",
        headers: this.getHeaders(token),
      }
    );
    return this.handleResponse<FinancialAnalyticsReport>(res);
  }
}

export const adminApi = new AdminApiClient();
