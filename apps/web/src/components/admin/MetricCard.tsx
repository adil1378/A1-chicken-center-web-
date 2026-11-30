"use client";

import React from "react";
import clsx from "clsx";
import { LucideIcon } from "lucide-react";

interface MetricCardProps {
  title: string;
  value: string | number | null;
  subtitle?: string;
  icon?: LucideIcon;
  badge?: string;
  badgeVariant?: "success" | "warning" | "danger" | "neutral";
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  badge,
  badgeVariant = "neutral",
  isLoading = false,
  error = null,
  onRetry,
}: MetricCardProps) {
  if (isLoading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm animate-pulse">
        <div className="flex items-center justify-between mb-3">
          <div className="h-4 bg-slate-200 rounded w-28" />
          <div className="w-9 h-9 bg-slate-200 rounded-lg" />
        </div>
        <div className="h-8 bg-slate-200 rounded w-20 mb-2" />
        <div className="h-3 bg-slate-100 rounded w-36" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl border border-rose-200 p-5 shadow-sm flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-rose-600">
              {title}
            </span>
            {Icon && (
              <div className="p-2 bg-rose-50 text-rose-600 rounded-lg">
                <Icon className="w-5 h-5" />
              </div>
            )}
          </div>
          <p className="text-xs text-rose-700 mb-3">{error}</p>
        </div>
        {onRetry && (
          <button
            onClick={onRetry}
            className="text-xs font-semibold text-rose-600 hover:text-rose-800 underline self-start"
          >
            Retry Loading
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {title}
        </span>
        {Icon && (
          <div className="p-2.5 bg-red-50 text-brand-600 rounded-lg border border-red-100">
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>

      <div className="flex items-baseline space-x-2">
        <span className="text-2xl font-bold tracking-tight text-slate-900">
          {value !== null && value !== undefined ? value : "—"}
        </span>
        {badge && (
          <span
            className={clsx(
              "text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider border",
              badgeVariant === "success" && "bg-emerald-50 text-emerald-700 border-emerald-200",
              badgeVariant === "warning" && "bg-amber-50 text-amber-700 border-amber-200",
              badgeVariant === "danger" && "bg-rose-50 text-rose-700 border-rose-200",
              badgeVariant === "neutral" && "bg-slate-100 text-slate-600 border-slate-200"
            )}
          >
            {badge}
          </span>
        )}
      </div>

      {subtitle && <p className="text-xs text-slate-500 mt-1.5">{subtitle}</p>}
    </div>
  );
}

