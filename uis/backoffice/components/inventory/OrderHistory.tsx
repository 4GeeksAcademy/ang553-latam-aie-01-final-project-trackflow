/**
 * Order History component for TrackFlow Backoffice.
 *
 * Displays a read-only table of all inventory movements (inbound &
 * outbound) returned by the backend ``getInventoryOrders()``.
 *
 * **Fase 5.2** — Enhanced presentation with:
 * - Movement badges (coloured, textual) distinguishing inbound,
 *   outbound-dispatch, and outbound-loss.
 * - Specific columns for ``reference``, ``exit_type``, and
 *   ``tracking_number`` so operators can inspect every field the
 *   backend provides.
 * - Timezone-safe ``created_at`` derived from the ISO string
 *   components directly, avoiding implicit ``Date`` conversions.
 *
 * @remarks
 * - Loading / error / empty states are handled here.
 * - No write/action columns (edit, delete, revert, approve, etc.).
 * - Order is preserved as received from ``getInventoryOrders()``.
 */

"use client";

import type { InventoryOrderResponse, MovementType, ExitType } from "@/types/inventory";

/* ── Movement badges ────────────────────────────────────────────────────── */

interface BadgeStyle {
  container: string;
  text: string;
}

const MOVEMENT_BADGE: Record<MovementType, BadgeStyle> = {
  inbound: {
    container: "border-emerald-500/30 bg-emerald-50",
    text: "text-emerald-800",
  },
  outbound: {
    container: "border-rose-500/30 bg-rose-50",
    text: "text-rose-800",
  },
};

const EXIT_TYPE_BADGE: Record<ExitType, BadgeStyle> = {
  dispatch: {
    container: "border-amber-500/30 bg-amber-50",
    text: "text-amber-900",
  },
  loss: {
    container: "border-slate-300 bg-slate-100",
    text: "text-[color:var(--tf-pilot-muted)]",
  },
};

/* ── Props ──────────────────────────────────────────────────────────────── */

interface OrderHistoryProps {
  /** The full list of inventory orders from the API. */
  orders: InventoryOrderResponse[];
  /** Whether the initial data fetch is still in progress. */
  isLoading: boolean;
  /** A human-readable error message, or null. */
  errorMessage: string | null;
}

/* ── Safe date formatting ───────────────────────────────────────────────── */

/**
 * Format an ISO-8601 date string to ``YYYY-MM-DD HH:mm:ss``.
 *
 * **Timezone strategy** — The value is parsed textually from the ISO
 * string components (``YYYY-MM-DDTHH:mm:ss``) without going through
 * ``new Date()``, which would introduce an implicit conversion to the
 * local timezone.  This guarantees the timestamp displayed matches
 * exactly what the backend sent, regardless of the observer's locale.
 *
 * If the string does not match the expected ISO pattern the raw value
 * is returned as a fallback so no data is silently lost.
 *
 * Examples: ``"2026-09-05 14:30:00"``, ``"2026-09-05 02:05:00"``
 */
function formatDate(raw: string): string {
  if (!raw) return "—";
  // Extract date and time components from ISO 8601 without timezone
  // conversion.  Handles "2026-09-05T14:30:00", "2026-09-05T14:30:00Z",
  // "2026-09-05T14:30:00+02:00" — the regex only captures the first
  // 19 characters (date + time).
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/);
  if (match) {
    return `${match[1]} ${match[2]}`;
  }
  // Fallback: show the raw string so information is never hidden.
  return raw;
}

/* ── Skeleton rows ──────────────────────────────────────────────────────── */

/** Number of columns in the data table — must match thead. */
const COLUMN_COUNT = 9;

function SkeletonRow() {
  return (
    <tr className="border-b border-[color:var(--tf-pilot-line)]">
      {Array.from({ length: COLUMN_COUNT }).map((_, i) => (
        <td key={i} className="px-4 py-2.5">
          <div className="h-4 w-20 rounded bg-slate-200 animate-pulse" />
        </td>
      ))}
    </tr>
  );
}

/* ── Component ──────────────────────────────────────────────────────────── */

/**
 * Order history table.
 *
 * Shows a loading skeleton, error panel, empty-state message, or the
 * full responsive table of movements.
 */
