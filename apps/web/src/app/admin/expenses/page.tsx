"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  DollarSign,
  Plus,
  Receipt,
  RefreshCw,
  Search,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { ExpenseCategory, OperatingExpense, OperatingExpenseCreatePayload } from "@/types/admin";
import { Modal } from "@/components/admin/Modal";
import { OwnerGuard } from "@/components/admin/OwnerGuard";
import { MetricCard } from "@/components/admin/MetricCard";

const EXPENSE_CATEGORIES: { id: ExpenseCategory; label: string }[] = [
  { id: "ice", label: "Ice (Food-Grade Preservation)" },
  { id: "electricity", label: "Electricity & Chiller Power" },
  { id: "labor", label: "Butcher & Helper Wages" },
  { id: "packaging", label: "Carry Bags, Trays & Packaging" },
  { id: "transport", label: "Poultry Transport & Fuel" },
  { id: "rent", label: "Store Premises Rent" },
  { id: "equipment_maintenance", label: "Butchery Blades & Machine Maintenance" },
  { id: "miscellaneous", label: "Miscellaneous Overhead" },
];

export default function ExpensesPage() {
  return (
    <OwnerGuard featureTitle="Store Operating Expenses">
      <ExpensesContent />
    </OwnerGuard>
  );
}

function ExpensesContent() {
  const { token } = useAdminAuth();
  const [expenses, setExpenses] = useState<OperatingExpense[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Record Expense Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const [form, setForm] = useState<OperatingExpenseCreatePayload>({
    expenseDate: new Date().toISOString().split("T")[0],
    category: "ice",
    amount: 0,
    description: "",
    receiptReference: "",
  });

  const loadExpenses = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.getOperatingExpenses(token);
      setExpenses(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load operating expenses.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);

    if (form.amount <= 0) {
      setFeedback({ type: "error", message: "Expense amount must be greater than zero." });
      setIsSubmitting(false);
      return;
    }

    try {
      await adminApi.createOperatingExpense(token, form);
      setFeedback({ type: "success", message: "Expense logged successfully." });
      await loadExpenses();
      setTimeout(() => {
        setIsModalOpen(false);
        setFeedback(null);
        setForm({
          expenseDate: new Date().toISOString().split("T")[0],
          category: "ice",
          amount: 0,
          description: "",
          receiptReference: "",
        });
      }, 1200);
    } catch (err: any) {
      setFeedback({ type: "error", message: err?.message || "Failed to log operating expense." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalSpend = expenses.reduce((acc, e) => acc + (e.amount || 0), 0);
  const iceSpend = expenses
    .filter((e) => e.category === "ice")
    .reduce((acc, e) => acc + (e.amount || 0), 0);
  const electricitySpend = expenses
    .filter((e) => e.category === "electricity")
    .reduce((acc, e) => acc + (e.amount || 0), 0);

  const filteredExpenses = expenses.filter((e) => {
    const matchCat = selectedCategory === "all" || e.category === selectedCategory;
    const matchSearch =
      e.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (e.receiptReference && e.receiptReference.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchCat && matchSearch;
  });

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Operating Expenses (OPEX)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Log store overhead including refrigeration electricity, commercial ice, packaging, and butchery maintenance.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => {
              setIsModalOpen(true);
              setFeedback(null);
            }}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record New Expense</span>
          </button>
          <button
            onClick={loadExpenses}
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
            onClick={loadExpenses}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          title="Total Operating Overhead"
          value={`₹${totalSpend.toLocaleString("en-IN")}`}
          subtitle={`${expenses.length} logged vouchers`}
          icon={DollarSign}
          isLoading={isLoading}
        />
        <MetricCard
          title="Commercial Ice Spend"
          value={`₹${iceSpend.toLocaleString("en-IN")}`}
          subtitle="Food-grade preservation blocks"
          icon={Receipt}
          isLoading={isLoading}
        />
        <MetricCard
          title="Electricity & Chilling"
          value={`₹${electricitySpend.toLocaleString("en-IN")}`}
          subtitle="Refrigeration & cold storage"
          icon={Receipt}
          isLoading={isLoading}
        />
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search expense description or voucher ref..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-transparent"
          />
        </div>

        <div className="flex items-center space-x-3">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white"
          >
            <option value="all">All OPEX Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500 font-medium">
            Count: <strong className="text-slate-900">{filteredExpenses.length}</strong>
          </span>
        </div>
      </div>

      {/* Expenses Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Amount</th>
                <th className="py-3.5 px-4">Description</th>
                <th className="py-3.5 px-4">Receipt / Voucher</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-brand-600" />
                      <span>Loading operating expenses...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    No operating expense records found.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/75 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-slate-900">{e.expenseDate}</td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 capitalize border border-slate-200">
                        {e.category.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-sm text-slate-900">
                      ₹{e.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3.5 px-4 max-w-sm text-slate-700">{e.description}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-500 text-[11px]">
                      {e.receiptReference || <span className="text-slate-300 italic">—</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Expense Modal */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => !isSubmitting && setIsModalOpen(false)}
          title="Record Operating Expense (OPEX)"
          description="Log daily shop overhead and store maintenance costs."
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {feedback && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center space-x-2 ${
                  feedback.type === "success"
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Expense Date
                </label>
                <input
                  type="date"
                  required
                  value={form.expenseDate}
                  onChange={(e) => setForm((prev) => ({ ...prev, expenseDate: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Voucher / Receipt Ref
                </label>
                <input
                  type="text"
                  placeholder="e.g. RCP-4412"
                  value={form.receiptReference ?? ""}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, receiptReference: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Expense Category
              </label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, category: e.target.value as ExpenseCategory }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Amount (₹ INR)*
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-400">
                  ₹
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="e.g. 450.00"
                  value={form.amount || ""}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))
                  }
                  className="w-full pl-8 pr-4 py-2 border border-slate-300 rounded-lg text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Description & Vendor
              </label>
              <textarea
                rows={2}
                required
                placeholder="e.g. 50kg commercial food-grade ice blocks delivered for poultry chilling"
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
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
                <span>Record Expense</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
