/**
 * Inbound Stock Entry page for TrackFlow Backoffice.
 *
 * Route: ``/backoffice/inventory/orders/inbound``
 *
 * Loads the full SKU list via ``getInventoryProducts()`` and delegates
 * form rendering to ``<InboundStockForm />``.
 *
 * Supports pre-selection via ``?sku_id=<id>`` query parameter.
 *
 * **Fase 3** — Full form with real POST integration via
 * ``createStockEntry()``.  Submit, success and error states are
 * reflected in the UI.
 *
 * @remarks
 * - Protected by ``<AuthGuard />`` (client-side).
 * - Uses ``<BackofficeHeader />`` for consistent layout.
 * - ``useSearchParams()`` is isolated behind a ``<Suspense>`` boundary
 *   to comply with Next.js 16 App Router requirements and avoid build
 *   errors.
 */

"use client";

import { Suspense } from "react";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { PilotShell } from "@/components/layout/PilotShell";
import { InboundStockPageContent } from "./InboundStockPageContent";

/**
 * Top-level page component.
 *
 * Wraps the content in ``<Suspense>`` because
 * ``InboundStockPageContent`` uses ``useSearchParams()``.
 */
export default function InboundStockPage() {
  return (
    <AuthGuard>
      <PilotShell>
        <header className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--tf-pilot-accent)]">
            TrackFlow Internal
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl text-[color:var(--tf-pilot-navy)]">
            Register inbound
          </h2>
          <p className="mt-1 text-sm text-[color:var(--tf-pilot-muted)]">
            Record a merchandise receipt in a TrackFlow warehouse.
          </p>
        </header>

        <Suspense
          fallback={
            <div className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
              <div className="animate-pulse space-y-4">
                <div className="h-5 w-48 rounded bg-slate-200" />
                <div className="h-10 w-full rounded bg-[var(--tf-pilot-subtle)]" />
                <div className="h-10 w-full rounded bg-[var(--tf-pilot-subtle)]" />
                <div className="h-10 w-full rounded bg-[var(--tf-pilot-subtle)]" />
              </div>
              <p className="mt-3 text-sm text-[color:var(--tf-pilot-muted)]">
                Loading…
              </p>
            </div>
          }
        >
          <InboundStockPageContent />
        </Suspense>
      </PilotShell>
    </AuthGuard>
  );
}