export function OrderHistory({
  orders,
  isLoading,
  errorMessage,
}: OrderHistoryProps) {
  /* ── Loading ──────────────────────────────────────────────────── */
  if (isLoading) {
    return (
      <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
        <div className="overflow-x-auto">
          <table className="w-full min-w-max text-left text-sm">
            <thead>
              <tr className="border-b border-[color:var(--tf-pilot-line)] text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--tf-pilot-muted)]">
                <th className="px-4 py-2.5">Movement</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">SKU</th>
                <th className="px-4 py-2.5">Qty</th>
                <th className="px-4 py-2.5">Warehouse</th>
                <th className="px-4 py-2.5">Reference / Tracking</th>
                <th className="whitespace-nowrap px-4 py-2.5">Created At</th>
              </tr>
            </thead>
            <tbody>
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-[color:var(--tf-pilot-muted)]">Loading movements…</p>
      </section>
    );
  }

  /* ── Error ────────────────────────────────────────────────────── */
  if (errorMessage) {
    return (
      <section className="rounded-2xl border border-rose-800/30 bg-rose-50 p-6">
        <h3 className="text-base font-semibold text-rose-800">
          Could not load order history
        </h3>
        <p className="mt-2 text-sm text-rose-800">{errorMessage}</p>
      </section>
    );
  }

  /* ── Empty ────────────────────────────────────────────────────── */
  if (orders.length === 0) {
    return (
      <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
        <h3 className="text-lg font-semibold text-[color:var(--tf-pilot-navy)]">Order history</h3>
        <p className="mt-2 text-sm text-[color:var(--tf-pilot-muted)]">
          No inventory movements have been recorded yet.
        </p>
      </section>
    );
  }

  /* ── Success — table ─────────────────────────────────────────── */
  return (
    <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-left text-sm">
          <thead>
            <tr className="border-b border-[color:var(--tf-pilot-line)] text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--tf-pilot-muted)]">
              <th className="px-4 py-2.5">Movement</th>
              <th className="px-4 py-2.5">Type</th>
              <th className="px-4 py-2.5">Product</th>
              <th className="px-4 py-2.5">SKU</th>
              <th className="px-4 py-2.5">Qty</th>
              <th className="px-4 py-2.5">Warehouse</th>
              <th className="px-4 py-2.5">Reference / Tracking</th>
              <th className="whitespace-nowrap px-4 py-2.5">Created At</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr
                key={`${order.movement_type}-${order.id}`}
                className="border-b border-[color:var(--tf-pilot-line)] transition-colors last:border-b-0 hover:bg-slate-50"
              >
                {/* Movement type badge */}
                <td className="px-4 py-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                      MOVEMENT_BADGE[order.movement_type].container
                    } ${MOVEMENT_BADGE[order.movement_type].text}`}
                  >
                    {order.movement_type === "inbound" ? "Inbound" : "Outbound"}
                  </span>
                </td>

                {/* Exit-type badge (only for outbound) */}
                <td className="px-4 py-2.5">
                  {order.movement_type === "inbound" ? (
                    <span className="text-xs text-[color:var(--tf-pilot-muted)]">—</span>
                  ) : order.exit_type === "dispatch" ? (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${EXIT_TYPE_BADGE.dispatch.container} ${EXIT_TYPE_BADGE.dispatch.text}`}
                    >
                      Dispatch
                    </span>
                  ) : order.exit_type === "loss" ? (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${EXIT_TYPE_BADGE.loss.container} ${EXIT_TYPE_BADGE.loss.text}`}
                    >
                      Loss
                    </span>
                  ) : (
                    <span className="text-xs text-[color:var(--tf-pilot-muted)]">—</span>
                  )}
                </td>

                {/* Product name */}
                <td className="px-4 py-2.5 text-[color:var(--tf-pilot-navy)]">
                  {order.sku_name}
                </td>

                {/* SKU code */}
                <td className="px-4 py-2.5 font-mono text-xs text-[color:var(--tf-pilot-muted)]">
                  {order.sku_code}
                </td>

                {/* Quantity */}
                <td className="px-4 py-2.5 text-[color:var(--tf-pilot-navy)]">
                  {order.quantity}
                </td>

                {/* Warehouse */}
                <td className="px-4 py-2.5 text-[color:var(--tf-pilot-muted)]">
                  {order.warehouse}
                </td>

                {/* Reference / Tracking number */}
                <td className="px-4 py-2.5 font-mono text-xs text-[color:var(--tf-pilot-muted)] max-w-[180px] break-all">
                  {order.movement_type === "inbound"
                    ? (order.reference ?? <span className="text-[color:var(--tf-pilot-muted)]">—</span>)
                    : order.exit_type === "dispatch"
                      ? (order.tracking_number ?? <span className="text-[color:var(--tf-pilot-muted)]">—</span>)
                      : <span className="text-[color:var(--tf-pilot-muted)]">—</span>}
                </td>

                {/* Created At */}
                <td className="whitespace-nowrap px-4 py-2.5 text-[color:var(--tf-pilot-muted)]">
                  {formatDate(order.created_at)}
                </td>

              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
