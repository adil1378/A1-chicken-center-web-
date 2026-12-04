import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { AdminAuthProvider, useAdminAuth } from "@/context/AdminAuthContext";
import { AdminLayoutClient } from "@/components/admin/AdminLayoutClient";
import { OwnerGuard } from "@/components/admin/OwnerGuard";
import { adminApi, ApiError } from "@/services/adminApi";

// Mock next/navigation for AdminSidebar/AdminHeader inside AdminLayoutClient
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
}));

type AuthChangeCallback = (event: string, session: unknown) => void;

const mockGetSession = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignOut = vi.fn();
const mockUnsubscribe = vi.fn();
let authChangeCallback: AuthChangeCallback | null = null;
let mockConfigured = true;

vi.mock("@/lib/supabaseClient", () => ({
  isSupabaseConfigured: () => mockConfigured,
  getSupabaseBrowserClient: () => {
    if (!mockConfigured) return null;
    return {
      auth: {
        getSession: (...args: unknown[]) => mockGetSession(...args),
        signInWithPassword: (...args: unknown[]) => mockSignInWithPassword(...args),
        signOut: (...args: unknown[]) => mockSignOut(...args),
        onAuthStateChange: (cb: AuthChangeCallback) => {
          authChangeCallback = cb;
          return { data: { subscription: { unsubscribe: mockUnsubscribe } } };
        },
      },
    };
  },
}));

function SessionProbe() {
  const { user, role, token, isAuthenticated, isLoading, authError } = useAdminAuth();
  return (
    <div>
      <span data-testid="probe-loading">{String(isLoading)}</span>
      <span data-testid="probe-auth">{String(isAuthenticated)}</span>
      <span data-testid="probe-role">{role ?? "none"}</span>
      <span data-testid="probe-token">{token ?? "none"}</span>
      <span data-testid="probe-email">{user?.email ?? "none"}</span>
      <span data-testid="probe-error">{authError ?? "none"}</span>
    </div>
  );
}

