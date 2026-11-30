"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  DollarSign,
  Plus,
  RefreshCw,
  Search,
  Truck,
  Weight,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { PurchaseBatch, PurchaseBatchCreatePayload } from "@/types/admin";
import { Modal } from "@/components/admin/Modal";
import { OwnerGuard } from "@/components/admin/OwnerGuard";
import { MetricCard } from "@/components/admin/MetricCard";

export default function ProcurementPage() {
  return (
    <OwnerGuard featureTitle="Raw Broiler Procurement">
      <ProcurementContent />
    </OwnerGuard>
  );
}

function ProcurementContent() {
  const { token } = useAdminAuth();
  const [batches, setBatches] = useState<PurchaseBatch[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Create Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const [form, setForm] = useState<PurchaseBatchCreatePayload>({
    batchDate: new Date().toISOString().split("T")[0],
    supplierName: "",
    supplierInvoiceRef: "",
    birdCount: undefined,
    liveWeightKg: 0,
    totalPurchaseCost: 0,
    actualDressedWeightKg: undefined,
    recordedWasteKg: undefined,
    notes: "",
  });

  const loadBatches = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.getPurchaseBatches(token);
      setBatches(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load procurement records.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);

    if (form.liveWeightKg <= 0 || form.totalPurchaseCost <= 0) {
      setFeedback({
        type: "error",
        message: "Live weight and total purchase cost must be positive numbers.",
      });
      setIsSubmitting(false);
      return;
    }

    try {
      await adminApi.createPurchaseBatch(token, form);
      setFeedback({ type: "success", message: "Procurement lot recorded successfully." });
      await loadBatches();
      setTimeout(() => {
        setIsModalOpen(false);
        setFeedback(null);
        setForm({
          batchDate: new Date().toISOString().split("T")[0],
          supplierName: "",
          supplierInvoiceRef: "",
          liveWeightKg: 0,
          totalPurchaseCost: 0,
          notes: "",
        });
      }, 1200);
    } catch (err: any) {
      setFeedback({ type: "error", message: err?.message || "Failed to record procurement lot." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalCostAll = batches.reduce((acc, b) => acc + (b.totalPurchaseCost || 0), 0);
  const totalWeightAll = batches.reduce((acc, b) => acc + (b.liveWeightKg || 0), 0);
  const totalBirdsAll = batches.reduce((acc, b) => acc + (b.birdCount || 0), 0);

  const filteredBatches = batches.filter(
    (b) =>
      b.supplierName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (b.supplierInvoiceRef &&
        b.supplierInvoiceRef.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Raw Broiler Lot Procurement
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Record supplier farm lots, live intake weights, and track effective cost per kg.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => {
              setIsModalOpen(true);
              setFeedback(null);
            }}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record Procurement Lot</span>
          </button>
          <button
            onClick={loadBatches}
            disabled={isLoading}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50"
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
            onClick={loadBatches}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          title="Total Procurement Spend"
          value={`₹${totalCostAll.toLocaleString("en-IN")}`}
          subtitle={`${batches.length} lots purchased`}
          icon={DollarSign}
          isLoading={isLoading}
        />
        <MetricCard
          title="Total Live Weight"
          value={`${totalWeightAll.toLocaleString("en-IN")} kg`}
          subtitle="Total live broiler intake"
          icon={Weight}
          isLoading={isLoading}
        />
        <MetricCard
          title="Total Bird Count"
          value={`${totalBirdsAll.toLocaleString("en-IN")} Birds`}
          subtitle="Raw intake poultry head count"
          icon={Truck}
          isLoading={isLoading}
        />
      </div>

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by supplier name or invoice ref..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-transparent"
          />
        </div>
        <div className="text-xs text-slate-500 font-medium">
          Showing <strong className="text-slate-900">{filteredBatches.length}</strong> batches
        </div>
      </div>

      {/* Batches Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">Date & Invoice</th>
                <th className="py-3.5 px-4">Supplier / Farm</th>
                <th className="py-3.5 px-4">Intake (Birds & Weight)</th>
                <th className="py-3.5 px-4">Total Cost</th>
                <th className="py-3.5 px-4">Effective Cost/Kg</th>
                <th className="py-3.5 px-4">Dressed & Waste</th>
                <th className="py-3.5 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-brand-600" />
                      <span>Loading procurement batches...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredBatches.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No procurement batches recorded.
                  </td>
                </tr>
              ) : (
                filteredBatches.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/75 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{b.batchDate}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {b.supplierInvoiceRef || "No invoice ref"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-800">{b.supplierName}</td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{b.liveWeightKg} kg</div>
                      <div className="text-[11px] text-slate-500">
                        {b.birdCount ? `${b.birdCount} birds` : "Count not logged"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                      ₹{b.totalPurchaseCost.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-bold text-xs px-2 py-0.5 bg-red-50 text-brand-700 border border-red-200 rounded">
                        ₹
                        {b.effectiveCostPerKg !== null && b.effectiveCostPerKg !== undefined
                          ? b.effectiveCostPerKg.toFixed(2)
                          : (b.totalPurchaseCost / (b.liveWeightKg || 1)).toFixed(2)}
                        /kg
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[11px]">
                      <div>Dressed: {b.actualDressedWeightKg ? `${b.actualDressedWeightKg} kg` : "—"}</div>
                      <div className="text-slate-400">Waste: {b.recordedWasteKg ? `${b.recordedWasteKg} kg` : "—"}</div>
                    </td>
                    <td className="py-3.5 px-4 max-w-xs text-slate-500 truncate" title={b.notes || ""}>
                      {b.notes || <span className="text-slate-300 italic">—</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Modal */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => !isSubmitting && setIsModalOpen(false)}
          title="Record Raw Broiler Procurement Lot"
          description="Logs new supplier intake, live weight, invoice cost, and computes effective rate per kg."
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Procurement Date
                </label>
                <input
                  type="date"
                  required
                  value={form.batchDate}
                  onChange={(e) => setForm((prev) => ({ ...prev, batchDate: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Supplier Invoice Ref
                </label>
                <input
                  type="text"
                  placeholder="e.g. INV-2026-9901"
                  value={form.supplierInvoiceRef ?? ""}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, supplierInvoiceRef: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Supplier Farm / Vendor Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Baramati Agro Farm, Venkateshwara Hatcheries"
                value={form.supplierName}
                onChange={(e) => setForm((prev) => ({ ...prev, supplierName: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Bird Count
                </label>
                <input
                  type="number"
                  min="1"
                  placeholder="e.g. 500"
                  value={form.birdCount ?? ""}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      birdCount: e.target.value ? parseInt(e.target.value) : undefined,
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Live Wt (kg)*
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="e.g. 1100.0"
                  value={form.liveWeightKg || ""}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      liveWeightKg: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Total Cost (₹)*
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="e.g. 121000.0"
                  value={form.totalPurchaseCost || ""}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      totalPurchaseCost: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            {form.liveWeightKg > 0 && form.totalPurchaseCost > 0 && (
              <div className="p-3 bg-red-50/60 border border-red-200 rounded-lg text-xs flex items-center justify-between">
                <span className="text-slate-600 font-semibold">Derived Effective Cost Per Kg:</span>
                <span className="font-mono font-bold text-sm text-brand-700">
                  ₹{(form.totalPurchaseCost / form.liveWeightKg).toFixed(2)} / kg
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Actual Dressed Wt (kg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="e.g. 770.0"
                  value={form.actualDressedWeightKg ?? ""}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      actualDressedWeightKg: e.target.value ? parseFloat(e.target.value) : undefined,
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Waste / Loss (kg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 330.0"
                  value={form.recordedWasteKg ?? ""}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      recordedWasteKg: e.target.value ? parseFloat(e.target.value) : undefined,
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Batch Notes (Optional)
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Batch quality healthy, plumage clean, standard yield."
                value={form.notes ?? ""}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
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
                <span>Record Procurement Lot</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
