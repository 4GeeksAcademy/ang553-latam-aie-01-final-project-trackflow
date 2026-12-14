"use client";

import { useEffect, useRef, useState } from "react";
import controls from "@/components/layout/PilotControls.module.css";
import {
  getReportingTask,
  startReportingRun,
  type ReportingTask,
} from "@/lib/reportingApi";

export default function ReportingExecution({
  userId,
  onPublished,
}: {
  userId: string;
  onPublished: (weekStart: string) => void;
}) {
  const storageKey = `trackflow:reporting:task:${userId}`;

  const [week, setWeek] = useState("");
  const [taskId, setTaskId] = useState<string | null>(null);
  const [task, setTask] = useState<ReportingTask | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pollKey, setPollKey] = useState(0);

  const submitting = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(storageKey);
        if (saved) setTaskId(saved);
      } catch {
        // Tracking still works during the current session.
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [storageKey]);

  useEffect(() => {
    if (!taskId) return;

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const next = await getReportingTask(
          taskId,
          controller.signal,
        );

        if (controller.signal.aborted) return;

        setTask(next);
        setError(null);

        if (next.status === "success") {
          if (next.published === true) onPublished(next.week_start);
          return;
        }

        if (next.status === "failure") return;

        timer = setTimeout(() => void poll(), 2500);
      } catch (caught: unknown) {
        if (controller.signal.aborted) return;

        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudo consultar la ejecución.",
        );
      }
    };

    void poll();

    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [taskId, pollKey, onPublished]);

  const active = taskId !== null && (
    !task ||
    task.status === "pending" ||
    task.status === "started"
  );

  const begin = async () => {
    if (submitting.current || active) return;

    submitting.current = true;
    setStarting(true);
    setError(null);

    try {
      const accepted = await startReportingRun(
        week || undefined
      );

      setTask(null);
      setTaskId(accepted.task_id);

      try {
        sessionStorage.setItem(
          storageKey,
          accepted.task_id,
        );
      } catch {
        // Storage is optional, not a business dependency.
      }

    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo iniciar el pipeline.",
      );
    } finally {
      submitting.current = false;
      setStarting(false);
    }
  };

  let message = "Selecciona una semana o usa la última semana cerrada.";

  if (taskId && !task) {
    message = "Consultando ejecución aceptada...";
  } else if (task?.status === "pending") {
    message = "Solicitud aceptada. Pendiente de procesamiento.";
  } else if (task?.status === "started") {
    message = "Pipeline en ejecución.";
  } else if (
    task?.status === "success" &&
    task.pipeline_status === "succeeded_noop" &&
    task.published === true
  ) {
    message = "El reporte ya está actualizado.";
  } else if (task?.pipeline_status === "blocked_quality") {
    message = "Publicación bloqueada por controles de calidad.";
  } else if (
    task?.status === "success" &&
    task.published === true
  ) {
    message = "Reporte publicado correctamente.";
  } else if (task?.published === null && task.status === "failure") {
    message = "Resultado de publicación incierto. Requiere revisión.";
  } else if (task?.status === "success") {
    message = "Ejecución finalizada sin confirmar una publicación.";
  } else if (task?.status === "failure") {
    message = "La ejecución terminó con incidencias.";
  }

  return (
    <section className="mb-6 rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5">
      <h3 className="text-lg font-semibold">
        Generación del reporte semanal
      </h3>

      <label
        htmlFor="report-week"
        className="mt-4 block text-sm font-medium"
      >
        Inicio de semana (lunes, opcional)
      </label>

      <input
        id="report-week"
        type="date"
        value={week}
        disabled={starting || active}
        onChange={(event) => setWeek(event.target.value)}
        className={`mt-2 ${controls.field}`}
      />

      <button
        type="button"
        disabled={starting || active}
        onClick={() => void begin()}
        className={`mt-4 ${controls.primary}`}
      >
        {starting ? "Iniciando..." : "Generar reporte semanal"}
      </button>

      <p role="status" className="mt-4 text-sm">
        {message}
      </p>

      {task && (
        <div className="mt-3 space-y-1 text-sm">
          <p>Semana: {task.week_start}</p>
          <p>Estado técnico: {task.execution_state}</p>
          <p>Pipeline: {task.pipeline_status ?? "Sin resultado"}</p>
          {task.error_code && (
            <p>Incidencia: {task.error_code}</p>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="mt-3 text-sm text-rose-700">
          <p>{error}</p>

          {taskId && (
            <button
              type="button"
              className={`mt-2 ${controls.secondary}`}
              onClick={() => setPollKey((value) => value + 1)}
            >
              Consultar estado nuevamente
            </button>
          )}
        </div>
      )}
    </section>
  );
}
