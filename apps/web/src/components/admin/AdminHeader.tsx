"use client";

import React, { useState } from "react";
import { LogOut, Menu, Shield, User, X } from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import clsx from "clsx";

interface AdminHeaderProps {
  onMenuToggle: () => void;
  isMobileMenuOpen: boolean;
}

export function AdminHeader({ onMenuToggle, isMobileMenuOpen }: AdminHeaderProps) {
  const { user, role, logout } = useAdminAuth();
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const isOwner = role === "owner";

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 shadow-2xs">
      {/* Mobile Hamburger & Title */}
      <div className="flex items-center space-x-3">
        <button
          onClick={onMenuToggle}
          className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
          aria-label="Toggle navigation menu"
        >
          {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>

        <div className="hidden sm:block">
          <div className="flex items-center space-x-2">
            <span className="text-sm font-bold text-slate-800">A1 CHICKEN CENTER</span>
            <span className="text-slate-300">/</span>
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Management System
            </span>
          </div>
        </div>
      </div>

      {/* User Info & Actions */}
      <div className="flex items-center space-x-3 sm:space-x-4">
        {/* Role Badge */}
        <div
          className={clsx(
            "flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider border",
            isOwner
              ? "bg-red-50 text-brand-700 border-red-200"
              : "bg-amber-50 text-amber-700 border-amber-200"
          )}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>{role ?? "STAFF"}</span>
        </div>

        {/* User Account Pill */}
        <div className="relative">
          <button
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            className="flex items-center space-x-2.5 p-1.5 rounded-lg hover:bg-slate-100 transition-colors focus:outline-none"
            aria-expanded={isProfileOpen}
            aria-label="User account menu"
          >
            <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs uppercase shadow-xs">
              {user?.fullName?.charAt(0) || "A"}
            </div>
            <div className="hidden md:block text-left text-xs">
              <div className="font-bold text-slate-800 leading-tight">
                {user?.fullName || "Administrator"}
              </div>
              <div className="text-slate-500 text-[11px] leading-tight">
                {user?.email || "admin@a1chickencenter.in"}
              </div>
            </div>
          </button>

          {/* Profile Dropdown Menu */}
          {isProfileOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 animate-fadeIn">
              <div className="px-4 py-2 border-b border-slate-100">
                <p className="text-xs font-bold text-slate-800">{user?.fullName}</p>
                <p className="text-[11px] text-slate-500">{user?.email}</p>
                <div className="mt-1">
                  <span
                    className={clsx(
                      "text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded border",
                      isOwner
                        ? "bg-red-50 text-brand-700 border-red-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    )}
                  >
                    Role: {role}
                  </span>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsProfileOpen(false);
                  logout();
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 flex items-center space-x-2 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out from dashboard</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
