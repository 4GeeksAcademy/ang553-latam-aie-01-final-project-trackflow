"use client";

import controls from "@/components/layout/PilotControls.module.css";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import ReportingExecution from "./ReportingExecution";
import { listOperationalClients as loadAccessibleClients } from "@/lib/incidentsApi";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { PilotShell } from "@/components/layout/PilotShell";
import {
  getWeeklyPerformanceReport,
  ReportingApiError,
} from "@/lib/reportingApi";
import type { WeeklyPerformanceReport } from "@/types/reporting";

function StateMessage({ title, detail, empty = false }: { title: string; detail: string; empty?: boolean }) {
  return (
    <section className={`rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5 shadow-[var(--tf-pilot-shadow)] ${empty ? "border-l-4 border-l-cyan-700" : ""}`} role="status">
      <h3 className="text-lg font-semibold tracking-tight text-[color:var(--tf-pilot-navy)]">{title}</h3>
      <p className="mt-1 max-w-prose text-sm text-[color:var(--tf-pilot-muted)]">{detail}</p>
    </section>
  );
}

function formatRate(value: number): string {
  return new Intl.NumberFormat("es-ES", {
    style: "percent",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

export default function ReportingPage() {
  const { user } = useAuth();

  return (
    <AuthGuard>
      {user && (
        <ReportingPageContent
          key={`${user.id}:${user.role}`}
          userId={user.id}
          isAdmin={user.role === "admin"}
        />
      )}
    </AuthGuard>
  );
}

function ReportingPageContent({
  userId,
  isAdmin,
}: {
  userId: string;
  isAdmin: boolean;
}) {
  const [report, setReport] = useState<WeeklyPerformanceReport | null>(null);
  const [error, setError] = useState<ReportingApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [clientNames, setClientNames] = useState<Map<string, string>>(
    () => new Map()
  );

  useEffect(() => {
    let cancelled = false;

    void loadAccessibleClients()
      .then((clients) => {
        if (!cancelled) {
          setClientNames(
            new Map(
              clients.map((client) => [
                client.client_id,
                client.display_name,
              ])
            )
          );
        }
      })
      .catch(() => {
        if (!cancelled) setClientNames(new Map());
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);
  const [selectedWeek, setSelectedWeek] =
    useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    void getWeeklyPerformanceReport(selectedWeek)
      .then((nextReport) => {
        if (!cancelled) setReport(nextReport);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (
          caught instanceof ReportingApiError &&
          [401, 403].includes(caught.statusCode ?? 0)
        ) {
          setReport(null);
        }
        setError(
          caught instanceof ReportingApiError
            ? caught
            : new ReportingApiError("No se pudo cargar el reporte semanal."),
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey, selectedWeek]);

  const retry = useCallback(() => {
    setClientNames(new Map());
    setLoading(true);
    setError(null);
    setReloadKey((value) => value + 1);
  }, []);

  const handlePublished = useCallback(
    (weekStart: string) => {
      setSelectedWeek(weekStart);
      retry();
    },
    [retry],
  );

  const errorCopy =
    error?.statusCode === 404
      ? ["No hay una publicación disponible", "El pipeline todavía no ha publicado una semana válida."]
      : error?.statusCode === 401
        ? ["Autenticación requerida", "Tu sesión no es válida. Inicia sesión nuevamente."]
        : error?.statusCode === 403
          ? ["Permiso insuficiente", "Este reporte requiere un rol de administrador o manager."]
          : ["Error del servicio de reporting", error?.message ?? "El servicio no está disponible."];

  return (
    <AuthGuard>
      <PilotShell>
        <header className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--tf-pilot-accent)]">TrackFlow Internal</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl text-[color:var(--tf-pilot-navy)]">Reporte Semanal de Desempeño por Almacén y Cliente</h2>
          <p className="mt-2 text-sm tabular-nums text-[color:var(--tf-pilot-muted)]">
            {report ? `Semana del ${report.week_start}` : "Última publicación semanal válida"}
          </p>
        </header>

        {isAdmin && (
          <ReportingExecution
            userId={userId}
            onPublished={handlePublished}
          />
        )}

        {loading && <StateMessage title="Cargando reporte" detail="Consultando la publicación semanal…" />}
        {!loading && error && (
          <div>
            <StateMessage title={errorCopy[0]} detail={errorCopy[1]} empty={error.statusCode === 404} />
            {error.statusCode !== 401 && error.statusCode !== 403 && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={retry}
                  className={controls.secondary}
                >
                  Reintentar
                </button>
              </div>
            )}
          </div>
        )}
        {!loading && report && report.entries.length === 0 && (
          <StateMessage empty title="Publicación sin filas" detail="La semana fue publicada, pero no contiene combinaciones de almacén y cliente." />
        )}
        {!loading && report && report.entries.length > 0 && (
          <div className="min-w-0 max-w-full overflow-x-auto rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)]">
            <table className="w-full min-w-max text-left text-sm">
              <caption className="sr-only">Indicadores semanales por almacén y cliente</caption>
              <thead className="border-b border-[color:var(--tf-pilot-line)] text-xs uppercase tracking-wider text-[color:var(--tf-pilot-muted)]">
                <tr>
                  {[
                    "Almacén",
                    "Cliente",
                    "Volumen de entrada",
                    "Throughput de salida",
                    "Frecuencia de quiebre de stock",
                    "Tasa de discrepancia",
                    "Eventos de discrepancia",
                  ].map((label) => <th key={label} className={`px-4 py-2.5 ${["Almacén", "Cliente"].includes(label) ? "" : "text-right"}`}>{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {report.entries.map((entry) => (
                  <tr key={`${entry.warehouse}:${entry.client_id}`} className="border-b border-[color:var(--tf-pilot-line)] text-[color:var(--tf-pilot-ink)] last:border-0">
                    <td className="px-4 py-2.5">{entry.warehouse}</td>
                    <td className="px-4 py-3" title={entry.client_id}>
                      {clientNames.get(entry.client_id) ?? entry.client_id}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{entry.inbound_units_count}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{entry.outbound_orders_count}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{entry.stockout_events_count}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatRate(entry.discrepancy_rate)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{entry.discrepancy_events_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PilotShell>
    </AuthGuard>
  );
}
