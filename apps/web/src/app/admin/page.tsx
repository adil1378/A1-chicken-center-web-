"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock,
  DollarSign,
  HelpCircle,
  Package,
  RefreshCw,
  ShoppingBag,
  Tag,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { FinancialAnalyticsReport, OperationalStockReport } from "@/types/admin";
import { MetricCard } from "@/components/admin/MetricCard";
import { getLocalMonthToDateRange } from "@/utils/localDate";

export default function AdminDashboardPage() {
  const { role, token } = useAdminAuth();
  const isOwner = role === "owner";

  const [operationalData, setOperationalData] = useState<OperationalStockReport | null>(null);
  const [financialData, setFinancialData] = useState<FinancialAnalyticsReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      // 1. Operational Report (Staff & Owner)
      const opReport = await adminApi.getOperationalReport(token);
      setOperationalData(opReport);

      // 2. Owner-Only Financial Summary (Strictly conditional)
      if (isOwner) {
        const { startDate: start, endDate: end } = getLocalMonthToDateRange();
        try {
          const finReport = await adminApi.getFinancialAnalytics(token, start, end);
          setFinancialData(finReport);
        } catch {
          // Non-blocking if financial baseline is pending
        }
      }
      setLastRefreshed(new Date());
    } catch (err: any) {
      setError(err?.message || "Failed to load dashboard metrics from server.");
    } finally {
      setIsLoading(false);
    }
  }, [token, isOwner]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Page Title & Status Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Store Operations Overview
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time daily inventory health, price verification, and shop metrics.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          {lastRefreshed && (
            <span className="text-[11px] text-slate-400 hidden sm:inline-flex items-center">
              <Clock className="w-3 h-3 mr-1" />
              Updated {lastRefreshed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
          )}
          <button
            onClick={loadData}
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
            <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wide">
              Data Synchronization Alert
            </h4>
            <p className="text-xs text-rose-700 mt-0.5">{error}</p>
          </div>
          <button
            onClick={loadData}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* 1. Operational Health Cards (Available to All Roles) */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Catalog & Inventory Readiness
          </h2>
          <Link
            href="/admin/reports"
            className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center"
          >
            <span>Full Operational Report</span>
            <ArrowRight className="w-3 h-3 ml-1" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            title="Active Products"
            value={operationalData?.activeProductsCount ?? null}
            subtitle="Enabled items in shop catalog"
            icon={Package}
            isLoading={isLoading}
          />
          <MetricCard
            title="In-Stock & Ready"
            value={operationalData?.inStockCount ?? null}
            subtitle="Confirmed available for orders"
            icon={CheckCircle2}
            badge="Available"
            badgeVariant="success"
            isLoading={isLoading}
          />
          <MetricCard
            title="Unconfirmed Stock"
            value={operationalData?.unconfirmedStockCount ?? null}
            subtitle="Awaiting morning butchery count"
            icon={HelpCircle}
            badge="Action Needed"
            badgeVariant="warning"
            isLoading={isLoading}
          />
          <MetricCard
            title="Pending Prices"
            value={operationalData?.pendingPricesCount ?? null}
            subtitle="Products with null/unconfirmed rates"
            icon={Tag}
            badge={
              (operationalData?.pendingPricesCount ?? 0) > 0 ? "Review Rates" : "All Confirmed"
            }
            badgeVariant={(operationalData?.pendingPricesCount ?? 0) > 0 ? "warning" : "success"}
            isLoading={isLoading}
          />
        </div>
      </section>

      {/* 2. Owner-Only Commercial Financial Overview */}
      {isOwner && (
        <section className="pt-2">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-2">
              <span className="w-2 h-2 rounded-full bg-brand-600" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Commercial Financial Analytics (Owner Only)
              </h2>
            </div>
            <Link
              href="/admin/analytics"
              className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center"
            >
              <span>View Financial Details</span>
              <ArrowRight className="w-3 h-3 ml-1" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <MetricCard
              title="Broiler Procurement"
              value={
                financialData
                  ? `₹${financialData.procurementExpenditureInr.toLocaleString("en-IN")}`
                  : "—"
              }
              subtitle="Raw poultry batch procurement outlay"
              icon={Truck}
              isLoading={isLoading}
            />
            <MetricCard
              title="Operating Expenses"
              value={
                financialData
                  ? `₹${financialData.operatingExpensesInr.toLocaleString("en-IN")}`
                  : "—"
              }
              subtitle="Utilities, ice, labor, packaging (OPEX)"
              icon={DollarSign}
              isLoading={isLoading}
            />
            <MetricCard
              title="Net Profit Status"
              value={
                financialData && financialData.netProfitInr != null
                  ? `₹${financialData.netProfitInr.toLocaleString("en-IN")}`
                  : "Insufficient Data"
              }
              subtitle={financialData?.auditNote || "Awaiting Phase 5 verified sales & COGS"}
              icon={TrendingUp}
              badge={financialData?.profitStatus?.replace(/_/g, " ") || "Pending"}
              badgeVariant={
                financialData != null && financialData.netProfitInr != null
                  ? "success"
                  : "warning"
              }
              isLoading={isLoading}
            />
          </div>
        </section>
      )}

      {/* 3. Operational Quick Action Shortcuts */}
      <section className="pt-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-4">
          Quick Operational Actions
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Link
            href="/admin/pricing"
            className="p-5 bg-white border border-slate-200 rounded-xl hover:border-brand-600 hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="p-2.5 bg-red-50 text-brand-600 rounded-lg group-hover:bg-brand-600 group-hover:text-white transition-colors">
                <Tag className="w-5 h-5" />
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-brand-600 transition-colors" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition-colors">
              Intraday Price Publishing
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Publish market rates per kg or tray with atomic SCD Type-2 history.
            </p>
          </Link>

          <Link
            href="/admin/availability"
            className="p-5 bg-white border border-slate-200 rounded-xl hover:border-brand-600 hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="p-2.5 bg-red-50 text-brand-600 rounded-lg group-hover:bg-brand-600 group-hover:text-white transition-colors">
                <Boxes className="w-5 h-5" />
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-brand-600 transition-colors" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition-colors">
              Stock Availability Controls
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Toggle live inventory status (Available, Out of Stock, Unconfirmed).
            </p>
          </Link>

          <Link
            href="/admin/price-history"
            className="p-5 bg-white border border-slate-200 rounded-xl hover:border-brand-600 hover:shadow-md transition-all group"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="p-2.5 bg-slate-100 text-slate-600 rounded-lg group-hover:bg-slate-800 group-hover:text-white transition-colors">
                <Clock className="w-5 h-5" />
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-900 transition-colors" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 group-hover:text-slate-800 transition-colors">
              Audit Price History
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Inspect chronological audit records, change reasons, and staff actors.
            </p>
          </Link>

          {isOwner && (
            <>
              <Link
                href="/admin/products"
                className="p-5 bg-white border border-slate-200 rounded-xl hover:border-brand-600 hover:shadow-md transition-all group"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="p-2.5 bg-red-50 text-brand-600 rounded-lg group-hover:bg-brand-600 group-hover:text-white transition-colors">
                    <Package className="w-5 h-5" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-brand-600 transition-colors" />
                </div>
                <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition-colors">
                  Product Catalog Management
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Add cuts, edit packaging constraints, and manage sort orders.
                </p>
              </Link>

              <Link
                href="/admin/procurement"
                className="p-5 bg-white border border-slate-200 rounded-xl hover:border-brand-600 hover:shadow-md transition-all group"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="p-2.5 bg-red-50 text-brand-600 rounded-lg group-hover:bg-brand-600 group-hover:text-white transition-colors">
                    <Truck className="w-5 h-5" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-brand-600 transition-colors" />
                </div>
                <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition-colors">
                  Broiler Lot Procurement
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Record supplier intake, live weights, and dressed yield ratios.
                </p>
              </Link>

              <Link
                href="/admin/staff"
                className="p-5 bg-white border border-slate-200 rounded-xl hover:border-brand-600 hover:shadow-md transition-all group"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="p-2.5 bg-red-50 text-brand-600 rounded-lg group-hover:bg-brand-600 group-hover:text-white transition-colors">
                    <Users className="w-5 h-5" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-brand-600 transition-colors" />
                </div>
                <h3 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition-colors">
                  Staff & Role Accounts
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Manage butcher accounts, promote staff, and protect owner status.
                </p>
              </Link>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