describe("Phase 4 Task Group 4: Admin Authentication Integration", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockConfigured = true;
    authChangeCallback = null;
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSignOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("completes real-auth login flow, verifies role via backend /admin/me, and renders protected UI", async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: {
        session: {
          access_token: "sb-real-access-token-owner",
          user: { id: "owner-1", email: "owner@a1chickencenter.in" },
        },
      },
      error: null,
    });

    const getSessionSpy = vi.spyOn(adminApi, "getCurrentAdminSession").mockResolvedValueOnce({
      id: "owner-1",
      email: "owner@a1chickencenter.in",
      role: "owner",
      fullName: "Aadil Qureshi",
      isActive: true,
    });

    render(
      <AdminAuthProvider>
        <AdminLayoutClient>
          <div data-testid="protected-admin-body">Authorized Portal</div>
          <SessionProbe />
        </AdminLayoutClient>
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Administrative Sign In")).toBeDefined();
    });
    expect(screen.queryByTestId("protected-admin-body")).toBeNull();

    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "owner@a1chickencenter.in" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "CorrectHorseBatteryStaple!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByTestId("protected-admin-body")).toBeDefined();
    });

    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: "owner@a1chickencenter.in",
      password: "CorrectHorseBatteryStaple!",
    });
    expect(getSessionSpy).toHaveBeenCalledWith("sb-real-access-token-owner");
    expect(screen.getByTestId("probe-role").textContent).toBe("owner");
    expect(screen.getByTestId("probe-token").textContent).toBe("sb-real-access-token-owner");
  });

  it("rejects invalid credentials cleanly without leaking access", async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { message: "Invalid login credentials" },
    });

    render(
      <AdminAuthProvider>
        <AdminLayoutClient>
          <div data-testid="protected-admin-body">Authorized Portal</div>
        </AdminLayoutClient>
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Administrative Sign In")).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "wrong@a1chickencenter.in" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "badpass" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Invalid email or password");
    });
    expect(screen.queryByTestId("protected-admin-body")).toBeNull();
  });

  it("blocks ordinary customers / inactive admins after Supabase sign-in when backend returns 403 and signs out", async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: {
        session: {
          access_token: "sb-customer-jwt",
          user: { id: "cust-1", email: "customer@gmail.com" },
        },
      },
      error: null,
    });

    vi.spyOn(adminApi, "getCurrentAdminSession").mockRejectedValueOnce(
      new ApiError("User does not have an administrative profile.", 403)
    );

    render(
      <AdminAuthProvider>
        <AdminLayoutClient>
          <div data-testid="protected-admin-body">Authorized Portal</div>
        </AdminLayoutClient>
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Administrative Sign In")).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "customer@gmail.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "pass1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalled();
      expect(screen.getByRole("alert").textContent).toContain(
        "does not have active store administrator permissions"
      );
    });
    expect(screen.queryByTestId("protected-admin-body")).toBeNull();
  });

  it("restores valid Supabase session on mount and ignores legacy forged localStorage sessions", async () => {
    // Plant forged legacy demo session in localStorage while Supabase returns NO session
    localStorage.setItem(
      "a1_admin_auth_session",
      JSON.stringify({
        id: "fake",
        email: "fake@owner.com",
        role: "owner",
        fullName: "Fake",
        isActive: true,
        token: "demo-owner-jwt-token",
      })
    );

    const { unmount } = render(
      <AdminAuthProvider>
        <SessionProbe />
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("probe-loading").textContent).toBe("false");
    });

    // Must NOT fall back to localStorage fake owner session
    expect(screen.getByTestId("probe-auth").textContent).toBe("false");
    expect(screen.getByTestId("probe-role").textContent).toBe("none");
    expect(screen.getByTestId("probe-token").textContent).toBe("none");
    expect(localStorage.getItem("a1_admin_auth_session")).toBeNull();
    unmount();

    // Now test genuine session restoration from Supabase + backend verification
    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: "sb-restored-staff-token",
          user: { id: "staff-1", email: "staff@a1chickencenter.in" },
        },
      },
      error: null,
    });
    vi.spyOn(adminApi, "getCurrentAdminSession").mockResolvedValueOnce({
      id: "staff-1",
      email: "staff@a1chickencenter.in",
      role: "staff",
      fullName: "Asif Staff",
      isActive: true,
    });

    render(
      <AdminAuthProvider>
        <SessionProbe />
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("probe-auth").textContent).toBe("true");
    });
    expect(screen.getByTestId("probe-role").textContent).toBe("staff");
    expect(screen.getByTestId("probe-token").textContent).toBe("sb-restored-staff-token");
  });

  it("handles token refresh (TOKEN_REFRESHED) and revokes expired/deactivated refreshed sessions", async () => {
    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: "sb-initial-token",
          user: { id: "staff-1", email: "staff@a1chickencenter.in" },
        },
      },
      error: null,
    });

    const getSessionSpy = vi
      .spyOn(adminApi, "getCurrentAdminSession")
      .mockResolvedValueOnce({
        id: "staff-1",
        email: "staff@a1chickencenter.in",
        role: "staff",
        fullName: "Asif Staff",
        isActive: true,
      })
      .mockResolvedValueOnce({
        id: "staff-1",
        email: "staff@a1chickencenter.in",
        role: "staff",
        fullName: "Asif Staff",
        isActive: true,
      })
      .mockRejectedValueOnce(new ApiError("Token signature has expired.", 401));

    render(
      <AdminAuthProvider>
        <SessionProbe />
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("probe-token").textContent).toBe("sb-initial-token");
    });

    // Simulate TOKEN_REFRESHED with valid refreshed token
    await act(async () => {
      authChangeCallback?.("TOKEN_REFRESHED", {
        access_token: "sb-refreshed-token-2",
        user: { id: "staff-1", email: "staff@a1chickencenter.in" },
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("probe-token").textContent).toBe("sb-refreshed-token-2");
    });

    // Simulate subsequent expired/revoked refresh failing backend verification (401)
    await act(async () => {
      authChangeCallback?.("TOKEN_REFRESHED", {
        access_token: "sb-expired-token-3",
        user: { id: "staff-1", email: "staff@a1chickencenter.in" },
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("probe-auth").textContent).toBe("false");
      expect(screen.getByTestId("probe-token").textContent).toBe("none");
      expect(screen.getByTestId("probe-error").textContent).toContain("expired");
    });
    expect(getSessionSpy).toHaveBeenCalledTimes(3);
    expect(mockSignOut).toHaveBeenCalled();
  });

  it("clears session completely on logout and SIGNED_OUT events", async () => {
    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: "sb-owner-tok",
          user: { id: "owner-1", email: "owner@a1chickencenter.in" },
        },
      },
      error: null,
    });
    vi.spyOn(adminApi, "getCurrentAdminSession").mockResolvedValueOnce({
      id: "owner-1",
      email: "owner@a1chickencenter.in",
      role: "owner",
      fullName: "Owner",
      isActive: true,
    });

    render(
      <AdminAuthProvider>
        <AdminLayoutClient>
          <div data-testid="protected-admin-body">Protected</div>
        </AdminLayoutClient>
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("protected-admin-body")).toBeDefined();
    });

    fireEvent.click(screen.getByTitle("Sign out"));

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Administrative Sign In")).toBeDefined();
    });
    expect(screen.queryByTestId("protected-admin-body")).toBeNull();
  });

  it("enforces owner vs staff gating in OwnerGuard without any client-side role switch bypass", async () => {
    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: "sb-staff-tok",
          user: { id: "staff-1", email: "staff@a1chickencenter.in" },
        },
      },
      error: null,
    });
    vi.spyOn(adminApi, "getCurrentAdminSession").mockResolvedValueOnce({
      id: "staff-1",
      email: "staff@a1chickencenter.in",
      role: "staff",
      fullName: "Asif Staff",
      isActive: true,
    });

    render(
      <AdminAuthProvider>
        <OwnerGuard featureTitle="Staff Management">
          <div data-testid="owner-only-body">Owner Only</div>
        </OwnerGuard>
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Store Owner Privilege Required")).toBeDefined();
    });
    expect(screen.queryByTestId("owner-only-body")).toBeNull();
    expect(screen.queryByText(/Switch to Owner/i)).toBeNull();
  });

  it("fails closed when Supabase environment configuration is absent", async () => {
    mockConfigured = false;

    render(
      <AdminAuthProvider>
        <AdminLayoutClient>
          <div data-testid="protected-admin-body">Protected</div>
        </AdminLayoutClient>
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/not configured/i)).toBeDefined();
    });
    expect(screen.queryByTestId("protected-admin-body")).toBeNull();
    const submitBtn = screen.getByRole("button", { name: "Sign In" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it("sends Authorization Bearer token on adminApi.getCurrentAdminSession HTTP request", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: "owner-1",
        email: "owner@a1chickencenter.in",
        role: "owner",
        fullName: "Owner",
        isActive: true,
      }),
    } as Response);
    global.fetch = fetchMock;

    const session = await adminApi.getCurrentAdminSession("real-jwt-abc");
    expect(session.role).toBe("owner");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/me$/),
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer real-jwt-abc",
        }),
      })
    );
  });
});
