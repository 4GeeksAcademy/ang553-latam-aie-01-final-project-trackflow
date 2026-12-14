"use client";

import controls from "@/components/layout/PilotControls.module.css";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { PilotShell } from "@/components/layout/PilotShell";
import { RfpApprovalInbox } from "@/components/rfp/RfpApprovalInbox";
import { useAuth } from "@/lib/AuthContext";
import {
  listRfpFinalDocuments,
  type RfpFinalDocumentSummary,
} from "@/lib/rfpApi";

import { authorizeAutomaticRfpActivation, listRfpActivationCandidates, type RfpActivationCandidate, getRfpFinalDocumentForTicket, getRfpResponse, getRfpTicket, listRfpTickets, RfpApiError, startRfpResponse, uploadRfp } from "@/lib/rfpApi";
import { mergeRfpAdminList } from "@/lib/rfpFeedState";
import { DEPARTMENT_LABELS, displayRfpDate as displayDate, JOB_LABELS, TICKET_LABELS } from "@/lib/rfpLabels";
import { CommercialRfpIntake, NewTicketBadge, RfpNotificationStatus } from "@/components/rfp/CommercialRfpIntake";
import { useRfpNotifications } from "@/lib/useRfpNotifications";
import type { RfpCarrierModel, RfpFinalDocument, RfpResponseEvaluation, RfpResponseGlobalTerms, RfpResponsePreview, RfpResponseRun, RfpSourceReference, RfpTicketDetail, RfpTicketListItem, RfpTicketStatus } from "@/types/rfp";

const POLL_INTERVAL_MS = 3000;
const SELECTED_TICKET_STORAGE_KEY = "trackflow.rfp.selected-ticket";
const CARRIER_MODEL_LABELS: Record<RfpCarrierModel, string> = {
  unknown: "Sin confirmar",
  trackflow_managed: "Gestionado por TrackFlow",
  customer_managed: "Gestionado por el cliente",
};
const RESPONSE_STATUS_LABELS: Record<RfpResponseRun["status"], string> = {
  pending: "Pendiente de inicio",
  generando_borrador: "Generando borrador",
  en_evaluación: "Evaluación automática en curso",
  ready_for_part3: "Evaluaciones automáticas aprobadas",
  needs_human_review: "Revisión humana necesaria",
  technical_failure: "Fallo técnico operativo",
};
const EVALUATION_STATUS_LABELS: Record<string, string> = {
  passed: "Aprobada automáticamente",
  ready_for_part3: "Aprobada automáticamente",
  needs_human_input: "Requiere información humana",
  iteration_limit_reached: "Límite de regeneraciones alcanzado",
  "en_evaluación": "En evaluación",
  not_started: "Todavía no iniciada",
};
const GLOBAL_COMPLIANCE_LABELS: Record<string, string> = {
  passed: "Evaluación global aprobada",
  failed: "Evaluación global no aprobada",
  "en_evaluación": "Evaluación global en curso",
  not_started: "Evaluación global todavía no ejecutada",
  technical_failure: "Evaluación global no ejecutada por fallo técnico",
};
const SECTION_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  generando_borrador: "Generando borrador",
  "en_evaluación": "En evaluación",
  passed: "Evaluación automática aprobada",
  needs_human_input: "Requiere información humana",
  iteration_limit_reached: "Límite de regeneraciones alcanzado",
  technical_failure: "Fallo técnico operativo",
};

type GlobalPreviewPayload = {
  currency: { value: "EUR" | "USD" | null; status: "documented" | "pending" };
  sla: {
    applicability: "applicable" | "not_applicable" | "pending";
    percentage: number | null;
    measurement_period: string | null;
    exclusions: string[];
  };
  volume_discounts: Array<{
    volume_from: number | null;
    volume_to: number | null;
    discount_percentage: number | null;
    condition: string;
    status: "documented" | "pending";
  }>;
  pending_commercial_items: Array<{ code: string; description: string; owner: string }>;
};

function displaySourceReference(reference: RfpSourceReference): string {
  return reference.line_start === reference.line_end
    ? `L${reference.line_start}`
    : `L${reference.line_start}–L${reference.line_end}`;
}

function isPollingTerminal(detail: RfpTicketDetail): boolean {
  return detail.status !== "analizando" || detail.job?.status === "succeeded" || detail.job?.status === "failed" || detail.job?.status === "dead_letter";
}

function statusClasses(status: RfpTicketStatus): string {
  if (status === "terminado") return controls.positive;
  if (status === "analisis_completo" || status === "en_evaluación") return controls.positive;
  if (status === "needs_human_review" || status === "esperando_aprobación") return controls.caution;
  if (status === "descartado") return controls.caution;
  return controls.chip;
}

function responseIsTerminal(response: RfpResponseRun | null): boolean {
  return response !== null && ["ready_for_part3", "needs_human_review", "technical_failure"].includes(response.status);
}

function parseGlobalPreview(content: string): GlobalPreviewPayload | null {
  try {
    const value = JSON.parse(content) as GlobalPreviewPayload;
    if (!value || typeof value !== "object" || !value.currency || !value.sla ||
        !Array.isArray(value.sla.exclusions) || !Array.isArray(value.volume_discounts) ||
        !Array.isArray(value.pending_commercial_items)) return null;
    return value;
  } catch {
    return null;
  }
}

