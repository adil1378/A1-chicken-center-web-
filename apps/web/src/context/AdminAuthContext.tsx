"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AdminRole, AuthUser } from "@/types/admin";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabaseClient";
import { adminApi, ApiError } from "@/services/adminApi";

interface AdminAuthContextType {
  user: AuthUser | null;
  role: AdminRole | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isConfigured: boolean;
  authError: string | null;
  signInWithPassword: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const LEGACY_DEMO_STORAGE_KEY = "a1_admin_auth_session";

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

function toSafeAuthErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return "Your session has expired or is invalid. Please sign in again.";
    }
    if (err.status === 403) {
      return "This account does not have active store administrator permissions.";
    }
    return "Unable to verify administrator account with the server.";
  }
  return "Authentication verification failed. Please check your connection and try again.";
}

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const verificationSeqRef = useRef(0);
  const configured = isSupabaseConfigured();

  const clearSessionState = useCallback((errorMsg: string | null = null) => {
    try {
      localStorage.removeItem(LEGACY_DEMO_STORAGE_KEY);
    } catch {
      // Storage unavailable
    }
    if (mountedRef.current) {
      setUser(null);
      setToken(null);
      setAuthError(errorMsg);
    }
  }, []);

  const verifyAndApplySession = useCallback(
    async (session: Session | null): Promise<boolean> => {
      const seq = ++verificationSeqRef.current;

      if (!session || !session.access_token) {
        if (seq === verificationSeqRef.current) {
          clearSessionState(null);
        }
        return false;
      }

      try {
        // Strictly resolve role and active status from authoritative FastAPI /admin/me endpoint
        const verified = await adminApi.getCurrentAdminSession(session.access_token);
        if (!mountedRef.current || seq !== verificationSeqRef.current) {
          return false;
        }

        if (!verified.isActive || (verified.role !== "owner" && verified.role !== "staff")) {
          const client = getSupabaseBrowserClient();
          await client?.auth.signOut();
          clearSessionState("This account does not have active store administrator permissions.");
          return false;
        }

        setUser({
          id: verified.id,
          email: verified.email || session.user?.email || "",
          role: verified.role,
          fullName: verified.fullName,
          isActive: verified.isActive,
        });
        setToken(session.access_token);
        setAuthError(null);
        return true;
      } catch (err) {
        if (!mountedRef.current || seq !== verificationSeqRef.current) {
          return false;
        }
        // Fail closed: sign out of Supabase on unauthorized/expired/invalid sessions
        const client = getSupabaseBrowserClient();
        await client?.auth.signOut().catch(() => undefined);
        clearSessionState(toSafeAuthErrorMessage(err));
        return false;
      }
    },
    [clearSessionState]
  );

  useEffect(() => {
    mountedRef.current = true;

    // Purge any legacy insecure local demo session key
    try {
      localStorage.removeItem(LEGACY_DEMO_STORAGE_KEY);
    } catch {
      // Storage unavailable
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setIsLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }

    let subscription: { unsubscribe: () => void } | null = null;

    const initSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) {
          clearSessionState("Unable to restore session. Please sign in again.");
        } else {
          await verifyAndApplySession(data.session);
        }
      } catch {
        clearSessionState("Unable to restore session. Please sign in again.");
      } finally {
        if (mountedRef.current) {
          setIsLoading(false);
        }
      }
    };

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;

      if (event === "SIGNED_OUT" || !session) {
        verificationSeqRef.current++;
        clearSessionState(null);
        return;
      }

      if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "USER_UPDATED") {
        void verifyAndApplySession(session);
      }
    });

    subscription = authListener.subscription;
    void initSession();

    return () => {
      mountedRef.current = false;
      subscription?.unsubscribe();
    };
  }, [clearSessionState, verifyAndApplySession]);

  const signInWithPassword = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      const trimmedEmail = email.trim();
      if (!trimmedEmail || !password) {
        setAuthError("Email and password are required.");
        return false;
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setAuthError(
          "Supabase authentication is not configured. Please check environment settings."
        );
        return false;
      }

      setAuthError(null);

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error || !data.session) {
          clearSessionState("Invalid email or password.");
          return false;
        }

        return await verifyAndApplySession(data.session);
      } catch {
        clearSessionState("Sign-in failed. Please verify your credentials and try again.");
        return false;
      }
    },
    [clearSessionState, verifyAndApplySession]
  );

  const logout = useCallback(async () => {
    verificationSeqRef.current++;
    const supabase = getSupabaseBrowserClient();
    try {
      await supabase?.auth.signOut();
    } catch {
      // Proceed with local cleanup even if network signOut fails
    }
    clearSessionState(null);
  }, [clearSessionState]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        role: user?.role ?? null,
        token,
        isAuthenticated: Boolean(user && user.isActive && token),
        isLoading,
        isConfigured: configured,
        authError,
        signInWithPassword,
        logout,
        clearAuthError,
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
