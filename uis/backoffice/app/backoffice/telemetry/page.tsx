/**
 * Telemetry Dashboard page for TrackFlow Backoffice.
 *
 * Consumes ``GET /telemetry/report`` and displays the four operational
 * metrics returned by the backend: event volume, operational failures,
 * stock insufficiency, and auth failure rate.
 *
 * This is a **technical** dashboard — no business KPIs, no recalculated
 * metrics, no date pickers. The period defaults to the last 7 days.
 *
 * @remarks
 * - Requires authentication via ``<AuthGuard />``.
 * - Uses the existing visual pilot shell for consistent layout.
 * - State management via ``useApiResource`` (loading / error / success).
 */

"use client";

import controls from "@/components/layout/PilotControls.module.css";
import { formatPeriodTimestamp } from "./formatPeriodTimestamp";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { PilotShell } from "@/components/layout/PilotShell";
import { useApiResource } from "@/hooks/useApiResource";
import { getTelemetryReport } from "@/lib/telemetryReportApi";
import type {
  TelemetryReport,
  EventVolumeRecord,
  OperationalFailureRecord,
  StockInsufficiencyRecord,
  AuthFailureRateRecord,
} from "@/types/telemetry";

/* ── Small summary cards ──────────────────────────────────────────────────── */

function SummaryCard({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-4 shadow-[var(--tf-pilot-shadow)]">
      <p className="text-xs font-medium uppercase tracking-wider text-[color:var(--tf-pilot-muted)]">
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl text-[color:var(--tf-pilot-navy)]">{value}</p>
    </div>
  );
}

/* ── Generic table component ──────────────────────────────────────────────── */