function Preview({ preview }: { preview: RfpResponsePreview | null }) {
  if (!preview) return <p className="mt-3 text-sm text-[var(--tf-pilot-muted)]">Preview todavía no disponible.</p>;
  if (preview.gate_status !== "passed") return (
    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      Preview no autorizado ({preview.gate_status}). No se muestra contenido.
    </div>
  );
  return <div className="mt-3 max-w-full whitespace-pre-wrap break-words overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm leading-6 text-[var(--tf-pilot-ink)]">{preview.content}</div>;
}

function GlobalPreview({ preview }: { preview: RfpResponsePreview | null }) {
  if (!preview) return <p className="mt-3 text-sm text-[var(--tf-pilot-muted)]">Preview todavía no disponible.</p>;
  if (preview.gate_status !== "passed" || !preview.content) return (
    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      Preview no autorizado. No se muestra contenido comercial.
    </div>
  );
  const value = parseGlobalPreview(preview.content);
  if (!value) return <p className="mt-3 text-sm text-rose-800">El preview público no tiene un formato verificable.</p>;
  const slaLabel = value.sla.applicability === "applicable" ? "Aplicable" : value.sla.applicability === "not_applicable" ? "No aplicable" : "Pendiente de confirmación";
  return <section className="mt-4 min-w-0 space-y-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-[var(--tf-pilot-ink)]">
    <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
      <div><dt className="text-xs font-semibold uppercase text-[var(--tf-pilot-muted)]">Moneda</dt><dd className="mt-1 break-words">{value.currency.value ?? "Pendiente"} · {value.currency.status === "documented" ? "Documentada" : "Pendiente"}</dd></div>
      <div><dt className="text-xs font-semibold uppercase text-[var(--tf-pilot-muted)]">Aplicabilidad del SLA</dt><dd className="mt-1 break-words">{slaLabel}</dd></div>
      {value.sla.percentage !== null && <div><dt className="text-xs font-semibold uppercase text-[var(--tf-pilot-muted)]">Porcentaje</dt><dd className="mt-1">{value.sla.percentage}%</dd></div>}
      {value.sla.measurement_period && <div><dt className="text-xs font-semibold uppercase text-[var(--tf-pilot-muted)]">Periodo</dt><dd className="mt-1 break-words">{value.sla.measurement_period}</dd></div>}
    </dl>
    <div><h4 className="text-xs font-semibold uppercase text-[var(--tf-pilot-muted)]">Exclusiones</h4>{value.sla.exclusions.length > 0 ? <ul className="mt-2 list-disc space-y-1 pl-5">{value.sla.exclusions.map((item, index) => <li className="break-words" key={`sla-exclusion-${index}`}>{item}</li>)}</ul> : <p className="mt-1 text-[var(--tf-pilot-muted)]">Sin exclusiones aplicables.</p>}</div>
    <div className="min-w-0"><h4 className="text-xs font-semibold uppercase text-[var(--tf-pilot-muted)]">Descuentos por volumen</h4><div className="mt-2 overflow-hidden rounded-lg border border-[var(--tf-pilot-line)]"><table className="w-full table-fixed text-left text-xs [overflow-wrap:anywhere]"><thead className="bg-[var(--tf-pilot-subtle)] text-[var(--tf-pilot-muted)]"><tr><th className="w-1/4 p-2">Volumen</th><th className="w-1/4 p-2">Descuento</th><th className="w-1/2 p-2">Condición</th></tr></thead><tbody>{value.volume_discounts.map((row, index) => <tr key={`discount-${index}`} className="border-t border-[var(--tf-pilot-line)] align-top"><td className="break-words p-2">{row.volume_from ?? "—"}–{row.volume_to ?? "∞"} m³</td><td className="break-words p-2">{row.discount_percentage === null ? "Pendiente" : `${row.discount_percentage}%`}</td><td className="break-words p-2">{row.condition}</td></tr>)}</tbody></table></div></div>
    <div><h4 className="text-xs font-semibold uppercase text-amber-900">Información comercial obligatoria pendiente</h4>{value.pending_commercial_items.length > 0 ? <ul className="mt-2 space-y-2 text-amber-900">{value.pending_commercial_items.map((item) => <li className="break-words" key={`global-preview-${item.code}`}>{item.description} <span className="text-amber-900">— {item.owner}</span></li>)}</ul> : <p className="mt-1 text-[var(--tf-pilot-muted)]">No hay datos comerciales globales pendientes.</p>}</div>
  </section>;
}

