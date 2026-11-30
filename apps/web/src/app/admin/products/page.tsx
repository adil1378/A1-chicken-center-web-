"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  Package,
  Plus,
  Power,
  RefreshCw,
  Search,
  Tag,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { adminApi } from "@/services/adminApi";
import { AdminCategory, AdminProduct, ProductCreatePayload, ProductUpdatePayload } from "@/types/admin";
import { UnitType } from "@/types/catalog";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Modal } from "@/components/admin/Modal";
import { OwnerGuard } from "@/components/admin/OwnerGuard";

export default function ProductManagementPage() {
  return (
    <OwnerGuard featureTitle="Product Catalog Management">
      <ProductManagementContent />
    </OwnerGuard>
  );
}

function ProductManagementContent() {
  const { token } = useAdminAuth();
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Create Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<ProductCreatePayload>({
    id: "",
    categoryId: "curry-cut",
    name: "",
    description: "",
    culinaryUse: "",
    unitType: "kg",
    defaultWeight: 1.0,
    isCatchWeight: true,
    piecesPerUnit: null,
    minOrderWeight: null,
    maxOrderWeight: null,
    displayOrder: 0,
    isActive: true,
  });

  // Edit Modal
  const [editingProduct, setEditingProduct] = useState<AdminProduct | null>(null);
  const [editForm, setEditForm] = useState<ProductUpdatePayload>({});

  // Submission State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [prods, cats] = await Promise.all([
        adminApi.getProducts(token),
        adminApi.getCategories(token).catch(() => []),
      ]);
      setProducts(prods);
      setCategories(cats);
      if (cats.length > 0) {
        setCreateForm((prev) => (prev.categoryId ? prev : { ...prev, categoryId: cats[0].id }));
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load product catalog.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle Packaging Unit change in Create Form
  const handleUnitChange = (unit: UnitType) => {
    if (unit === "kg") {
      setCreateForm((prev) => ({
        ...prev,
        unitType: "kg",
        isCatchWeight: true,
        defaultWeight: prev.defaultWeight || 1.0,
      }));
    } else {
      setCreateForm((prev) => ({
        ...prev,
        unitType: unit,
        isCatchWeight: false,
        defaultWeight: null,
      }));
    }
  };

  // Create Product Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setActionFeedback(null);

    // Validation
    if (createForm.unitType === "kg" && (!createForm.defaultWeight || createForm.defaultWeight <= 0)) {
      setActionFeedback({ type: "error", message: "Physical default weight is required for kg products." });
      setIsSubmitting(false);
      return;
    }

    try {
      await adminApi.createProduct(token, createForm);
      setActionFeedback({ type: "success", message: "Product created successfully." });
      await loadData();
      setTimeout(() => {
        setIsCreateOpen(false);
        setActionFeedback(null);
      }, 1200);
    } catch (err: any) {
      setActionFeedback({ type: "error", message: err?.message || "Failed to create product." });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Edit Product Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    setIsSubmitting(true);
    setActionFeedback(null);

    try {
      await adminApi.updateProduct(token, editingProduct.id, editForm);
      setActionFeedback({ type: "success", message: "Product updated successfully." });
      await loadData();
      setTimeout(() => {
        setEditingProduct(null);
        setActionFeedback(null);
      }, 1200);
    } catch (err: any) {
      setActionFeedback({ type: "error", message: err?.message || "Failed to update product." });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle Status (Soft Delete)
  const handleToggleStatus = async (product: AdminProduct) => {
    const nextState = !product.isActive;
    try {
      await adminApi.toggleProductStatus(token, product.id, nextState);
      await loadData();
    } catch (err: any) {
      alert(err?.message || "Failed to toggle product status.");
    }
  };

  const filteredProducts = products.filter((p) => {
    const matchSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchCat = selectedCategory === "all" || p.categoryId === selectedCategory;
    const matchStatus =
      statusFilter === "all" ||
      (statusFilter === "active" && p.isActive) ||
      (statusFilter === "inactive" && !p.isActive);
    return matchSearch && matchCat && matchStatus;
  });

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Catalog Product Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Create cuts, manage physical packaging boundaries, and configure product visibility.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => {
              setIsCreateOpen(true);
              setActionFeedback(null);
            }}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create New Product</span>
          </button>
          <button
            onClick={loadData}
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
            onClick={loadData}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search products by title or ID slug..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-transparent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>

          <span className="text-xs text-slate-500 font-medium">
            Count: <strong className="text-slate-900">{filteredProducts.length}</strong>
          </span>
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-3.5 px-4">Order</th>
                <th className="py-3.5 px-4">Product Name & Code</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Packaging Specs</th>
                <th className="py-3.5 px-4">Weight Constraints</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-brand-600" />
                      <span>Loading catalog products...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No products found matching filters.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/75 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-500">
                      #{p.displayOrder}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-bold text-slate-900">{p.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono truncate">{p.id}</div>
                      <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{p.description}</p>
                    </td>
                    <td className="py-3.5 px-4 capitalize text-slate-600 font-medium">
                      {p.categoryId.replace("-", " ")}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800">
                        Per {p.unitType.toUpperCase()}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {p.isCatchWeight ? "Scale Catch-Weight" : "Fixed Packaging"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      {p.defaultWeight ? (
                        <div className="font-mono text-slate-800">
                          Default: {p.defaultWeight} {p.unitType}
                        </div>
                      ) : (
                        <div className="text-slate-400 italic">No Physical Wt (Fixed Unit)</div>
                      )}
                      {(p.minOrderWeight || p.maxOrderWeight) && (
                        <div className="text-[11px] text-slate-500 font-mono">
                          Min: {p.minOrderWeight || "—"} / Max: {p.maxOrderWeight || "—"}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={p.isActive ? "Active" : "Inactive"} size="sm" />
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        onClick={() => {
                          setEditingProduct(p);
                          setEditForm({
                            name: p.name,
                            description: p.description,
                            culinaryUse: p.culinaryUse,
                            displayOrder: p.displayOrder,
                            minOrderWeight: p.minOrderWeight,
                            maxOrderWeight: p.maxOrderWeight,
                            piecesPerUnit: p.piecesPerUnit,
                          });
                          setActionFeedback(null);
                        }}
                        className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
                        title="Edit product metadata"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={() => handleToggleStatus(p)}
                        className={`inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${p.isActive
                          ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-600 hover:text-white"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-600 hover:text-white"
                          }`}
                        title={p.isActive ? "Deactivate (Soft-delete)" : "Activate product"}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{p.isActive ? "Deactivate" : "Activate"}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Product Modal */}
      {isCreateOpen && (
        <Modal
          isOpen={isCreateOpen}
          onClose={() => !isSubmitting && setIsCreateOpen(false)}
          title="Create New Catalog Product"
          description="Enforces strict PostgreSQL packaging & weight constraints."
          maxWidth="xl"
        >
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            {actionFeedback && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center space-x-2 ${actionFeedback.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-rose-50 text-rose-800 border border-rose-200"
                  }`}
              >
                {actionFeedback.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{actionFeedback.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Product ID Slug (Unique)
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. fresh-wings"
                  value={createForm.id}
                  onChange={(e) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      id: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""),
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Category
                </label>
                <select
                  value={createForm.categoryId}
                  onChange={(e) => setCreateForm((prev) => ({ ...prev, categoryId: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Product Title / Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Fresh Chicken Wings"
                value={createForm.name}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={2}
                required
                placeholder="Detailed customer-facing product description..."
                value={createForm.description}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, description: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Culinary Guide / Recipe Pairing
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Best for tandoori grilling or spicy curry stew."
                value={createForm.culinaryUse}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, culinaryUse: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            {/* Packaging Unit Settings */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Packaging & Catch-Weight Rules
              </h4>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(["kg", "pack", "tray", "piece"] as UnitType[]).map((u) => (
                  <button
                    type="button"
                    key={u}
                    onClick={() => handleUnitChange(u)}
                    className={`py-2 px-3 rounded-lg border text-xs font-bold uppercase transition-all ${createForm.unitType === u
                      ? "bg-brand-600 text-white border-brand-600 shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                  >
                    Per {u}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Default Weight (kg) {createForm.unitType === "kg" && "*"}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    disabled={createForm.unitType !== "kg"}
                    placeholder={createForm.unitType === "kg" ? "e.g. 1.0" : "NULL for non-kg"}
                    value={createForm.defaultWeight ?? ""}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        defaultWeight: e.target.value ? parseFloat(e.target.value) : null,
                      }))
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Pieces Per Unit (Optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="e.g. 8"
                    value={createForm.piecesPerUnit ?? ""}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        piecesPerUnit: e.target.value ? parseInt(e.target.value) : null,
                      }))
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Display Order Index
                  </label>
                  <input
                    type="number"
                    value={createForm.displayOrder}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        displayOrder: parseInt(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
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
                <span>Create Catalog Product</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <Modal
          isOpen={!!editingProduct}
          onClose={() => !isSubmitting && setEditingProduct(null)}
          title={`Edit Product: ${editingProduct.name}`}
          description={`Product ID: ${editingProduct.id} • Packaging: per ${editingProduct.unitType}`}
        >
          <form onSubmit={handleEditSubmit} className="space-y-4">
            {actionFeedback && (
              <div
                className={`p-3 rounded-lg text-xs flex items-center space-x-2 ${actionFeedback.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-rose-50 text-rose-800 border border-rose-200"
                  }`}
              >
                {actionFeedback.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{actionFeedback.message}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Product Title / Name
              </label>
              <input
                type="text"
                required
                value={editForm.name ?? ""}
                onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                required
                value={editForm.description ?? ""}
                onChange={(e) => setEditForm((prev) => ({ ...prev, description: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Culinary Guide / Recipe Pairing
              </label>
              <input
                type="text"
                required
                value={editForm.culinaryUse ?? ""}
                onChange={(e) => setEditForm((prev) => ({ ...prev, culinaryUse: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Display Order
                </label>
                <input
                  type="number"
                  value={editForm.displayOrder ?? 0}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, displayOrder: parseInt(e.target.value) || 0 }))
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Pieces Per Unit
                </label>
                <input
                  type="number"
                  value={editForm.piecesPerUnit ?? ""}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      piecesPerUnit: e.target.value ? parseInt(e.target.value) : null,
                    }))
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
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
                <span>Save Changes</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

