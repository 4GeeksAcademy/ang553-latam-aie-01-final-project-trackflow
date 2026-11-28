/**
 * Outbound Stock Exit page for TrackFlow Backoffice.
 *
 * Route: ``/backoffice/inventory/orders/outbound``
 *
 * Loads the full SKU list via ``getInventoryProducts()`` and delegates
 * form rendering to ``<OutboundStockForm />``.
 *
 * Supports pre-selection via ``?sku_id=<id>`` query parameter.
 *
 * **Fase 4** — Full form with client-side validation and real POST
 * integration via createStockExit().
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
import { OutboundStockPageContent } from "./OutboundStockPageContent";

/**
 * Top-level page component.
 *
 * Wraps the content in ``<Suspense>`` because
 * ``OutboundStockPageContent`` uses ``useSearchParams()``.
 */
export default function OutboundStockPage() {
  return (
    <AuthGuard>
      <PilotShell>
        <header className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--tf-pilot-accent)]">
            TrackFlow Internal
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl text-[color:var(--tf-pilot-navy)]">
            Register outbound
          </h2>
          <p className="mt-1 text-sm text-[color:var(--tf-pilot-muted)]">
            Record a stock exit (dispatch or loss) from a TrackFlow
            warehouse.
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
          <OutboundStockPageContent />
        </Suspense>
      </PilotShell>
    </AuthGuard>
  );
}
