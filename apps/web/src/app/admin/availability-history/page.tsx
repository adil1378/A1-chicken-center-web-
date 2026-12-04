"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  Clock,
  FileClock,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { AdminAvailabilityItem, AvailabilityHistoryItem } from "@/types/admin";
import { StatusBadge } from "@/components/admin/StatusBadge";

export default function AvailabilityHistoryPage() {
  const searchParams = useSearchParams();
  const initialProduct = searchParams.get("product") || "curry-cut-skinless";

  const { token } = useAdminAuth();
  const [products, setProducts] = useState<AdminAvailabilityItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProduct);
  const [historyItems, setHistoryItems] = useState<AvailabilityHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load products list for dropdown (Staff & Owner accessible)
  useEffect(() => {
    adminApi
      .getAvailabilityItems(token)
      .then((data) => {
        setProducts(data);
        if (data.length > 0 && !data.some((p) => p.productId === selectedProductId)) {
          setSelectedProductId(data[0].productId);
        }
      })
      .catch(() => {});
  }, [token, selectedProductId]);

  const loadHistory = useCallback(async () => {
    if (!selectedProductId) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.getAvailabilityHistory(token, selectedProductId, 100);
      setHistoryItems(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load availability transition audit logs.");
    } finally {
      setIsLoading(false);
    }
  }, [token, selectedProductId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Stock Availability Audit History
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Chronological log of inventory transitions, internal butcher notes, and reason codes.
          </p>
        </div>

        <button
          onClick={loadHistory}
          disabled={isLoading}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>Refresh Audit Logs</span>
        </button>
      </div>

      {/* Product Selection Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-3 w-full sm:w-auto">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500 shrink-0">
            Select Product Cut:
          </label>
          <select
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            className="w-full sm:w-72 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white"
          >
            {products.map((p) => (
              <option key={p.productId} value={p.productId}>
                {p.name} ({p.productId})
              </option>
            ))}
          </select>
        </div>

        <div className="text-xs text-slate-500">
          Total Recorded Transitions:{" "}
          <span className="font-bold text-slate-900">{historyItems.length}</span>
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
            onClick={loadHistory}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">State</th>
                <th className="py-3.5 px-4">Stock Status</th>
                <th className="py-3.5 px-4">Reason Code</th>
                <th className="py-3.5 px-4">Internal Butcher Notes</th>
                <th className="py-3.5 px-4">Effective Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-brand-600" />
                      <span>Fetching stock availability history...</span>
                    </div>
                  </td>
                </tr>
              ) : historyItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    No availability transition logs found for this cut.
                  </td>
                </tr>
              ) : (
                historyItems.map((item) => (
                  <tr
                    key={item.id}
                    className={`hover:bg-slate-50/75 transition-colors ${
                      item.isCurrent ? "bg-red-50/20" : ""
                    }`}
                  >
                    <td className="py-3.5 px-4">
                      {item.isCurrent ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                          Current Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-slate-100 text-slate-600">
                          Archived
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={item.status} size="sm" />
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono text-xs font-semibold text-slate-800">
                        {item.reasonCode || "—"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      {item.internalNotes ? (
                        <p className="text-slate-800 italic truncate" title={item.internalNotes}>
                          &quot;{item.internalNotes}&quot;
                        </p>
                      ) : (
                        <span className="text-slate-400 italic">No notes</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px]">
                      <div>
                        <span className="text-slate-400">From: </span>
                        {new Date(item.effectiveFrom).toLocaleString()}
                      </div>
                      {item.effectiveTo ? (
                        <div className="text-slate-500">
                          <span className="text-slate-400">To: </span>
                          {new Date(item.effectiveTo).toLocaleString()}
                        </div>
                      ) : (
                        <div className="text-emerald-600 font-semibold">Open-ended (Present)</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
