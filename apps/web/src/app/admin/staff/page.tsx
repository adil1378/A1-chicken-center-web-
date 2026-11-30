"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { AdminProfile, AdminRole, StaffManagePayload } from "@/types/admin";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Modal } from "@/components/admin/Modal";
import { OwnerGuard } from "@/components/admin/OwnerGuard";
import { MetricCard } from "@/components/admin/MetricCard";

export default function StaffManagementPage() {
  return (
    <OwnerGuard featureTitle="Staff Account Administration">
      <StaffManagementContent />
    </OwnerGuard>
  );
}

function StaffManagementContent() {
  const { token, user: currentOwner } = useAdminAuth();
  const [staffList, setStaffList] = useState<AdminProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Manage Profile Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const [form, setForm] = useState<StaffManagePayload>({
    targetUserId: "",
    role: "staff",
    isActive: true,
    fullName: "",
  });

  const loadStaff = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.getStaffList(token);
      setStaffList(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load staff profiles.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleOpenCreate = () => {
    setForm({
      targetUserId: "",
      role: "staff",
      isActive: true,
      fullName: "",
    });
    setFeedback(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (profile: AdminProfile) => {
    setForm({
      targetUserId: profile.id,
      role: profile.role,
      isActive: profile.isActive,
      fullName: profile.fullName,
    });
    setFeedback(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);

    // Validate UUID format
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(form.targetUserId.trim())) {
      setFeedback({
        type: "error",
        message: "Target User ID must be a valid 36-character UUID from auth.users.",
      });
      setIsSubmitting(false);
      return;
    }

    try {
      await adminApi.manageStaff(token, {
        ...form,
        targetUserId: form.targetUserId.trim(),
        fullName: form.fullName.trim(),
      });
      setFeedback({
        type: "success",
        message: "Staff profile updated successfully with advisory lock verification.",
      });
      await loadStaff();
      setTimeout(() => {
        setIsModalOpen(false);
        setFeedback(null);
      }, 1500);
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || "Failed to update staff profile.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const ownerCount = staffList.filter((s) => s.role === "owner" && s.isActive).length;
  const staffCount = staffList.filter((s) => s.role === "staff" && s.isActive).length;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Staff & Administrator Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage store butchers, operations staff, and role escalations. Sole-owner invariant strictly protected.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handleOpenCreate}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add / Manage Staff User</span>
          </button>
          <button
            onClick={loadStaff}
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
            <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wide">Error</h4>
            <p className="text-xs text-rose-700 mt-0.5">{error}</p>
          </div>
          <button
            onClick={loadStaff}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          title="Active Store Owners"
          value={ownerCount}
          subtitle="Full commercial & staff authority"
          icon={Shield}
          badge="Inviolable"
          badgeVariant="danger"
          isLoading={isLoading}
        />
        <MetricCard
          title="Active Operations Staff"
          value={staffCount}
          subtitle="Pricing & stock availability only"
          icon={Users}
          badge="Operational"
          badgeVariant="warning"
          isLoading={isLoading}
        />
        <MetricCard
          title="Total Admin Profiles"
          value={staffList.length}
          subtitle="Registered administrative accounts"
          icon={UserCheck}
          isLoading={isLoading}
        />
      </div>

      {/* Sole Owner Notice Banner */}
      <div className="p-4 bg-amber-50/75 border border-amber-200 rounded-xl flex items-start space-x-3">
        <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 leading-relaxed">
          <strong>Database Security Protection:</strong> PostgreSQL database triggers and
          transaction advisory locks enforce that at least one active Store Owner account must always
          exist. Any concurrent or direct attempt to demote, deactivate, or delete the sole active
          owner will be aborted by the backend.
        </div>
      </div>

      {/* Staff Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">Full Name</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Account Status</th>
                <th className="py-3.5 px-4">User ID (auth.users UUID)</th>
                <th className="py-3.5 px-4">Created Date</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-brand-600" />
                      <span>Loading staff accounts...</span>
                    </div>
                  </td>
                </tr>
              ) : staffList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    No administrator profiles found.
                  </td>
                </tr>
              ) : (
                staffList.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/75 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      <div className="flex items-center space-x-2">
                        <span>{s.fullName}</span>
                        {s.id === currentOwner?.id && (
                          <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-normal">
                            You
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-full border ${s.role === "owner"
                          ? "bg-red-50 text-brand-700 border-red-200"
                          : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                      >
                        {s.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={s.isActive ? "Active" : "Inactive"} size="sm" />
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500" title={s.id}>
                      {s.id}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 text-[11px]">
                      {new Date(s.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => handleOpenEdit(s)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <span>Manage Role</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manage Staff Modal */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => !isSubmitting && setIsModalOpen(false)}
          title="Manage Administrator Profile"
          description="Calls backend stored procedure admin_manage_staff_profile with atomic sole-owner validation."
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {feedback && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center space-x-2 ${feedback.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-rose-50 text-rose-800 border border-rose-200"
                  }`}
              >
                {feedback.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Target User UUID (from Supabase auth.users)
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 22222222-2222-2222-2222-222222222222"
                value={form.targetUserId}
                onChange={(e) => setForm((prev) => ({ ...prev, targetUserId: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Must match an existing authenticated customer account in the database.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Administrator Full Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Asif Qureshi (Master Butcher)"
                value={form.fullName}
                onChange={(e) => setForm((prev) => ({ ...prev, fullName: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Assigned Role
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, role: "staff" }))}
                  className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${form.role === "staff"
                    ? "border-amber-600 bg-amber-50 text-amber-900 ring-2 ring-amber-600"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                >
                  <Users className="w-4 h-4 text-amber-600" />
                  <span>Operations Staff</span>
                  <span className="text-[10px] font-normal text-slate-500">
                    Pricing & Availability only
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, role: "owner" }))}
                  className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${form.role === "owner"
                    ? "border-brand-600 bg-red-50 text-brand-900 ring-2 ring-brand-600"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                >
                  <Shield className="w-4 h-4 text-brand-600" />
                  <span>Store Owner</span>
                  <span className="text-[10px] font-normal text-slate-500">
                    Full commercial authority
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center space-x-2 pt-2">
              <input
                type="checkbox"
                id="isActiveToggle"
                checked={form.isActive}
                onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                className="w-4 h-4 text-brand-600 rounded border-slate-300 focus:ring-brand-500"
              />
              <label htmlFor="isActiveToggle" className="text-xs text-slate-700 font-semibold cursor-pointer">
                Account Active (Decheck to deactivate access)
              </label>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors flex items-center space-x-2 disabled:opacity-50"
              >
                {isSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Profile Changes</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

