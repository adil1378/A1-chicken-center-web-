"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  FileClock,
  HelpCircle,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import {
  AdminAvailabilityItem,
  AvailabilityPublishPayload,
  AvailabilityStatus,
} from "@/types/admin";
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

function getAvailabilityBadgeLabel(item: AdminAvailabilityItem): string {
  if (item.availabilityStatus === "available") return "Available";
  if (item.availabilityStatus === "unavailable") return "Unavailable";
  if (item.availabilityStatus === "unconfirmed") return "Unconfirmed";
  return "Not Set";
}

interface ReasonCodeOption {
  code: string;
  label: string;
  applicableStatuses: ReadonlyArray<AvailabilityStatus>;
}

const REASON_CODES: ReasonCodeOption[] = [
  {
    code: "IN_STOCK",
    label: "Fresh Lot Received & Dressed (In Stock)",
    applicableStatuses: ["available"],
  },
  {
    code: "OUT_OF_STOCK",
    label: "Daily Batch Sold Out (Out of Stock)",
    applicableStatuses: ["unavailable"],
  },
  {
    code: "MORNING_BUTCHERY",
    label: "Early Morning Dressing in Progress",
    applicableStatuses: ["unavailable", "unconfirmed"],
  },
  {
    code: "SUPPLIER_DELAY",
    label: "Supplier / Farm Lot In Transit",
    applicableStatuses: ["unavailable", "unconfirmed"],
  },
  {
    code: "QUALITY_REJECT",
    label: "Quality / Hygiene Inspection Hold",
    applicableStatuses: ["unavailable", "unconfirmed"],
  },
  {
    code: "OTHER",
    label: "Other Operational Reason",
    applicableStatuses: ["available", "unavailable", "unconfirmed"],
  },
];

function isReasonApplicableForStatus(
  code: string | null | undefined,
  status: AvailabilityStatus
): boolean {
  if (!code) return false;
  const option = REASON_CODES.find((r) => r.code === code);
  return option ? option.applicableStatuses.includes(status) : false;
}

