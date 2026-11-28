"use client";

import controls from "@/components/layout/PilotControls.module.css";
import { supplierCategoryLabel, supplierStatusLabel } from "@/components/suppliers/supplierLabels";
import { useMemo, useState } from "react";
import type { Supplier } from "@/types/suppliers";

interface Props {
  canManage: boolean;
  suppliers: Supplier[];
  isLoading: boolean;
  errorMessage: string | null;
  activeRateMutationId: number | null;
  activeStatusMutationId: number | null;
  rowErrorById: Record<number, string | undefined>;
  onUpdateRate: (id: number, rate: number) => Promise<void>;
  onToggleStatus: (supplier: Supplier) => Promise<void>;
}

function formatAmount(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : "0.00";
}

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

export function SupplierList({
  canManage,
  suppliers,
  isLoading,
  errorMessage,
  activeRateMutationId,
  activeStatusMutationId,
  rowErrorById,
  onUpdateRate,
  onToggleStatus,
}: Props) {
  const [editingRateId, setEditingRateId] = useState<number | null>(null);
  const [rateInput, setRateInput] = useState<string>("");
  const [localRowError, setLocalRowError] = useState<string | null>(null);

  const isMutatingRow = (id: number) => activeRateMutationId === id || activeStatusMutationId === id;

  const items = useMemo(() => suppliers, [suppliers]);

  const startEditRate = (supplier: Supplier) => {
    if (!canManage || typeof supplier.rate_per_shipment !== "number") return;
    setEditingRateId(supplier.id);
    setRateInput(formatAmount(supplier.rate_per_shipment));
    setLocalRowError(null);
  };

  const cancelEditRate = () => {
    setEditingRateId(null);
    setRateInput("");
    setLocalRowError(null);
  };

  const saveRate = async (supplierId: number) => {
    const parsed = Number(rateInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setLocalRowError("Rate must be greater than 0.");
      return;
    }

    setLocalRowError(null);
    await onUpdateRate(supplierId, parsed);
    setEditingRateId(null);
    setRateInput("");
  };

  if (isLoading) {
    return (
      <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-6 shadow-[var(--tf-pilot-shadow)]">
        <p className="text-sm text-[color:var(--tf-pilot-muted)]">Loading suppliers...</p>
      </section>
    );
  }

  if (errorMessage) {
    return (
      <section className="rounded-2xl border border-rose-800/30 bg-rose-50 p-6">
        <p className="text-sm text-rose-800">{errorMessage}</p>
      </section>
    );
  }

  if (items.length === 0) {
    return (
      <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-6 shadow-[var(--tf-pilot-shadow)]">
        <h3 className="text-lg font-semibold text-[color:var(--tf-pilot-navy)]">Suppliers</h3>
        <p className="mt-2 text-sm text-[color:var(--tf-pilot-muted)]">No suppliers found for the selected filters.</p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-6 shadow-[var(--tf-pilot-shadow)]">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-xl font-semibold text-[color:var(--tf-pilot-navy)]">Suppliers</h3>
        <span className="rounded-full border border-cyan-400/30 bg-cyan-50 px-3 py-1 text-xs font-medium text-[color:var(--tf-pilot-accent)]">
          {items.length} results
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {items.map((supplier) => {
          const rate = supplier.rate_per_shipment;
          const hasRate = typeof rate === "number" && supplier.currency != null;
          const isEditingRate = canManage && hasRate && editingRateId === supplier.id;
          const rowError = localRowError && isEditingRate ? localRowError : rowErrorById[supplier.id];
          const isRateLoading = activeRateMutationId === supplier.id;
          const isStatusLoading = activeStatusMutationId === supplier.id;
          const isRowLocked = isMutatingRow(supplier.id);
          const nextStatus = supplier.status === "active" ? "suspended" : "active";

          return (
            <article
              key={supplier.id}
              className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-subtle)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-lg font-semibold text-[color:var(--tf-pilot-navy)]">{supplier.name}</p>
                  <p className="mt-1 break-words text-sm text-[color:var(--tf-pilot-muted)]">
                    {supplier.country} · Updated {formatDate(supplier.updated_at)}
                  </p>
                </div>

                <span
                  className={supplier.status === "active" ? controls.positive : controls.caution}
                >
                  {supplierStatusLabel[supplier.status]}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {supplier.categories.map((category) => (
                  <span
                    key={`${supplier.id}-${category}`}
                    className={controls.chip}
                  >
                    {supplierCategoryLabel[category]}
                  </span>
                ))}
              </div>

              <div className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-4">
                {canManage && hasRate && <div>
                  <p className="text-xs uppercase tracking-wide text-[color:var(--tf-pilot-muted)]">Rate per shipment</p>
                  {isEditingRate ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={rateInput}
                        onChange={(event) => setRateInput(event.target.value)}
                        className={`${controls.field} max-w-28`}
                        disabled={isRowLocked}
                      />
                      <button
                        type="button"
                        onClick={() => saveRate(supplier.id)}
                        disabled={isRowLocked}
                        className={controls.primary}
                      >
                        {isRateLoading ? "Saving..." : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditRate}
                        disabled={isRowLocked}
                        className={controls.ghost}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm font-semibold text-[color:var(--tf-pilot-navy)]">
                      {formatAmount(rate)} {supplier.currency}
                    </p>
                  )}
                </div>}

                <div>
                  <p className="text-xs uppercase tracking-wide text-[color:var(--tf-pilot-muted)]">Service zone</p>
                  <p className="mt-1 break-words text-sm text-[color:var(--tf-pilot-muted)]">{supplier.service_zone ?? "-"}</p>
                </div>

                {canManage && "contact_email" in supplier && <div>
                  <p className="text-xs uppercase tracking-wide text-[color:var(--tf-pilot-muted)]">Contact</p>
                  <p className="mt-1 break-words text-sm text-[color:var(--tf-pilot-muted)]">{supplier.contact_email ?? "-"}</p>
                </div>}

                {canManage && "notes" in supplier && <div>
                  <p className="text-xs uppercase tracking-wide text-[color:var(--tf-pilot-muted)]">Notes</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[color:var(--tf-pilot-muted)]">{supplier.notes ?? "-"}</p>
                </div>}
              </div>

              {canManage && <div className="mt-3 flex flex-wrap items-center gap-2">
                {hasRate && !isEditingRate && (
                  <button
                    type="button"
                    onClick={() => startEditRate(supplier)}
                    disabled={isRowLocked}
                    className={controls.secondary}
                  >
                    Edit rate
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleStatus(supplier)}
                  disabled={isRowLocked}
                  className={controls.ghost}
                >
                  {isStatusLoading ? "Updating..." : nextStatus === "suspended" ? "Suspend" : "Reactivate"}
                </button>
              </div>}

              {canManage && rowError && (
                <p className="mt-3 rounded-md border border-rose-800/30 bg-rose-50 px-2.5 py-2 text-xs text-rose-800">
                  {rowError}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