function Evaluation({ evaluation, label }: { evaluation: RfpResponseEvaluation | null; label: string }) {
  if (!evaluation) return null;
  const pending = evaluation.blocks_commercial_completeness || evaluation.requires_human_input;
  const qualityFeedback = evaluation.actionable_feedback.filter((item) => !(
    item.startsWith("Required commercial term is not documented:") ||
    item.startsWith("Commercial inputs remain pending:") ||
    item === "Proposal currency is pending" ||
    item === "SLA applicability is pending" ||
    item.startsWith("A required volume-discount")
  ));
  return <div className="mt-3 min-w-0 text-sm">
    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--tf-pilot-muted)]">{label}</p>
    <p className={`mt-1 ${evaluation.overall_pass ? "text-emerald-800" : "text-amber-900"}`}>{evaluation.overall_pass ? "Aprobada automáticamente" : (EVALUATION_STATUS_LABELS[evaluation.terminal_status ?? ""] ?? "No aprobada")}{pending ? " · requiere información humana" : ""}</p>
    {qualityFeedback.length > 0 && <div className="mt-3"><p className="text-xs font-semibold uppercase text-[var(--tf-pilot-accent)]">Recomendaciones de calidad y legibilidad</p><ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--tf-pilot-muted)]">{qualityFeedback.map((item, index) => <li className="break-words" key={`${evaluation.evaluation_id}-feedback-${index}`}>{item}</li>)}</ul></div>}
  </div>;
}

function GlobalEvaluation({ terms }: { terms: RfpResponseGlobalTerms }) {
  const label = GLOBAL_COMPLIANCE_LABELS[terms.compliance_status] ?? "Evaluación global pendiente";
  const approved = terms.compliance_pass === true;
  const heading = approved ? "Aprobados" : terms.compliance_pass === false ? "No aprobados" : "Pendientes";
  return <>
    <div className="flex min-w-0 flex-wrap justify-between gap-2">
      <h3 className="font-semibold text-[var(--tf-pilot-navy)]">Términos globales: {heading}</h3>
      <span className={`break-words text-right text-xs ${approved ? "text-emerald-800" : "text-[var(--tf-pilot-accent)]"}`}>{label}{terms.iteration_count > 0 ? ` · generación global ${terms.iteration_count}/3` : ""}</span>
    </div>
    {!terms.evaluation_executed && terms.compliance_status === "en_evaluación" && <p className="mt-3 text-sm text-[var(--tf-pilot-accent)]">La evaluación global está en curso.</p>}
    {terms.evaluation_executed && terms.evaluation && terms.evaluation.actionable_feedback.length > 0 && <div className="mt-3 text-sm"><p className="text-xs font-semibold uppercase text-[var(--tf-pilot-accent)]">Hallazgos de compliance global</p><ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--tf-pilot-muted)]">{terms.evaluation.actionable_feedback.map((item, index) => <li className="break-words" key={`${terms.evaluation?.evaluation_id}-global-${index}`}>{item}</li>)}</ul></div>}
  </>;
}

function ResponseProgress({
  response,
  ticketFinished,
}: {
  response: RfpResponseRun;
  ticketFinished: boolean;
}) {
  const heading = response.technical_failure ? "Fallo técnico operativo" : response.outcome === "ready_for_part3" ? "Evaluaciones automáticas aprobadas" : response.outcome === "needs_human_review" ? "Revisión humana necesaria" : "Generación en curso";
  return <section aria-live="polite" className="min-w-0 space-y-4 overflow-hidden rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
    <div><p className="text-xs uppercase tracking-wider text-[var(--tf-pilot-accent)]">Resultado de generación de respuesta</p><h2 className="mt-1 text-lg font-semibold text-[var(--tf-pilot-navy)]">{ticketFinished ? "Fase de generación finalizada" : heading}</h2><p className="mt-1 text-sm text-[var(--tf-pilot-muted)]">{ticketFinished ? "Estado histórico de generación" : "Estado"}: {RESPONSE_STATUS_LABELS[response.status]}</p><p className="mt-1 text-xs text-[var(--tf-pilot-muted)]">Modelo de transportista: {CARRIER_MODEL_LABELS[response.carrier_model]}</p></div>
    {response.technical_failure && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">El worker no pudo completar el flujo. No existe un handoff empresarial consumible.</p>}
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">{response.departments.map((section) => <article key={section.department} className="min-w-0 overflow-hidden rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-subtle)] p-4">
      <div className="flex min-w-0 flex-wrap justify-between gap-2"><h3 className="font-semibold text-[var(--tf-pilot-navy)]">{DEPARTMENT_LABELS[section.department]}</h3><span className="break-words text-right text-xs text-[var(--tf-pilot-accent)]">{SECTION_STATUS_LABELS[section.status] ?? "Estado departamental pendiente"} · generación {section.iteration_count}/3</span></div>
      <p className="mt-1 text-xs text-[var(--tf-pilot-muted)]">Responsable: {section.responsible}</p>
      <Evaluation evaluation={section.evaluation} label="Resultado de evaluación departamental" />
      {section.pending_commercial_items.length > 0 && <div className="mt-3"><p className="text-xs font-semibold uppercase text-amber-900">Información comercial obligatoria pendiente</p><ul className="mt-2 space-y-2 text-sm text-amber-900">{section.pending_commercial_items.map((item) => <li className="break-words" key={`${section.department}-${item.code}`}>{item.description} <span className="text-amber-900">— {item.owner}</span></li>)}</ul></div>}
      <Preview preview={section.preview} />
    </article>)}</div>
    <article className="min-w-0 overflow-hidden rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-subtle)] p-4"><GlobalEvaluation terms={response.global_terms} />
      <GlobalPreview preview={response.global_terms.preview} /></article>
    {response.operational_failures.length > 0 && <div className="min-w-0 overflow-hidden rounded-xl border border-rose-200 bg-rose-50 p-4"><h3 className="font-semibold text-rose-800">Incidencias técnicas</h3><ul className="mt-2 space-y-1 text-sm text-rose-800">{response.operational_failures.map((failure, index) => <li className="break-words" key={`${failure.evaluator}-${failure.occurred_at}-${index}`}>El evaluador {failure.evaluator} no pudo completarse tras {failure.infrastructure_attempts} intento(s) de infraestructura.</li>)}</ul></div>}
  </section>;
}

