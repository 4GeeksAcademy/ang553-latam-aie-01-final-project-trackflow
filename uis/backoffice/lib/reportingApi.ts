import { authFetch } from "@/lib/authFetch";
import type { WeeklyPerformanceReport } from "@/types/reporting";

const BASE_URL: string = process.env.NEXT_PUBLIC_API_URL ?? "";

export class ReportingApiError extends Error {
  constructor(message: string, public readonly statusCode?: number) {
    super(message);
    this.name = "ReportingApiError";
  }
}

async function errorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string" && body.detail.trim()) return body.detail;
  } catch {
    // The status-specific UI remains useful when the backend body is unavailable.
  }
  return `Reporting request failed with status ${response.status}`;
}

export async function getWeeklyPerformanceReport(weekStart?: string): Promise<WeeklyPerformanceReport> {
  let response: Response;
  try {
    response = await authFetch(
      `${BASE_URL}/reporting/weekly-warehouse-client-performance${weekStart ? `?week_start=${encodeURIComponent(weekStart)}` : ""}`,
      { method: "GET", headers: { Accept: "application/json" }, cache: "no-store" },
      { pathTemplate: "/reporting/weekly-warehouse-client-performance" },
    );
  } catch {
    throw new ReportingApiError("No se pudo conectar con el servicio de reporting.");
  }
  if (!response.ok) {
    throw new ReportingApiError(await errorDetail(response), response.status);
  }
  try {
    return (await response.json()) as WeeklyPerformanceReport;
  } catch {
    throw new ReportingApiError("El servicio de reporting devolvió una respuesta inválida.");
  }
}

export interface ReportingRunAccepted {
  task_id: string;
  run_id: string;
  week_start: string;
  status: "pending";
}

export interface ReportingTask {
  task_id: string;
  run_id: string;
  week_start: string;
  status: "pending" | "started" | "success" | "failure";
  pipeline_status: string | null;
  execution_state: string;
  published: boolean | null;
  error_code: string | null;
}

const REPORTING_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function reportingRequest(
  path: string,
  template: string,
  init?: RequestInit,
): Promise<Record<string, unknown>> {
  let response: Response;

  try {
    response = await authFetch(
      `${BASE_URL}${path}`,
      { cache: "no-store", ...init },
      { pathTemplate: template },
    );
  } catch {
    throw new ReportingApiError(
      "No se pudo conectar con Reporting."
    );
  }

  if (!response.ok) {
    const messages: Record<number, string> = {
      401: "Tu sesión no es válida.",
      403: "Se requiere permiso de administrador.",
      404: "No se encontró la ejecución.",
      409: "Ya existe una ejecución pendiente o activa para esa semana.",
      422: "Selecciona una semana cerrada válida.",
      503: "El servicio no puede aceptar la ejecución actualmente.",
    };

    throw new ReportingApiError(
      messages[response.status] ?? "Error de Reporting.",
      response.status,
    );
  }

  const value: unknown = await response.json();

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new ReportingApiError("Respuesta inválida.");
  }

  return value as Record<string, unknown>;
}

export async function startReportingRun(
  weekStart?: string,
): Promise<ReportingRunAccepted> {
  const value = await reportingRequest(
    "/reporting/pipeline-runs",
    "/reporting/pipeline-runs",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        weekStart ? { week_start: weekStart } : {}
      ),
    },
  );

  if (
    typeof value.task_id !== "string" ||
    !REPORTING_UUID.test(value.task_id) ||
    typeof value.run_id !== "string" ||
    !REPORTING_UUID.test(value.run_id) ||
    typeof value.week_start !== "string" ||
    value.status !== "pending"
  ) {
    throw new ReportingApiError(
      "La aceptación del pipeline no pudo verificarse."
    );
  }

  return {
    task_id: value.task_id,
    run_id: value.run_id,
    week_start: value.week_start,
    status: "pending",
  };
}

export async function getReportingTask(
  taskId: string,
  signal?: AbortSignal,
): Promise<ReportingTask> {
  if (!REPORTING_UUID.test(taskId)) {
    throw new ReportingApiError("Identificador inválido.");
  }

  const value = await reportingRequest(
    `/tasks/${encodeURIComponent(taskId)}`,
    "/tasks/{task_id}",
    { signal },
  );

  if (
    value.task_id !== taskId ||
    typeof value.run_id !== "string" ||
    typeof value.week_start !== "string" ||
    typeof value.execution_state !== "string" ||
    !["pending", "started", "success", "failure"]
      .includes(String(value.status)) ||
    !(value.published === null ||
      typeof value.published === "boolean")
  ) {
    throw new ReportingApiError(
      "El estado de ejecución no pudo verificarse."
    );
  }

  return {
    task_id: taskId,
    run_id: value.run_id,
    week_start: value.week_start,
    status: value.status as ReportingTask["status"],
    execution_state: value.execution_state,
    pipeline_status:
      typeof value.pipeline_status === "string"
        ? value.pipeline_status : null,
    published: value.published,
    error_code:
      typeof value.error_code === "string"
        ? value.error_code : null,
  };
}
