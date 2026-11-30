"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  DollarSign,
  PieChart,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Truck,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { FinancialAnalyticsReport } from "@/types/admin";
import { OwnerGuard } from "@/components/admin/OwnerGuard";
import { MetricCard } from "@/components/admin/MetricCard";

export default function FinancialAnalyticsPage() {
  return (
    <OwnerGuard featureTitle="Commercial Financial Analytics">
      <FinancialAnalyticsContent />
    </OwnerGuard>
  );
}

function FinancialAnalyticsContent() {
  const { token } = useAdminAuth();

  // Initial window: start of current month to today
  const today = new Date();
  const defaultStart = new Date(today.getFullYear(), today.getMonth(), 1)
    .toISOString()
    .split("T")[0];
  const defaultEnd = today.toISOString().split("T")[0];

  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);

  const [data, setData] = useState<FinancialAnalyticsReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminApi.getFinancialAnalytics(token, startDate, endDate);
      setData(res);
    } catch (err: any) {
      setError(err?.message || "Failed to load financial analytics from server.");
    } finally {
      setIsLoading(false);
    }
  }, [token, startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const procurementTotal = data?.procurementTotal ?? 0;
  const opexTotal = data?.operatingExpensesTotal ?? 0;
  const totalExpenditure = data?.estimatedTotalExpenditure ?? procurementTotal + opexTotal;

  const procurementPct =
    totalExpenditure > 0 ? Math.round((procurementTotal / totalExpenditure) * 100) : 0;
  const opexPct = totalExpenditure > 0 ? Math.round((opexTotal / totalExpenditure) * 100) : 0;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Commercial Financial Analytics
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Audited financial expenditure aggregation (Procurement lots + OPEX) powered by PostgreSQL stored procedures.
          </p>
        </div>

        <button
          onClick={loadAnalytics}
          disabled={isLoading}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>Refresh Analytics</span>
        </button>
      </div>

      {/* Date Range Selector */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">From:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">To:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <button
            onClick={loadAnalytics}
            disabled={isLoading}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition-colors"
          >
            Apply Window
          </button>
        </div>

        {data && (
          <div className="text-xs text-slate-500 font-medium">
            Window: <strong className="text-slate-900">{data.period.days} days</strong> • Status:{" "}
            <span className="font-bold text-brand-600 uppercase">
              {data.commercialStatus.replace("_", " ")}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start space-x-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wide">
              Financial Query Alert
            </h4>
            <p className="text-xs text-rose-700 mt-0.5">{error}</p>
          </div>
          <button
            onClick={loadAnalytics}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          title="Procurement Spend"
          value={`₹${procurementTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}
          subtitle={`${procurementPct}% of period expenditure`}
          icon={Truck}
          isLoading={isLoading}
        />
        <MetricCard
          title="Operating Expenses"
          value={`₹${opexTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}
          subtitle={`${opexPct}% of period expenditure`}
          icon={DollarSign}
          isLoading={isLoading}
        />
        <MetricCard
          title="Total Outflow"
          value={`₹${totalExpenditure.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}
          subtitle="Total recorded store expenses"
          icon={TrendingUp}
          badge="Commercial Outflow"
          badgeVariant="danger"
          isLoading={isLoading}
        />
      </div>

      {/* Visual Expenditure Distribution */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <PieChart className="w-5 h-5 text-brand-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Commercial Expenditure Breakdown
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {startDate} to {endDate}
          </span>
        </div>

        {/* Visual Bar */}
        <div className="w-full bg-slate-100 rounded-full h-4 overflow-hidden flex">
          <div
            className="bg-brand-600 h-full transition-all duration-500"
            style={{ width: `${procurementPct}%` }}
            title={`Procurement: ${procurementPct}%`}
          />
          <div
            className="bg-slate-700 h-full transition-all duration-500"
            style={{ width: `${opexPct}%` }}
            title={`OPEX: ${opexPct}%`}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-xl bg-red-50/50 border border-red-100 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-brand-800 uppercase block">
                Raw Broiler Procurement
              </span>
              <span className="text-xs text-slate-500">Live poultry lot purchases from farms</span>
            </div>
            <div className="text-right">
              <span className="font-mono font-bold text-base text-brand-700">
                ₹{procurementTotal.toLocaleString("en-IN")}
              </span>
              <span className="text-[11px] text-slate-500 block font-semibold">
                {procurementPct}% of total
              </span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-slate-800 uppercase block">
                Operating Expenses (OPEX)
              </span>
              <span className="text-xs text-slate-500">Ice blocks, power, labor, packaging</span>
            </div>
            <div className="text-right">
              <span className="font-mono font-bold text-base text-slate-900">
                ₹{opexTotal.toLocaleString("en-IN")}
              </span>
              <span className="text-[11px] text-slate-500 block font-semibold">
                {opexPct}% of total
              </span>
            </div>
          </div>
        </div>

        {data?.notes && (
          <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600">
            <strong>Server Accounting Note:</strong> {data.notes}
          </div>
        )}
      </div>
    </div>
  );
}