function TechnicalStatus({ detail }: { detail: RfpTicketDetail }) {
  if (!detail.job) return null;
  const failed = detail.job.status === "failed" || detail.job.status === "dead_letter";
  return (
    <section aria-live="polite" className={`rounded-xl border p-4 ${failed ? "border-rose-200 bg-rose-50 text-rose-800" : "border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-subtle)] text-[var(--tf-pilot-ink)]"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Estado técnico del job</h3>
        <span className="text-sm">{JOB_LABELS[detail.job.status]}</span>
      </div>
      <p className="mt-2 text-xs text-[var(--tf-pilot-muted)]">Intento {detail.job.attempt_count} de {detail.job.max_attempts}</p>
      {failed && (
        <p className="mt-3 text-sm">
          {detail.job.last_error_summary ?? "El procesamiento no pudo completarse. Un administrador debe revisar el job."}
        </p>
      )}
    </section>
  );
}

function TicketDetail({ detail }: { detail: RfpTicketDetail }) {
  return (
    <section className="space-y-5 rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs uppercase tracking-wider text-[var(--tf-pilot-muted)]">Ticket</p><h2 className="mt-1 break-all text-lg font-semibold text-[var(--tf-pilot-navy)]">{detail.ticket_id}</h2></div>
        <span className={statusClasses(detail.status)}>{TICKET_LABELS[detail.status]}</span>
      </div>
      <TechnicalStatus detail={detail} />

      {detail.status === "descartado" && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <h3 className="font-semibold">Documento descartado</h3>
          <p className="mt-2 text-sm">{detail.discard_summary ?? "El clasificador determinó que el documento no es una RFP de cliente."}</p>
          {detail.discard_reason_code && <p className="mt-2 text-xs text-amber-900">Motivo: {detail.discard_reason_code}</p>}
        </section>
      )}

      {detail.metadata && (
        <section>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--tf-pilot-accent)]">Datos de la RFP</h3>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-[var(--tf-pilot-muted)]">Cliente</dt><dd className="text-[var(--tf-pilot-navy)]">{detail.metadata.client_name ?? "No identificado"}</dd></div>
            <div><dt className="text-[var(--tf-pilot-muted)]">País / moneda</dt><dd className="text-[var(--tf-pilot-navy)]">{detail.metadata.client_country_code ?? "Pendiente"} / {detail.metadata.currency ?? "Pendiente"}</dd></div>
            <div><dt className="text-[var(--tf-pilot-muted)]">Volumen mensual</dt><dd className="text-[var(--tf-pilot-navy)]">{detail.metadata.monthly_volume_value ?? "No indicado"}{detail.metadata.monthly_volume_unit ? ` ${detail.metadata.monthly_volume_unit}` : ""}</dd></div>
            <div><dt className="text-[var(--tf-pilot-muted)]">Fecha límite</dt><dd className="text-[var(--tf-pilot-navy)]">{detail.metadata.deadline ?? "No indicada"}</dd></div>
            <div className="sm:col-span-2"><dt className="text-[var(--tf-pilot-muted)]">Objetivo de onboarding</dt><dd className="text-[var(--tf-pilot-navy)]">{detail.metadata.onboarding_target ?? "No indicado"}</dd></div>
          </dl>
        </section>
      )}

      {detail.handoff && (
        <section className="rounded-xl border border-cyan-200 bg-cyan-50 p-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--tf-pilot-accent)]">Resumen para Ventas</h3>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--tf-pilot-ink)]">{detail.handoff.summary_for_sales}</p>
        </section>
      )}

      {detail.department_sections.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--tf-pilot-accent)]">Workstreams departamentales</h3>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {detail.department_sections.map((section) => (
              <article key={section.department_id} className="rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-subtle)] p-4">
                <h4 className="font-semibold text-[var(--tf-pilot-navy)]">{DEPARTMENT_LABELS[section.department_id]}</h4>
                <p className="mt-1 text-sm text-[var(--tf-pilot-accent)]">Responsable: {section.responsible}</p>
                <h5 className="mt-4 text-xs font-semibold uppercase tracking-wider text-[var(--tf-pilot-muted)]">Aspectos clave</h5>
                <ul className="mt-2 space-y-3 text-sm text-[var(--tf-pilot-ink)]">
                  {section.key_aspects.map((aspect, index) => (
                    <li key={`${section.department_id}-aspect-${index}`} className="rounded-lg bg-[var(--tf-pilot-subtle)] p-3">
                      <p>{aspect.fact}</p><p className="mt-1 text-[var(--tf-pilot-accent)]">Acción: {aspect.requested_action}</p><p className="mt-1 text-xs text-[var(--tf-pilot-muted)]">Fuente: {displaySourceReference(aspect.source_ref)}</p>
                    </li>
                  ))}
                </ul>
                {section.open_questions.length > 0 && (
                  <><h5 className="mt-4 text-xs font-semibold uppercase tracking-wider text-amber-900">Preguntas abiertas</h5><ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-amber-900">
                    {section.open_questions.map((question, index) => <li key={`${section.department_id}-question-${index}`}>{question.question} <span className="text-amber-900">— {question.reason}</span>{question.source_ref && <span className="text-xs text-[var(--tf-pilot-muted)]"> ({displaySourceReference(question.source_ref)})</span>}</li>)}
                  </ul></>
                )}
                {section.detected_conflicts.length > 0 && (
                  <><h5 className="mt-4 text-xs font-semibold uppercase tracking-wider text-rose-800">Conflictos detectados</h5><ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-rose-800">
                    {section.detected_conflicts.map((conflict, index) => <li key={`${section.department_id}-conflict-${index}`}>{conflict.description}{conflict.source_refs.length > 0 && <span className="text-xs text-[var(--tf-pilot-muted)]"> ({conflict.source_refs.map(displaySourceReference).join(", ")})</span>}</li>)}
                  </ul></>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
      <p className="text-xs text-[var(--tf-pilot-muted)]">Actualizado: {displayDate(detail.updated_at)}</p>
    </section>
  );
}

function FinalDocumentAccess({ document }: { document: RfpFinalDocument }) {
  const markdownUrl = () => URL.createObjectURL(
    new Blob([document.markdown], { type: "text/markdown;charset=utf-8" }),
  );
  const openDocument = () => {
    const url = markdownUrl();
    window.open(url, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const downloadDocument = () => {
    const url = markdownUrl();
    const link = window.document.createElement("a");
    link.href = url;
    link.download = document.download_filename;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5" aria-label="Documento final del ticket">
    <h3 className="font-semibold text-emerald-800">Documento final</h3>
    <p className="mt-1 text-sm text-[var(--tf-pilot-muted)]">{document.title}</p>
    <div className="mt-3 flex flex-wrap gap-3">
      <button type="button" onClick={openDocument} className={controls.secondary}>Abrir Markdown</button>
      <button type="button" onClick={downloadDocument} className={controls.primary}>Descargar .md</button>
    </div>
    <p className="mt-2 break-all text-xs text-[var(--tf-pilot-muted)]">Documento {document.final_document_id} · hash {document.markdown_hash}</p>
  </section>;
}

function RfpManagerFinalDocuments() {
  const [items, setItems] = useState<RfpFinalDocumentSummary[]>([]);
  const [document, setDocument] = useState<RfpFinalDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;

    setItems([]);
    setDocument(null);
    setError(null);
    setBusy(null);
    setLoading(true);

    try {
      const result = await listRfpFinalDocuments();

      if (version === requestVersion.current) {
        setItems(result);
      }
    } catch (caught: unknown) {
      if (version === requestVersion.current) {
        setError(
          caught instanceof RfpApiError && caught.statusCode === 403
            ? "No tienes permiso para consultar documentos finales."
            : "No se pudo cargar el listado de documentos."
        );
      }
    } finally {
      if (version === requestVersion.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();

    return () => {
      requestVersion.current += 1;
    };
  }, [load]);

  const consult = async (item: RfpFinalDocumentSummary) => {
    const version = ++requestVersion.current;

    setDocument(null);
    setError(null);
    setBusy(item.ticket_id);

    try {
      const result = await getRfpFinalDocumentForTicket(item.ticket_id);

      if (result.final_document_id !== item.final_document_id) {
        throw new RfpApiError(
          "El documento cambió. Actualiza el listado."
        );
      }

      if (version === requestVersion.current) {
        setDocument(result);
      }
    } catch (caught: unknown) {
      if (version === requestVersion.current) {
        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudo consultar el documento."
        );

        if (
          caught instanceof RfpApiError &&
          caught.statusCode === 403
        ) {
          setItems([]);
        }
      }
    } finally {
      if (version === requestVersion.current) {
        setBusy(null);
      }
    }
  };

  return (
    <section className="space-y-4 rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          Documentos finales
        </h2>

        <button
          type="button"
          className={controls.secondary}
          disabled={loading || busy !== null}
          onClick={() => void load()}
        >
          Actualizar
        </button>
      </div>

      <p className="text-sm text-[var(--tf-pilot-muted)]">
        Consulta y descarga hasta los 100 documentos
        finalizados más recientes.
      </p>

      {loading && <p role="status">Cargando documentos...</p>}

      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}

      {!loading && !error && items.length === 0 && (
        <p className="rounded-lg bg-[var(--tf-pilot-subtle)] p-4 text-sm">
          Todavía no hay documentos finales disponibles.
        </p>
      )}

      {items.map((item) => (
        <article
          key={item.final_document_id}
          className="rounded-lg border border-[var(--tf-pilot-line)] p-4"
        >
          <p className="font-medium">
            {item.client_name ?? "Propuesta comercial"}
          </p>

          <p className="mt-1 text-xs text-[var(--tf-pilot-muted)]">
            Finalizado: {displayDate(item.generated_at)}
          </p>

          <p className="mt-1 break-all text-xs">
            {item.ticket_id}
          </p>

          <button
            type="button"
            className={`mt-3 ${controls.primary}`}
            disabled={busy !== null || loading}
            onClick={() => void consult(item)}
          >
            {busy === item.ticket_id
              ? "Consultando..."
              : "Consultar documento"}
          </button>
        </article>
      ))}

      {document && (
        <div className="space-y-4">
          <FinalDocumentAccess document={document} />

          <details open>
            <summary className="cursor-pointer font-medium">
              Contenido del documento
            </summary>

            <pre className="mt-3 max-h-[600px] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[var(--tf-pilot-subtle)] p-4 text-sm">
              {document.markdown}
            </pre>
          </details>
        </div>
      )}
    </section>
  );
}


function RfpAutomaticActivation() {
  const [items, setItems] = useState<RfpActivationCandidate[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);

    try {
      const candidates = await listRfpActivationCandidates(signal);
      if (!signal?.aborted) setItems(candidates);
    } catch (caught: unknown) {
      if (!signal?.aborted) {
        setItems([]);
        setError(
          caught instanceof RfpApiError && caught.statusCode === 403
            ? "No tienes permiso para gestionar aprobaciones."
            : "La autorización automática no está disponible."
        );
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const authorize = async (ticketId: string) => {
    setBusy(ticketId);
    setError(null);

    try {
      await authorizeAutomaticRfpActivation(ticketId);
      setItems((previous) =>
        previous.map((item) =>
          item.ticket_id === ticketId
            ? { ...item, authorized: true }
            : item
        )
      );
    } catch {
      setError("No se pudo registrar la autorización.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5">
      <h2 className="text-lg font-semibold">
        Autorización de flujo automático
      </h2>

      <p className="mt-2 text-sm">
        Autoriza la preparación automática de las revisiones
        departamentales cuando termine la generación de propuestas.
        Esta autorización no sustituye las decisiones humanas.
      </p>

      <button
        type="button"
        className={`mt-3 ${controls.ghost}`}
        disabled={loading || busy !== null}
        onClick={() => void load()}
      >
        {loading ? "Actualizando..." : "Actualizar"}
      </button>

      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      {!loading && !error && items.length === 0 && (
        <p className="mt-3 text-sm">
          No hay solicitudes recientes pendientes de autorización.
        </p>
      )}

      <div className="mt-4 space-y-3">
        {items.map((item) => (
          <article
            key={item.ticket_id}
            className="rounded-lg border border-[var(--tf-pilot-line)] p-4"
          >
            <p className="font-medium">
              {item.client_name ?? "Solicitud de propuesta"}
            </p>

            <p className="mt-1 break-all text-xs">
              {item.ticket_id}
            </p>

            <button
              type="button"
              className={`mt-3 ${controls.primary}`}
              disabled={item.authorized || busy !== null || loading}
              onClick={() => void authorize(item.ticket_id)}
            >
              {item.authorized
                ? "Autorización registrada"
                : busy === item.ticket_id
                  ? "Autorizando..."
                  : "Autorizar flujo automático"}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

function RfpPageContent({
  userId, isAdmin, isManager,
}: {
  userId: string;
  isAdmin: boolean;
  isManager: boolean;
}) {
  const feed = useRfpNotifications(userId);
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [tickets, setTickets] = useState<RfpTicketListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RfpTicketDetail | null>(null);
  const [response, setResponse] = useState<RfpResponseRun | null>(null);
  const [finalDocument, setFinalDocument] = useState<{ ticketId: string; document: RfpFinalDocument } | null>(null);
  const [finalDocumentError, setFinalDocumentError] = useState<string | null>(null);
  const [isLoadingFinalDocument, setIsLoadingFinalDocument] = useState(false);
  const [isStartingResponse, setIsStartingResponse] = useState(false);
  const [carrierModel, setCarrierModel] = useState<RfpCarrierModel | "">("");
  const [pollKey, setPollKey] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptance, setAcceptance] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const responseRequest = useRef(0);

  const selectTicket = useCallback((ticketId: string) => {
    selectedRef.current = ticketId;
    setSelectedId(ticketId);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const restore = setTimeout(() => {
      const restored = window.sessionStorage.getItem(SELECTED_TICKET_STORAGE_KEY);
      if (restored) selectTicket(restored);
    }, 0);
    return () => clearTimeout(restore);
  }, [isAdmin, selectTicket]);
  useEffect(() => {
    if (!isAdmin || !selectedId) return;
    window.sessionStorage.setItem(SELECTED_TICKET_STORAGE_KEY, selectedId);
  }, [isAdmin, selectedId]);

  const loadList = useCallback(async (signal?: AbortSignal) => {
    if (!isAdmin) return;
    const request = ++listRequest.current;
    const current = () => !signal?.aborted && request === listRequest.current;
    setIsLoadingList(true);
    try {
      const result = await listRfpTickets(signal);
      if (current()) setTickets(result.items);
    } catch (caught: unknown) {
      if (current()) setError(caught instanceof Error ? caught.message : "No se pudo cargar la lista de RFPs.");
    } finally {
      if (current()) setIsLoadingList(false);
    }
  }, [isAdmin]);

  const loadDetail = useCallback(async (ticketId: string, signal?: AbortSignal) => {
    const request = ++detailRequest.current;
    const current = () => !signal?.aborted && request === detailRequest.current && ticketId === selectedRef.current;
    try {
      const value = await getRfpTicket(ticketId, signal);
      if (current()) setDetail(value);
      return value;
    } catch (caught: unknown) {
      if (current()) setError(caught instanceof Error ? caught.message : "No se pudo cargar el ticket.");
      return null;
    }
  }, []);

  const loadResponse = useCallback(async (ticketId: string, signal?: AbortSignal) => {
    const request = ++responseRequest.current;
    const current = () => !signal?.aborted && request === responseRequest.current && ticketId === selectedRef.current;
    try {
      const value = await getRfpResponse(ticketId, undefined, signal);
      if (current()) setResponse(value);
      return value;
    }
    catch (caught: unknown) {
      if (caught instanceof RfpApiError && caught.statusCode === 404) {
        if (current()) setResponse(null);
        return null;
      }
      if (current()) setError(caught instanceof Error ? caught.message : "No se pudo cargar la respuesta.");
      return null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void loadList(controller.signal), 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [loadList]);
  useEffect(() => {
    if (!selectedId || !isAdmin) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      const [value, responseValue] = await Promise.all([loadDetail(selectedId, signal), loadResponse(selectedId, signal)]);
      if (signal.aborted || (value && isPollingTerminal(value) && (!responseValue || responseIsTerminal(responseValue)))) return;
      timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    };
    void poll();
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [isAdmin, loadDetail, loadResponse, pollKey, selectedId]);
  useEffect(() => {
    if (!isAdmin || !detail || detail.status !== "terminado" ||
        selectedId !== detail.ticket_id) return;
    let cancelled = false;
    const fetchDocument = setTimeout(() => {
      setFinalDocument(null);
      setFinalDocumentError(null);
      setIsLoadingFinalDocument(true);
      void getRfpFinalDocumentForTicket(detail.ticket_id)
        .then((document) => {
          if (!cancelled) setFinalDocument({ ticketId: detail.ticket_id, document });
        })
        .catch((caught: unknown) => {
          if (!cancelled) setFinalDocumentError(
            caught instanceof Error ? caught.message : "No se pudo cargar el documento final.",
          );
        })
        .finally(() => { if (!cancelled) setIsLoadingFinalDocument(false); });
    }, 0);
    return () => { cancelled = true; clearTimeout(fetchDocument); };
  }, [detail, isAdmin, selectedId]);

  const beginResponse = async () => {
    if (!selectedId || !carrierModel) return;
    setIsStartingResponse(true); setError(null); setAcceptance(null);
    try {
      const accepted = await startRfpResponse(selectedId, carrierModel);
      setAcceptance(`Generación de respuesta iniciada (run ${accepted.run_id}).`);
      await Promise.all([loadDetail(selectedId), loadResponse(selectedId)]);
      setPollKey((value) => value + 1);
      await loadList();
    } catch (caught: unknown) { setError(caught instanceof Error ? caught.message : "No se pudo iniciar la respuesta."); }
    finally { setIsStartingResponse(false); }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) { setError("Selecciona un archivo PDF."); return; }
    if (isUploading || !feed.beginOwnUpload()) return;
    setIsUploading(true); setError(null); setAcceptance(null);
    try {
      const accepted = await uploadRfp(file);
      feed.finishOwnUpload(accepted.ticket_id);
      setAcceptance(`Ticket ${accepted.ticket_id} aceptado para análisis.`);
      selectTicket(accepted.ticket_id); setFile(null); setInputKey((value) => value + 1);
      await loadList();
    } catch (caught: unknown) {
      setError(caught instanceof RfpApiError ? caught.message : "No se pudo cargar la RFP.");
    } finally { feed.finishOwnUpload(); setIsUploading(false); }
  };

  if (!isAdmin) return (
    <div className="space-y-8">
      {feed.authorized && <CommercialRfpIntake feed={feed} />}
      {isManager && <RfpAutomaticActivation />}
      {isManager && <RfpManagerFinalDocuments />}
      <RfpApprovalInbox />
    </div>
  );
  const displayedTickets = mergeRfpAdminList(tickets, feed.tickets);

  return (
    <div className="space-y-8">
      <RfpApprovalInbox />
      <div className="grid min-w-0 max-w-full gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <div className="min-w-0 space-y-5">
        <form onSubmit={submit} className="rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
          <h2 className="text-lg font-semibold text-[var(--tf-pilot-navy)]">Nueva recepción</h2><p className="mt-2 text-sm text-[var(--tf-pilot-muted)]">Cada carga crea un ticket independiente y continúa en segundo plano.</p>
          <label htmlFor="rfp-file" className="mt-5 block text-sm font-medium text-[var(--tf-pilot-ink)]">RFP en PDF</label>
          <input key={inputKey} id="rfp-file" type="file" accept="application/pdf,.pdf" disabled={isUploading} onChange={(event) => setFile(event.target.files?.[0] ?? null)} className={`mt-2 block ${controls.field} file:mr-3 file:rounded-md file:border-0 file:bg-[var(--tf-pilot-subtle)] file:px-3 file:py-1 file:font-semibold file:text-[var(--tf-pilot-navy)]`} />
          <button type="submit" disabled={isUploading || !file} className={`mt-4 ${controls.primary}`}>{isUploading ? "Aceptando…" : "Crear ticket"}</button>
        </form>
        {acceptance && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{acceptance}</p>}
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
        <section className="rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-5">
          <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-[var(--tf-pilot-navy)]">Tickets</h2><button type="button" onClick={() => void loadList()} disabled={isLoadingList} className={controls.ghost}>{isLoadingList ? "Actualizando…" : "Actualizar"}</button></div>
          <div className="mt-3"><RfpNotificationStatus feed={feed} /></div>
          {displayedTickets.length === 0 && !isLoadingList ? <p className="mt-4 text-sm text-[var(--tf-pilot-muted)]">Todavía no hay tickets disponibles.</p> : (
            <ul className="mt-4 space-y-2">{displayedTickets.map((ticket) => <li key={ticket.ticket_id}><button type="button" onClick={() => { setError(null); setResponse(null); setCarrierModel(""); selectTicket(ticket.ticket_id); }} className={`w-full rounded-xl border p-3 text-left transition ${selectedId === ticket.ticket_id ? "border-[var(--tf-pilot-accent)] bg-cyan-50" : "border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] hover:border-[var(--tf-pilot-accent)]"}`}>
              <span className="flex flex-wrap items-center gap-2 break-all text-sm font-medium text-[var(--tf-pilot-navy)]">{ticket.client_name ?? ticket.rfp_id ?? ticket.ticket_id}{feed.newTickets.has(ticket.ticket_id) && <NewTicketBadge />}</span><span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--tf-pilot-muted)]"><span className={statusClasses(ticket.status)}>{TICKET_LABELS[ticket.status]}</span>{ticket.job_status && <span>{JOB_LABELS[ticket.job_status]}</span>}<span>{displayDate(ticket.created_at)}</span></span>
            </button></li>)}</ul>
          )}
        </section>
      </div>
      <div className="min-w-0 space-y-5">{detail && selectedId === detail.ticket_id ? <><TicketDetail detail={detail} />
        {detail.status === "terminado" && isLoadingFinalDocument && <p className="rounded-xl border border-[var(--tf-pilot-line)] p-4 text-sm text-[var(--tf-pilot-muted)]">Comprobando documento final…</p>}
        {detail.status === "terminado" && finalDocumentError && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{finalDocumentError}</p>}
        {finalDocument?.ticketId === detail.ticket_id && <FinalDocumentAccess document={finalDocument.document} />}
        {detail.status === "analisis_completo" && !response && <section className="rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-5"><label htmlFor="carrier-model" className="block text-sm font-semibold text-[var(--tf-pilot-navy)]">Modelo de transportista confirmado</label><p className="mt-1 text-xs text-[var(--tf-pilot-muted)]">Selecciona explícitamente el modelo operativo. Esta confirmación administrativa no procede del documento RFP.</p><select id="carrier-model" value={carrierModel} onChange={(event) => setCarrierModel(event.target.value as RfpCarrierModel | "")} disabled={isStartingResponse} className={`mt-4 ${controls.field}`}><option value="">Selecciona una opción…</option><option value="unknown">Sin confirmar</option><option value="trackflow_managed">Gestionado por TrackFlow</option><option value="customer_managed">Gestionado por el cliente</option></select><button type="button" onClick={() => void beginResponse()} disabled={isStartingResponse || !carrierModel} className={`mt-4 w-full ${controls.primary}`}>{isStartingResponse ? "Iniciando…" : "Iniciar generación de respuesta"}</button></section>}
        {response && response.ticket_id === detail.ticket_id && <ResponseProgress response={response} ticketFinished={detail.status === "terminado"} />}</> : <section className="rounded-2xl border border-dashed border-[var(--tf-pilot-control-line)] bg-[var(--tf-pilot-subtle)] p-8 text-center text-sm text-[var(--tf-pilot-muted)]">Selecciona un ticket para consultar su estado y resultado.</section>}</div>
      </div>
    </div>
  );
}

export default function RfpPage() {
  const { user } = useAuth();
  return <AuthGuard><PilotShell><header className="mb-6"><p className="text-xs font-semibold uppercase tracking-wider text-[var(--tf-pilot-accent)]">Commercial intake</p><h1 className="mt-2 text-3xl font-bold text-[var(--tf-pilot-navy)]">Recepción de RFPs</h1><p className="mt-3 max-w-3xl text-sm text-[var(--tf-pilot-muted)]">Consulta las solicitudes de propuesta y su estado de procesamiento.</p></header>{user && <RfpPageContent key={`${user.id}:${user.role}`} userId={user.id} isAdmin={user.role === "admin"} isManager={user.role === "manager"} />}</PilotShell></AuthGuard>;
}