export default function AvailabilityManagementPage() {
  const { token } = useAdminAuth();
  const [products, setProducts] = useState<AdminAvailabilityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Update Status Modal State
  const [selectedProduct, setSelectedProduct] = useState<AdminAvailabilityItem | null>(null);
  const [newStatus, setNewStatus] = useState<AvailabilityStatus>("unconfirmed");
  const [reasonCode, setReasonCode] = useState<string>("");
  const [internalNotes, setInternalNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.getAvailabilityItems(token);
      setProducts(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load product availability data.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleOpenModal = (product: AdminAvailabilityItem) => {
    const initialStatus: AvailabilityStatus = product.availabilityStatus ?? "unconfirmed";
    setSelectedProduct(product);
    setNewStatus(initialStatus);
    setReasonCode(
      product.reasonCode && isReasonApplicableForStatus(product.reasonCode, initialStatus)
        ? product.reasonCode
        : ""
    );
    setInternalNotes(product.internalNotes ?? "");
    setFeedback(null);
  };

  const handleStatusChange = (targetStatus: AvailabilityStatus) => {
    setNewStatus(targetStatus);
    setReasonCode((prev) => (isReasonApplicableForStatus(prev, targetStatus) ? prev : ""));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;

    setIsSubmitting(true);
    setFeedback(null);

    const payload: AvailabilityPublishPayload = {
      productId: selectedProduct.productId,
      newStatus,
      reasonCode: reasonCode || undefined,
      internalNotes: internalNotes.trim() || undefined,
    };

    try {
      const res = await adminApi.publishAvailability(token, payload);
      setFeedback({
        type: "success",
        message: `Published availability transition (Log ID: ${res.logId.slice(0, 8)}...).`,
      });
      await loadProducts();
      setTimeout(() => {
        setSelectedProduct(null);
      }, 1500);
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || "Failed to publish availability transition.",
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
            Intraday Stock Availability
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage live stock availability states and operational butcher notes.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Link
            href="/admin/availability-history"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
          >
            <FileClock className="w-3.5 h-3.5 text-slate-500" />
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
            <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wide">Error</h4>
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

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search products by title or ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-transparent"
          />
        </div>

        <div className="text-xs text-slate-500 font-medium">
          Total Cuts: <span className="font-bold text-slate-900">{filteredProducts.length}</span>
        </div>
      </div>

      {/* Availability Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">Product Cut</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Packaging Type</th>
                <th className="py-3.5 px-4">Availability</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-brand-600" />
                      <span>Loading stock availability records...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    {products.length === 0
                      ? "No availability records returned by the server."
                      : "No products found matching your search."}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const effectiveLabel = formatEffectiveTimestamp(p.effectiveFrom);
                  const badgeLabel = getAvailabilityBadgeLabel(p);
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
                      <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                        {p.isCatchWeight ? "Catch-Weight Scale" : "Fixed Pack"} ({p.unitType})
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={badgeLabel} size="sm" />
                          {!p.isActive && <StatusBadge status="Inactive" size="sm" />}
                        </div>
                        {effectiveLabel ? (
                          <div className="text-[11px] text-slate-500">
                            Updated {effectiveLabel}
                            {p.reasonCode ? ` • ${p.reasonCode}` : ""}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">
                            No availability log recorded
                          </div>
                        )}
                        {p.internalNotes && (
                          <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                            {p.internalNotes}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        onClick={() => handleOpenModal(p)}
                        disabled={!p.isActive}
                        title={
                          p.isActive
                            ? "Update stock availability"
                            : "Activate product before updating availability"
                        }
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-red-50 text-brand-700 hover:bg-brand-600 hover:text-white rounded-lg text-xs font-semibold transition-colors border border-red-200 hover:border-brand-600 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Boxes className="w-3.5 h-3.5" />
                        <span>Update Stock</span>
                      </button>
                      <Link
                        href={`/admin/availability-history?product=${p.productId}`}
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-slate-50 text-slate-600 hover:bg-slate-200 rounded-lg text-xs font-semibold transition-colors"
                        title="View SCD Type-2 Availability Logs"
                      >
                        <FileClock className="w-3.5 h-3.5" />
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

      {/* Publish Stock Modal */}
      {selectedProduct && (
        <Modal
          isOpen={!!selectedProduct}
          onClose={() => !isSubmitting && setSelectedProduct(null)}
          title={`Update Stock: ${selectedProduct.name}`}
          description={`Product ID: ${selectedProduct.productId} • Atomic SCD Type-2 Transition`}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {feedback && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center space-x-2 ${
                  feedback.type === "success"
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-rose-50 text-rose-800 border border-rose-200"
                }`}
              >
                {feedback.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Target Availability State
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "available", label: "In Stock", icon: CheckCircle2, color: "text-emerald-600" },
                  { id: "unavailable", label: "Out of Stock", icon: XCircle, color: "text-rose-600" },
                  { id: "unconfirmed", label: "Unconfirmed", icon: HelpCircle, color: "text-amber-600" },
                ].map((s) => {
                  const Icon = s.icon;
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => handleStatusChange(s.id as AvailabilityStatus)}
                      className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1.5 transition-all ${
                        newStatus === s.id
                          ? "border-brand-600 bg-red-50/50 text-slate-900 ring-2 ring-brand-600"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <Icon className={`w-5 h-5 ${s.color}`} />
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="availability-reason-code"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1"
              >
                Structured Reason Code (Optional)
              </label>
              <select
                id="availability-reason-code"
                value={reasonCode}
                onChange={(e) => setReasonCode(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white"
              >
                <option value="">No reason code selected (Optional)</option>
                {REASON_CODES.filter((r) => r.applicableStatuses.includes(newStatus)).map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label} ({r.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Internal Butcher Notes (Optional)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                placeholder="e.g. 15 kg dressed ready on counter. Remaining lot chilling."
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Internal operational notes are suppressed from customer-facing catalog views.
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
                <span>Publish Stock State</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
