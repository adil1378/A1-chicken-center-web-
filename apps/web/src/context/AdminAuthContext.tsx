"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { AdminRole, AuthUser } from "@/types/admin";

interface AdminAuthContextType {
  user: AuthUser | null;
  role: AdminRole | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (token: string, user: AuthUser) => void;
  logout: () => void;
  switchDemoRole: (newRole: AdminRole) => void;
}

const STORAGE_KEY = "a1_admin_auth_session";

// Standard demo profiles for local testing & interactive role inspection
export const DEMO_OWNER: AuthUser = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "owner@a1chickencenter.in",
  role: "owner",
  fullName: "Aadil Qureshi (Store Owner)",
  isActive: true,
  token: "demo-owner-jwt-token",
};

export const DEMO_STAFF: AuthUser = {
  id: "22222222-2222-2222-2222-222222222222",
  email: "butcher@a1chickencenter.in",
  role: "staff",
  fullName: "Asif Bhai (Operations Staff)",
  isActive: true,
  token: "demo-staff-jwt-token",
};

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as AuthUser;
        if (parsed && parsed.token && parsed.role) {
          setUser(parsed);
          setIsLoading(false);
          return;
        }
      }
    } catch {
      // Fallback
    }

    // Default to DEMO_OWNER for instant local productivity
    setUser(DEMO_OWNER);
    setIsLoading(false);
  }, []);

  const login = (token: string, newUser: AuthUser) => {
    const sessionUser = { ...newUser, token };
    setUser(sessionUser);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessionUser));
    } catch {
      // Storage unavailable
    }
  };

  const logout = () => {
    setUser(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage unavailable
    }
  };

  const switchDemoRole = (newRole: AdminRole) => {
    const targetUser = newRole === "owner" ? DEMO_OWNER : DEMO_STAFF;
    login(targetUser.token, targetUser);
  };

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        role: user?.role ?? null,
        token: user?.token ?? null,
        isAuthenticated: !!user && user.isActive,
        isLoading,
        login,
        logout,
        switchDemoRole,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error("useAdminAuth must be used within an AdminAuthProvider");
  }
  return context;
}
