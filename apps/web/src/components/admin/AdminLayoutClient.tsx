"use client";

import React, { useState } from "react";
import { AdminSidebar } from "./AdminSidebar";
import { AdminHeader } from "./AdminHeader";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { Lock, LogIn } from "lucide-react";

export function AdminLayoutClient({ children }: { children: React.ReactNode }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { isAuthenticated, isLoading, login, switchDemoRole } = useAdminAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-3 border-brand-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Loading Admin Session...
          </p>
        </div>
      </div>
    );
  }

  // Unauthenticated fallback gate
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-4">
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-8 max-w-md w-full shadow-2xl text-center">
          <div className="w-12 h-12 bg-red-900/50 text-brand-500 rounded-xl flex items-center justify-center mx-auto mb-4 border border-red-800">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold mb-1">Administrative Access Required</h2>
          <p className="text-xs text-slate-400 mb-6">
            Please authenticate with an active Store Owner or Operations Staff profile to access the management portal.
          </p>
          <div className="space-y-3">
            <button
              onClick={() => switchDemoRole("owner")}
              className="w-full py-2.5 px-4 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg text-sm transition-colors flex items-center justify-center space-x-2"
            >
              <LogIn className="w-4 h-4" />
              <span>Enter as Store Owner</span>
            </button>
            <button
              onClick={() => switchDemoRole("staff")}
              className="w-full py-2.5 px-4 bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold rounded-lg text-sm transition-colors flex items-center justify-center space-x-2 border border-slate-600"
            >
              <LogIn className="w-4 h-4" />
              <span>Enter as Operations Staff</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (Fixed Left) */}
      <div className="hidden lg:block fixed inset-y-0 left-0 z-40">
        <AdminSidebar />
      </div>

      {/* Mobile Drawer (Responsive Navigation) */}
      {isMobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          {/* Drawer content */}
          <div className="relative z-50 flex-1 max-w-xs w-full bg-white shadow-2xl">
            <AdminSidebar onNavigate={() => setIsMobileMenuOpen(false)} />
          </div>
        </div>
      )}

      {/* Main Layout Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <AdminHeader
          onMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          isMobileMenuOpen={isMobileMenuOpen}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
