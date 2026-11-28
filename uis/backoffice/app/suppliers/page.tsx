"use client";

import controls from "@/components/layout/PilotControls.module.css";
import { supplierCategoryLabel } from "@/components/suppliers/supplierLabels";
import { useCallback, useEffect, useState } from "react";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { PilotShell } from "@/components/layout/PilotShell";
import { SupplierForm } from "@/components/suppliers/SupplierForm";
import { SupplierList } from "@/components/suppliers/SupplierList";
import { useAuth } from "@/lib/AuthContext";
import {
  ApiError,
  createSupplier,
  getSuppliers,
  updateSupplierRate,
  updateSupplierStatus,
} from "@/lib/suppliersApi";
import {
  SUPPLIER_CATEGORIES,
  type Supplier,
  type SupplierCategory,
  type SupplierCountry,
  type SupplierCreate,
} from "@/types/suppliers";

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
}

export default function SuppliersPage() {
  const { user } = useAuth();

  return (
    <AuthGuard>
      {user && (
        <SupplierCatalog
          key={JSON.stringify([user.id, user.role])}
          canManage={user.role === "admin" || user.role === "manager"}
        />
      )}
    </AuthGuard>
  );
}

function SupplierCatalog({ canManage }: { canManage: boolean }) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [countryFilter, setCountryFilter] = useState<"all" | SupplierCountry>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | SupplierCategory>("all");

  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [activeRateMutationId, setActiveRateMutationId] = useState<number | null>(null);
  const [activeStatusMutationId, setActiveStatusMutationId] = useState<number | null>(null);
  const [rowErrorById, setRowErrorById] = useState<Record<number, string | undefined>>({});

  const fetchSuppliers = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);

    try {
      const data = await getSuppliers({
        country: countryFilter === "all" ? undefined : countryFilter,
        category: categoryFilter === "all" ? undefined : categoryFilter,
      });
      setSuppliers(data);
    } catch (error: unknown) {
      setLoadError(getErrorMessage(error, "Failed to load suppliers."));
    } finally {
      setIsLoading(false);
    }
  }, [countryFilter, categoryFilter]);

  useEffect(() => {
    void fetchSuppliers();
  }, [fetchSuppliers]);

  const handleCreate = async (payload: SupplierCreate): Promise<boolean> => {
    if (!canManage) return false;
    setIsCreating(true);
    setCreateError(null);

    try {
      await createSupplier(payload);
      await fetchSuppliers();
      return true;
    } catch (error: unknown) {
      setCreateError(getErrorMessage(error, "Failed to create supplier."));
      return false;
    } finally {
      setIsCreating(false);
    }
  };

  const handleUpdateRate = async (id: number, rate: number) => {
    if (!canManage) return;
    setActiveRateMutationId(id);
    setRowErrorById((prev) => ({ ...prev, [id]: undefined }));

    try {
      await updateSupplierRate(id, { rate_per_shipment: rate });
      await fetchSuppliers();
    } catch (error: unknown) {
      setRowErrorById((prev) => ({
        ...prev,
        [id]: getErrorMessage(error, "Failed to update supplier rate."),
      }));
    } finally {
      setActiveRateMutationId(null);
    }
  };

  const handleToggleStatus = async (supplier: Supplier) => {
    if (!canManage) return;
    const nextStatus = supplier.status === "active" ? "suspended" : "active";

    setActiveStatusMutationId(supplier.id);
    setRowErrorById((prev) => ({ ...prev, [supplier.id]: undefined }));

    try {
      await updateSupplierStatus(supplier.id, { status: nextStatus });
      await fetchSuppliers();
    } catch (error: unknown) {
      setRowErrorById((prev) => ({
        ...prev,
        [supplier.id]: getErrorMessage(error, "Failed to update supplier status."),
      }));
    } finally {
      setActiveStatusMutationId(null);
    }
  };

  return (
    <PilotShell>
      <div className="space-y-6">
        <section>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[color:var(--tf-pilot-accent)]">
            Supplier directory
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[color:var(--tf-pilot-navy)]">Suppliers</h2>
          <p className="mt-3 max-w-3xl text-[color:var(--tf-pilot-muted)]">
            {canManage
              ? "Manage operational suppliers for TrackFlow, including onboarding, filtering, rate updates, and status changes."
              : "Browse TrackFlow suppliers by country and category."}
          </p>
        </section>

        <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-6 shadow-[var(--tf-pilot-shadow)]">
          <h3 className="text-lg font-semibold text-[color:var(--tf-pilot-navy)]">Filters</h3>
          <div className="mt-3 grid max-w-3xl gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-medium text-[color:var(--tf-pilot-muted)]">
              <span>Country</span>
              <select
                value={countryFilter}
                onChange={(event) => setCountryFilter(event.target.value as "all" | SupplierCountry)}
                className={controls.field}
              >
                <option value="all">All countries</option>
                <option value="USA">USA</option>
                <option value="Spain">Spain</option>
              </select>
            </label>

            <label className="space-y-1.5 text-sm font-medium text-[color:var(--tf-pilot-muted)]">
              <span>Category</span>
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value as "all" | SupplierCategory)}
                className={controls.field}
              >
                <option value="all">All categories</option>
                {SUPPLIER_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {supplierCategoryLabel[category]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {canManage && (
          <SupplierForm onCreate={handleCreate} isSubmitting={isCreating} errorMessage={createError} />
        )}

        <SupplierList
          canManage={canManage}
          suppliers={suppliers}
          isLoading={isLoading}
          errorMessage={loadError}
          activeRateMutationId={activeRateMutationId}
          activeStatusMutationId={activeStatusMutationId}
          rowErrorById={rowErrorById}
          onUpdateRate={handleUpdateRate}
          onToggleStatus={handleToggleStatus}
        />
      </div>
    </PilotShell>
  );
}
