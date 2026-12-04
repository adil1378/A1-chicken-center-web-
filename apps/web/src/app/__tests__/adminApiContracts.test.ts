import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { adminApi } from "@/services/adminApi";

describe("Phase 4 P1: Frontend AdminApiClient Payload Contract Serialization", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  function mockJsonFetch(responseBody: unknown = {}) {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => responseBody,
    } as Response);
    global.fetch = fetchMock;
    return fetchMock;
  }

  it("serializes product create, update, and status toggle payloads in camelCase", async () => {
    const fetchMock = mockJsonFetch({ id: "fresh-wings" });

    await adminApi.createProduct("tok", {
      id: "fresh-wings",
      categoryId: "lollipop-wings",
      name: "Fresh Chicken Wings",
      description: "Wing cuts",
      culinaryUse: "BBQ",
      unitType: "kg",
      defaultWeight: 0.5,
      isCatchWeight: true,
      displayOrder: 4,
      isActive: true,
    });

    const createBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(createBody).toEqual({
      id: "fresh-wings",
      categoryId: "lollipop-wings",
      name: "Fresh Chicken Wings",
      description: "Wing cuts",
      culinaryUse: "BBQ",
      unitType: "kg",
      defaultWeight: 0.5,
      isCatchWeight: true,
      displayOrder: 4,
      isActive: true,
    });

    await adminApi.updateProduct("tok", "fresh-wings", {
      name: "Updated Wings",
      culinaryUse: "Grilling",
      displayOrder: 5,
    });
    const updateBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(updateBody).toEqual({
      name: "Updated Wings",
      culinaryUse: "Grilling",
      displayOrder: 5,
    });

    await adminApi.toggleProductStatus("tok", "fresh-wings", false);
    const statusBody = JSON.parse(fetchMock.mock.calls[2][1].body as string);
    expect(statusBody).toEqual({ isActive: false });
    expect(statusBody.is_active).toBeUndefined();
  });

  it("serializes category status toggle in camelCase", async () => {
    const fetchMock = mockJsonFetch({ id: "curry-cut", isActive: false });

    await adminApi.toggleCategoryStatus("tok", "curry-cut", false);
    const statusBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(statusBody).toEqual({ isActive: false });
    expect(statusBody.is_active).toBeUndefined();
  });

  it("serializes pricing and availability overview and publish requests with auth headers", async () => {
    const fetchMock = mockJsonFetch({ status: "published", priceId: "p-1", logId: "l-1" });

    await adminApi.getPricingItems("tok");
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/admin\/pricing$/);
    expect((fetchMock.mock.calls[0][1].headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");

    await adminApi.getAvailabilityItems("tok");
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/admin\/availability$/);
    expect((fetchMock.mock.calls[1][1].headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");

    await adminApi.publishPrice("tok", {
      productId: "curry-cut-skinless",
      pricingUnit: "kg",
      newPrice: 245,
      currency: "INR",
      reason: "Morning rate",
    });
    expect(JSON.parse(fetchMock.mock.calls[2][1].body as string)).toEqual({
      productId: "curry-cut-skinless",
      pricingUnit: "kg",
      newPrice: 245,
      currency: "INR",
      reason: "Morning rate",
    });

    await adminApi.publishAvailability("tok", {
      productId: "curry-cut-skinless",
      newStatus: "available",
      internalNotes: "Fresh lot",
      reasonCode: "IN_STOCK",
    });
    expect(JSON.parse(fetchMock.mock.calls[3][1].body as string)).toEqual({
      productId: "curry-cut-skinless",
      newStatus: "available",
      internalNotes: "Fresh lot",
      reasonCode: "IN_STOCK",
    });
  });

  it("serializes procurement, expenses, and staff management payloads in camelCase", async () => {
    const fetchMock = mockJsonFetch({ status: "success", targetId: "u-1" });

    await adminApi.createPurchaseBatch("tok", {
      batchDate: "2026-12-03",
      supplierName: "Baramati Farm",
      liveWeightKg: 400,
      totalPurchaseCost: 60000,
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      batchDate: "2026-12-03",
      supplierName: "Baramati Farm",
      liveWeightKg: 400,
      totalPurchaseCost: 60000,
    });

    await adminApi.createOperatingExpense("tok", {
      expenseDate: "2026-12-03",
      category: "ice",
      amount: 500,
      description: "Ice block",
      receiptReference: "R-12",
    });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({
      expenseDate: "2026-12-03",
      category: "ice",
      amount: 500,
      description: "Ice block",
      receiptReference: "R-12",
    });

    await adminApi.manageStaff("tok", {
      targetUserId: "22222222-2222-2222-2222-222222222222",
      role: "staff",
      isActive: true,
      fullName: "Asif Bhai",
    });
    expect(JSON.parse(fetchMock.mock.calls[2][1].body as string)).toEqual({
      targetUserId: "22222222-2222-2222-2222-222222222222",
      role: "staff",
      isActive: true,
      fullName: "Asif Bhai",
    });
  });
});