function DataTable({
  caption,
  columns,
  rows,
  rowKey,
}: {
  caption: string;
  columns: { key: string; label: string }[];
  rows: Record<string, unknown>[];
  rowKey: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm italic text-[color:var(--tf-pilot-muted)]">
        No data available for this metric.
      </p>
    );
  }

  return (
    <div className="min-w-0 max-w-full overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-[color:var(--tf-pilot-line)] text-xs font-semibold tracking-wide text-[color:var(--tf-pilot-muted)]">
            {columns.map((col) => (
              <th key={col.key} scope="col" className="px-3 py-2.5">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={String(row[rowKey])}
              className="border-b border-[color:var(--tf-pilot-line)] text-[color:var(--tf-pilot-ink)] last:border-0"
            >
              {columns.map((col) => (
                <td key={col.key} className="px-3 py-2.5 whitespace-nowrap">
                  {formatCell(row[col.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatCell(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  return String(value);
}

/* ── Metric section wrapper ───────────────────────────────────────────────── */

function MetricSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5 shadow-[var(--tf-pilot-shadow)]">
      <h3 className="mb-4 text-lg font-semibold text-[color:var(--tf-pilot-navy)]">{title}</h3>
      {children}
    </section>
  );
}

/* ── Auth failure rate display ────────────────────────────────────────────── */

function AuthFailureRateTable({
  records,
}: {
  records: AuthFailureRateRecord[];
}) {
  if (records.length === 0) {
    return (
      <p className="text-sm italic text-[color:var(--tf-pilot-muted)]">
        No authentication data for this period.
      </p>
    );
  }

  return (
    <div className="min-w-0 max-w-full overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm">
        <caption className="sr-only">Auth failure rate by day</caption>
        <thead>
          <tr className="border-b border-[color:var(--tf-pilot-line)] text-xs font-semibold tracking-wide text-[color:var(--tf-pilot-muted)]">
            <th scope="col" className="px-3 py-2.5">Day</th>
            <th scope="col" className="px-3 py-2.5">Failed</th>
            <th scope="col" className="px-3 py-2.5">Succeeded</th>
            <th scope="col" className="px-3 py-2.5">Total</th>
            <th scope="col" className="px-3 py-2.5">Failure Rate</th>
          </tr>
        </thead>
        <tbody>
          {records.map((rec) => (
            <tr
              key={rec.day}
              className="border-b border-[color:var(--tf-pilot-line)] text-[color:var(--tf-pilot-ink)] last:border-0"
            >
              <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{rec.day}</td>
              <td className="px-3 py-2.5">{rec.failed}</td>
              <td className="px-3 py-2.5">{rec.succeeded}</td>
              <td className="px-3 py-2.5">{rec.total}</td>
              <td className="px-3 py-2.5 font-medium tabular-nums">
                {(rec.failure_rate * 100).toFixed(1)}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Helpers for summary cards ────────────────────────────────────────────── */

function totalEvents(records: EventVolumeRecord[]): number {
  return records.reduce((sum, r) => sum + r.count, 0);
}

function totalFailures(records: OperationalFailureRecord[]): number {
  return records.reduce((sum, r) => sum + r.count, 0);
}

function totalStockInsufficiency(records: StockInsufficiencyRecord[]): number {
  return records.reduce((sum, r) => sum + r.count, 0);
}

function totalAuthAttempts(records: AuthFailureRateRecord[]): number {
  return records.reduce((sum, r) => sum + r.total, 0);
}

/* ── Loading skeleton ─────────────────────────────────────────────────────── */

function LoadingSkeleton() {
  return (
    <div className="space-y-8" role="status" aria-live="polite">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="animate-pulse rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-4 shadow-[var(--tf-pilot-shadow)]"
          >
            <div className="mb-2 h-3 w-20 rounded bg-slate-200" />
            <div className="h-8 w-16 rounded bg-slate-200" />
          </div>
        ))}
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5 shadow-[var(--tf-pilot-shadow)]"
        >
          <div className="mb-4 h-5 w-48 rounded bg-slate-200" />
          <div className="space-y-2">
            <div className="h-4 w-full rounded bg-slate-200" />
            <div className="h-4 w-3/4 rounded bg-slate-200" />
            <div className="h-4 w-1/2 rounded bg-slate-200" />
          </div>
        </div>
      ))}
      <p className="text-xs text-[color:var(--tf-pilot-muted)]">Loading telemetry report…</p>
    </div>
  );
}

/* ── Error display ────────────────────────────────────────────────────────── */

function ErrorDisplay({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="rounded-2xl border border-rose-400/20 bg-rose-50 p-6 text-center"
      role="alert"
    >
      <p className="text-sm font-medium text-rose-800">
        Failed to load telemetry report
      </p>
      <p className="mt-2 text-sm text-[color:var(--tf-pilot-muted)]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={`${controls.secondary} mt-4`}
        >
          Retry
        </button>
      )}
    </div>
  );
}

/* ── Empty state ──────────────────────────────────────────────────────────── */

function EmptyState() {
  return (
    <div className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-10 text-center">
      <p className="text-lg font-medium text-[color:var(--tf-pilot-muted)]">
        No telemetry data for this period
      </p>
      <p className="mt-2 text-sm text-[color:var(--tf-pilot-muted)]">
        The default 7-day window returned no events. Check that the telemetry
        pipeline has ingested events for the current period.
      </p>
    </div>
  );
}

/* ── Page component ───────────────────────────────────────────────────────── */

export default function TelemetryDashboard() {
  const {
    data: report,
    isLoading,
    error,
    reload,
  } = useApiResource<TelemetryReport>(
    getTelemetryReport,
    "Failed to load telemetry report.",
    // Initial empty state matching the real contract shape
    {
      period: { from: "", to: "" },
      metrics: {
        event_volume_by_day_and_type: [],
        operational_failures_by_type_and_day: [],
        stock_insufficiency_by_day_warehouse_category: [],
        auth_failure_rate: [],
      },
    },
  );

  const metrics = report.metrics;
  const eventVolume = metrics.event_volume_by_day_and_type;
  const operationalFailures = metrics.operational_failures_by_type_and_day;
  const stockInsufficiency = metrics.stock_insufficiency_by_day_warehouse_category;
  const authRate = metrics.auth_failure_rate;

  const hasData =
    eventVolume.length > 0 ||
    operationalFailures.length > 0 ||
    stockInsufficiency.length > 0 ||
    authRate.length > 0;

  return (
    <AuthGuard>
      <PilotShell>
        {/* Header */}
        <header className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--tf-pilot-accent)]">
            TrackFlow Internal
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl text-[color:var(--tf-pilot-navy)]">
            Telemetry Report
          </h2>
          <p className="mt-1 text-sm text-[color:var(--tf-pilot-muted)]">
            Operational visibility for the last reported period.
          </p>
        </header>

        {/* Loading state */}
        {isLoading && <LoadingSkeleton />}

        {/* Error state */}
        {!isLoading && error && (
          <ErrorDisplay message={error} onRetry={reload} />
        )}

        {/* Empty state */}
        {!isLoading && !error && !hasData && <EmptyState />}

        {/* Success state */}
        {!isLoading && !error && hasData && (
          <div className="space-y-8">
            {/* Period info */}
            {report.period.from && report.period.to && (
              <div className="min-w-0 rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] px-4 py-3 text-sm">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[color:var(--tf-pilot-muted)]">Reporting period</p>
                <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="text-xs text-[color:var(--tf-pilot-muted)]">From</dt>
                    <dd className="break-words font-medium tabular-nums">
                      <time dateTime={report.period.from} title={report.period.from}>{formatPeriodTimestamp(report.period.from)}</time>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-[color:var(--tf-pilot-muted)]">To</dt>
                    <dd className="break-words font-medium tabular-nums">
                      <time dateTime={report.period.to} title={report.period.to}>{formatPeriodTimestamp(report.period.to)}</time>
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {/* Summary cards (presentation-only sums of received data) */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <SummaryCard
                label="Total events"
                value={String(totalEvents(eventVolume))}
              />
              <SummaryCard
                label="Operational failures"
                value={String(totalFailures(operationalFailures))}
              />
              <SummaryCard
                label="Stock insufficiency"
                value={String(totalStockInsufficiency(stockInsufficiency))}
              />
              <SummaryCard
                label="Auth attempts"
                value={String(totalAuthAttempts(authRate))}
              />
            </div>

            {/* A — Event Volume */}
            <MetricSection title="A. Event Volume">
              <DataTable
                caption="Event volume by day and type"
                columns={[
                  { key: "day", label: "Day" },
                  { key: "event_type", label: "Event Type" },
                  { key: "count", label: "Count" },
                ]}
                rows={eventVolume as unknown as Record<string, unknown>[]}
                rowKey="day"
              />
            </MetricSection>

            {/* B — Operational Failures */}
            <MetricSection title="B. Operational Failures">
              <DataTable
                caption="Operational failures by type and day"
                columns={[
                  { key: "day", label: "Day" },
                  { key: "event_type", label: "Failure Type" },
                  { key: "count", label: "Count" },
                ]}
                rows={
                  operationalFailures as unknown as Record<string, unknown>[]
                }
                rowKey="day"
              />
            </MetricSection>

            {/* C — Stock Insufficiency */}
            <MetricSection title="C. Stock Insufficiency">
              <DataTable
                caption="Stock insufficiency by day, warehouse and category"
                columns={[
                  { key: "day", label: "Day" },
                  { key: "warehouse", label: "Warehouse" },
                  { key: "product_category", label: "Product Category" },
                  { key: "count", label: "Count" },
                ]}
                rows={
                  stockInsufficiency as unknown as Record<string, unknown>[]
                }
                rowKey="day"
              />
            </MetricSection>

            {/* D — Auth Failure Rate */}
            <MetricSection title="D. Auth Failure Rate">
              <AuthFailureRateTable records={authRate} />
            </MetricSection>
          </div>
        )}
      </PilotShell>
    </AuthGuard>
  );
}
