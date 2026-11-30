"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertCircle,
  BarChart3,
  Boxes,
  CheckCircle2,
  Clock,
  HelpCircle,
  Package,
  RefreshCw,
  Tag,
  XCircle,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { OperationalStockReport } from "@/types/admin";
import { MetricCard } from "@/components/admin/MetricCard";

export default function OperationalReportsPage() {
  const { token } = useAdminAuth();
  const [data, setData] = useState<OperationalStockReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminApi.getOperationalReport(token);
      setData(res);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || "Failed to fetch operational stock report.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const activeCount = data?.activeProductsCount ?? 0;
  const inStockCount = data?.inStockCount ?? 0;
  const unconfirmedCount = data?.unconfirmedStockCount ?? 0;
  const unavailableCount = data?.unavailableCount ?? 0;
  const pendingPricesCount = data?.pendingPricesCount ?? 0;

  const stockRatio = activeCount > 0 ? Math.round((inStockCount / activeCount) * 100) : 0;
  const priceRatio =
    activeCount > 0 ? Math.round(((activeCount - pendingPricesCount) / activeCount) * 100) : 0;

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Operational Stock & Readiness Report
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Store inventory health metrics, confirmation status, and pricing readiness.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          {lastUpdated && (
            <span className="text-[11px] text-slate-400 hidden sm:inline-flex items-center">
              <Clock className="w-3 h-3 mr-1" />
              Report generated at{" "}
              {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          <button
            onClick={loadReport}
            disabled={isLoading}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Regenerate Report</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start space-x-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wide">
              Report Generation Error
            </h4>
            <p className="text-xs text-rose-700 mt-0.5">{error}</p>
          </div>
          <button
            onClick={loadReport}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricCard
          title="Active Cuts"
          value={data?.activeProductsCount ?? null}
          subtitle="Total enabled products"
          icon={Package}
          isLoading={isLoading}
        />
        <MetricCard
          title="In Stock"
          value={data?.inStockCount ?? null}
          subtitle="Ready for order prep"
          icon={CheckCircle2}
          badge="Available"
          badgeVariant="success"
          isLoading={isLoading}
        />
        <MetricCard
          title="Unconfirmed"
          value={data?.unconfirmedStockCount ?? null}
          subtitle="Pending butcher check"
          icon={HelpCircle}
          badge="Review"
          badgeVariant="warning"
          isLoading={isLoading}
        />
        <MetricCard
          title="Out of Stock"
          value={data?.unavailableCount ?? null}
          subtitle="Sold out / disabled"
          icon={XCircle}
          badge="Sold Out"
          badgeVariant="danger"
          isLoading={isLoading}
        />
        <MetricCard
          title="Pending Rates"
          value={data?.pendingPricesCount ?? null}
          subtitle="Null price state"
          icon={Tag}
          badge={pendingPricesCount > 0 ? "Action Required" : "100% Set"}
          badgeVariant={pendingPricesCount > 0 ? "warning" : "success"}
          isLoading={isLoading}
        />
      </div>

      {/* Health Progress Bars & Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Availability Readiness */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center space-x-2">
              <Boxes className="w-5 h-5 text-brand-600" />
              <h3 className="text-sm font-bold text-slate-900">Inventory Availability Ratio</h3>
            </div>
            <span className="text-sm font-extrabold text-slate-800">{stockRatio}% Ready</span>
          </div>

          <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden mb-4 flex">
            <div
              className="bg-emerald-500 h-full transition-all duration-500"
              style={{ width: `${activeCount > 0 ? (inStockCount / activeCount) * 100 : 0}%` }}
              title={`In Stock: ${inStockCount}`}
            />
            <div
              className="bg-amber-400 h-full transition-all duration-500"
              style={{ width: `${activeCount > 0 ? (unconfirmedCount / activeCount) * 100 : 0}%` }}
              title={`Unconfirmed: ${unconfirmedCount}`}
            />
            <div
              className="bg-rose-500 h-full transition-all duration-500"
              style={{ width: `${activeCount > 0 ? (unavailableCount / activeCount) * 100 : 0}%` }}
              title={`Unavailable: ${unavailableCount}`}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
              <span className="text-emerald-700 font-bold block">{inStockCount} Cuts</span>
              <span className="text-emerald-600 text-[11px]">Available</span>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-100">
              <span className="text-amber-700 font-bold block">{unconfirmedCount} Cuts</span>
              <span className="text-amber-600 text-[11px]">Unconfirmed</span>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-100">
              <span className="text-rose-700 font-bold block">{unavailableCount} Cuts</span>
              <span className="text-rose-600 text-[11px]">Out of Stock</span>
            </div>
          </div>
        </div>

        {/* Pricing Confirmation Health */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center space-x-2">
              <Tag className="w-5 h-5 text-brand-600" />
              <h3 className="text-sm font-bold text-slate-900">Pricing Confirmation Ratio</h3>
            </div>
            <span className="text-sm font-extrabold text-slate-800">{priceRatio}% Confirmed</span>
          </div>

          <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden mb-4">
            <div
              className="bg-brand-600 h-full transition-all duration-500"
              style={{ width: `${priceRatio}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-slate-900 font-bold block text-sm">
                {activeCount - pendingPricesCount} / {activeCount}
              </span>
              <span className="text-slate-500 text-[11px]">Confirmed Live Rates</span>
            </div>
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
              <span className="text-amber-800 font-bold block text-sm">
                {pendingPricesCount} Pending
              </span>
              <span className="text-amber-700 text-[11px]">Unconfirmed / Null Rates</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
