"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  History,
  RefreshCw,
  Search,
  Tag,
  TrendingUp,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { AdminPricingItem, PricePublishPayload } from "@/types/admin";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Modal } from "@/components/admin/Modal";

function formatEffectiveTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function PricingManagementPage() {
  const { token } = useAdminAuth();
  const [products, setProducts] = useState<AdminPricingItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Publish Dialog State
  const [selectedProduct, setSelectedProduct] = useState<AdminPricingItem | null>(null);
  const [newPrice, setNewPrice] = useState<string>("");
  const [isPriceNull, setIsPriceNull] = useState<boolean>(false);
  const [reason, setReason] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.getPricingItems(token);
      setProducts(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load product pricing catalog.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleOpenPublish = (product: AdminPricingItem) => {
    setSelectedProduct(product);
    setNewPrice(product.pricePerUnit !== null && product.pricePerUnit !== undefined ? String(product.pricePerUnit) : "");
    setIsPriceNull(false);
    setReason("");
    setPublishFeedback(null);
  };

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;

    setIsSubmitting(true);
    setPublishFeedback(null);

    const priceVal = isPriceNull ? null : parseFloat(newPrice);
    if (!isPriceNull && (isNaN(priceVal!) || priceVal! < 0)) {
      setPublishFeedback({ type: "error", message: "Please enter a valid non-negative price." });
      setIsSubmitting(false);
      return;
    }

    const payload: PricePublishPayload = {
      productId: selectedProduct.productId,
      pricingUnit: selectedProduct.unitType,
      newPrice: priceVal,
      currency: "INR",
      reason: reason.trim() || undefined,
    };

    try {
      const res = await adminApi.publishPrice(token, payload);
      setPublishFeedback({
        type: "success",
        message: `Successfully published price transition (Ref ID: ${res.priceId.slice(0, 8)}...).`,
      });
      // Refresh catalog state from authoritative backend
      await loadProducts();
      setTimeout(() => {
        setSelectedProduct(null);
      }, 1500);
    } catch (err: any) {
      setPublishFeedback({
        type: "error",
        message: err?.message || "Failed to publish price transition.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.productId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.categoryId.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Intraday Pricing Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Publish atomic price adjustments with audit trails. Allowed for Operations Staff and Store Owners.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Link
            href="/admin/price-history"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
          >
            <History className="w-3.5 h-3.5 text-slate-500" />
            <span>Audit History</span>
          </Link>

          <button
            onClick={loadProducts}
            disabled={isLoading}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start space-x-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wide">
              Pricing Load Alert
            </h4>
            <p className="text-xs text-rose-700 mt-0.5">{error}</p>
          </div>
          <button
            onClick={loadProducts}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Search & Stats Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search cuts by name or code..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-transparent"
          />
        </div>

        <div className="text-xs text-slate-500 font-medium">
          Showing <span className="font-bold text-slate-900">{filteredProducts.length}</span> cuts
        </div>
      </div>

      {/* Products Pricing Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">Product Code & Name</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Packaging Unit</th>
                <th className="py-3.5 px-4">Current Price</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-brand-600" />
                      <span>Loading products and pricing records...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    {products.length === 0
                      ? "No pricing records returned by the server."
                      : "No products found matching your search."}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const effectiveLabel = formatEffectiveTimestamp(p.effectiveFrom);
                  const hasConfirmedPrice = p.pricePerUnit !== null && p.pricePerUnit !== undefined;
                  return (
                  <tr key={p.productId} className="hover:bg-slate-50/75 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{p.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{p.productId}</div>
                    </td>
                    <td className="py-3.5 px-4 capitalize text-slate-600">
                      {p.categoryId.replace("-", " ")}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-slate-800 uppercase text-[11px] px-2 py-0.5 bg-slate-100 rounded">
                        Per {p.unitType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {hasConfirmedPrice ? (
                        <div>
                          <div className="font-mono text-sm font-bold text-slate-900">
                            ₹{p.pricePerUnit!.toFixed(2)}{" "}
                            <span className="text-[11px] font-normal text-slate-500">
                              / {p.pricingUnit || p.unitType}
                            </span>
                          </div>
                          {effectiveLabel && (
                            <div className="text-[11px] text-slate-500 flex items-center space-x-1 mt-0.5">
                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>Effective {effectiveLabel}</span>
                            </div>
                          )}
                          {p.reasonForChange && (
                            <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                              {p.reasonForChange}
                            </div>
                          )}
                        </div>
                      ) : p.hasCurrentPriceRecord ? (
                        <div>
                          <span className="font-mono text-xs font-bold text-amber-700">
                            Unconfirmed (NULL)
                          </span>
                          {effectiveLabel && (
                            <div className="text-[11px] text-slate-500 flex items-center space-x-1 mt-0.5">
                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>Since {effectiveLabel}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div>
                          <span className="font-mono text-xs font-bold text-slate-500">
                            No Price Record
                          </span>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            No active pricing row
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge
                          status={
                            hasConfirmedPrice
                              ? "Confirmed"
                              : p.hasCurrentPriceRecord
                              ? "Unconfirmed"
                              : "Not Set"
                          }
                          size="sm"
                        />
                        {!p.isActive && <StatusBadge status="Inactive" size="sm" />}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        onClick={() => handleOpenPublish(p)}
                        disabled={!p.isActive}
                        title={
                          p.isActive
                            ? "Publish intraday price transition"
                            : "Activate product before publishing price updates"
                        }
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-red-50 text-brand-700 hover:bg-brand-600 hover:text-white rounded-lg text-xs font-semibold transition-colors border border-red-200 hover:border-brand-600 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Tag className="w-3.5 h-3.5" />
                        <span>Update Price</span>
                      </button>
                      <Link
                        href={`/admin/price-history?product=${p.productId}`}
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-slate-50 text-slate-600 hover:bg-slate-200 rounded-lg text-xs font-semibold transition-colors"
                        title="Audit SCD Type-2 price transitions"
                      >
                        <History className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Publish Price Modal */}
      {selectedProduct && (
        <Modal
          isOpen={!!selectedProduct}
          onClose={() => !isSubmitting && setSelectedProduct(null)}
          title={`Publish Price: ${selectedProduct.name}`}
          description={`Product ID: ${selectedProduct.productId} • Packaging Unit: per ${selectedProduct.unitType}${
            selectedProduct.pricePerUnit !== null && selectedProduct.pricePerUnit !== undefined
              ? ` • Current: ₹${selectedProduct.pricePerUnit.toFixed(2)}`
              : " • Current: Unconfirmed"
          }`}
        >
          <form onSubmit={handlePublishSubmit} className="space-y-4">
            {publishFeedback && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center space-x-2 ${
                  publishFeedback.type === "success"
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-rose-50 text-rose-800 border border-rose-200"
                }`}
              >
                {publishFeedback.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{publishFeedback.message}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                New Price per {selectedProduct.unitType.toUpperCase()} (₹ INR)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                  ₹
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={isPriceNull || isSubmitting}
                  placeholder={isPriceNull ? "Unconfirmed (NULL)" : "e.g. 260.00"}
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="w-full pl-8 pr-4 py-2 border border-slate-300 rounded-lg text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:bg-slate-100 disabled:text-slate-400"
                  required={!isPriceNull}
                />
              </div>
            </div>

            <div className="flex items-center space-x-2 pt-1">
              <input
                type="checkbox"
                id="nullPriceToggle"
                checked={isPriceNull}
                onChange={(e) => setIsPriceNull(e.target.checked)}
                className="w-4 h-4 text-brand-600 rounded border-slate-300 focus:ring-brand-500"
              />
              <label htmlFor="nullPriceToggle" className="text-xs text-slate-600 cursor-pointer">
                Set as <strong>Unconfirmed / NULL Price</strong> (Shop morning opening state)
              </label>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Audit Reason for Change
              </label>
              <input
                type="text"
                maxLength={255}
                disabled={isSubmitting}
                placeholder="e.g. Morning broiler market rate update, Afternoon adjustment"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Recorded in immutable SCD Type-2 price audit logs with your staff identity.
              </p>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors flex items-center space-x-2 disabled:opacity-50"
              >
                {isSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Publish Transition</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
