"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";

interface OwnerGuardProps {
  children: React.ReactNode;
  featureTitle?: string;
}

export function OwnerGuard({ children, featureTitle = "This feature" }: OwnerGuardProps) {
  const { role } = useAdminAuth();

  if (role !== "owner") {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center max-w-2xl mx-auto my-8 shadow-xs animate-fadeIn">
        <div className="w-14 h-14 bg-red-50 text-brand-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-red-100">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-2">
          Store Owner Privilege Required
        </h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto mb-6 leading-relaxed">
          {featureTitle} is restricted strictly to verified Store Owners. Operations Staff accounts cannot access commercial management, catalog modification, staff accounts, or procurement records.
        </p>

        <div className="flex items-center justify-center">
          <Link
            href="/admin"
            className="inline-flex items-center justify-center space-x-2 px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Overview</span>
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
