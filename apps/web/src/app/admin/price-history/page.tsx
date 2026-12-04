"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  RefreshCw,
  Tag,
  User,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { AdminPricingItem, PriceHistoryItem } from "@/types/admin";
import { StatusBadge } from "@/components/admin/StatusBadge";

export default function PriceHistoryPage() {
  const searchParams = useSearchParams();
  const initialProduct = searchParams.get("product") || "curry-cut-skinless";

  const { token } = useAdminAuth();
  const [products, setProducts] = useState<AdminPricingItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProduct);
  const [historyItems, setHistoryItems] = useState<PriceHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load products list for dropdown (Staff & Owner accessible)
  useEffect(() => {
    adminApi
      .getPricingItems(token)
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
      const data = await adminApi.getPriceHistory(token, selectedProductId, 100);
      setHistoryItems(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load SCD Type-2 price audit logs.");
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
            SCD Type-2 Price History Audit
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Chronological audit trail of all intraday price adjustments, timestamps, and staff actors.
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
                {p.name} ({p.productId}) — per {p.unitType}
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
            <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wide">Audit Error</h4>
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

      {/* History Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">State</th>
                <th className="py-3.5 px-4">Price / Rate</th>
                <th className="py-3.5 px-4">Effective Window</th>
                <th className="py-3.5 px-4">Reason For Change</th>
                <th className="py-3.5 px-4">Updated By (UUID)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-brand-600" />
                      <span>Fetching SCD Type-2 price audit logs...</span>
                    </div>
                  </td>
                </tr>
              ) : historyItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    No price transition records found for this product.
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
                          Historical
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {item.pricePerUnit !== null ? (
                        <div className="font-mono font-bold text-sm text-slate-900">
                          ₹{item.pricePerUnit.toFixed(2)}{" "}
                          <span className="text-xs text-slate-500 font-normal">
                            / {item.pricingUnit}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          Unconfirmed (NULL)
                        </span>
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
                    <td className="py-3.5 px-4">
                      <span className="text-slate-800">
                        {item.reasonForChange || (
                          <span className="text-slate-400 italic">No reason provided</span>
                        )}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500">
                      {item.updatedBy ? (
                        <span title={item.updatedBy}>{item.updatedBy.slice(0, 13)}...</span>
                      ) : (
                        <span className="text-slate-400 italic">System Seed / Initial</span>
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
