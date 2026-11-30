"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import {
  BarChart3,
  Boxes,
  FileClock,
  Grid,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  ShieldCheck,
  Tag,
  TrendingUp,
  Truck,
  Users,
  ExternalLink,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { name: "Overview", href: "/admin", icon: LayoutDashboard },
  { name: "Pricing", href: "/admin/pricing", icon: Tag },
  { name: "Availability", href: "/admin/availability", icon: Boxes },
  { name: "Price History", href: "/admin/price-history", icon: History },
  { name: "Availability History", href: "/admin/availability-history", icon: FileClock },
  { name: "Operational Reports", href: "/admin/reports", icon: BarChart3 },
  // Owner Only items:
  { name: "Products", href: "/admin/products", icon: Package, ownerOnly: true },
  { name: "Categories", href: "/admin/categories", icon: Grid, ownerOnly: true },
  { name: "Procurement", href: "/admin/procurement", icon: Truck, ownerOnly: true },
  { name: "Expenses", href: "/admin/expenses", icon: Receipt, ownerOnly: true },
  { name: "Staff Management", href: "/admin/staff", icon: Users, ownerOnly: true },
  { name: "Financial Analytics", href: "/admin/analytics", icon: TrendingUp, ownerOnly: true },
];

interface AdminSidebarProps {
  onNavigate?: () => void;
}

export function AdminSidebar({ onNavigate }: AdminSidebarProps) {
  const pathname = usePathname();
  const currentPath = pathname || "/admin";
  const { user, role, switchDemoRole, logout } = useAdminAuth();

  const isOwner = role === "owner";

  // Filter items based on authoritative role
  const visibleItems = NAV_ITEMS.filter((item) => !item.ownerOnly || isOwner);

  return (
    <aside className="w-64 bg-white border-r border-slate-200 flex flex-col h-full select-none">
      {/* Brand & Store Header */}
      <div className="p-5 border-b border-slate-100 flex items-center justify-between">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-brand-600 animate-pulse" />
            <span className="text-base font-extrabold tracking-tight text-slate-900 font-display">
              A1 CHICKEN CENTER
            </span>
          </div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase mt-0.5">
            Store Operations & Admin
          </p>
        </div>
      </div>

      {/* Role Pill Banner */}
      <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <ShieldCheck
            className={clsx(
              "w-4 h-4",
              isOwner ? "text-brand-600" : "text-amber-600"
            )}
          />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            {isOwner ? "Owner Portal" : "Staff Portal"}
          </span>
        </div>
        <span
          className={clsx(
            "text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md border",
            isOwner
              ? "bg-red-50 text-brand-700 border-red-200"
              : "bg-amber-50 text-amber-700 border-amber-200"
          )}
        >
          {role?.toUpperCase() || "STAFF"}
        </span>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Store Operations
        </div>
        {visibleItems
          .filter((item) => !item.ownerOnly)
          .map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/admin"
                ? currentPath === "/admin"
                : currentPath.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={clsx(
                  "flex items-center space-x-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                  isActive
                    ? "bg-red-50 text-brand-700 font-semibold border-l-4 border-brand-600 pl-2 shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                )}
              >
                <Icon className={clsx("w-4 h-4", isActive ? "text-brand-600" : "text-slate-400")} />
                <span>{item.name}</span>
              </Link>
            );
          })}

        {isOwner && (
          <>
            <div className="px-3 pt-5 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Commercial & Management
            </div>
            {visibleItems
              .filter((item) => item.ownerOnly)
              .map((item) => {
                const Icon = item.icon;
                const isActive = currentPath.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={clsx(
                      "flex items-center space-x-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                      isActive
                        ? "bg-red-50 text-brand-700 font-semibold border-l-4 border-brand-600 pl-2 shadow-xs"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                    )}
                  >
                    <Icon className={clsx("w-4 h-4", isActive ? "text-brand-600" : "text-slate-400")} />
                    <span>{item.name}</span>
                  </Link>
                );
              })}
          </>
        )}
      </nav>

      {/* Role Switcher (Interactive Inspection) & Footer */}
      <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
        <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs shadow-2xs">
          <div className="text-[10px] uppercase font-bold text-slate-400 mb-1.5">
            Role Simulator (Inspection)
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => switchDemoRole("staff")}
              className={clsx(
                "py-1 px-2 rounded text-[11px] font-semibold border transition-all",
                !isOwner
                  ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              )}
            >
              Staff View
            </button>
            <button
              onClick={() => switchDemoRole("owner")}
              className={clsx(
                "py-1 px-2 rounded text-[11px] font-semibold border transition-all",
                isOwner
                  ? "bg-brand-600 text-white border-brand-600 shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              )}
            >
              Owner View
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs pt-1">
          <Link
            href="/"
            className="flex items-center text-slate-500 hover:text-brand-600 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            <span>Store Front</span>
          </Link>
          <button
            onClick={logout}
            className="flex items-center text-slate-500 hover:text-rose-600 transition-colors"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5 mr-1" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

