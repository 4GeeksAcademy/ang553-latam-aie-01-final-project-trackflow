"use client";

import controls from "@/components/layout/PilotControls.module.css";
import { FormEvent, useState } from "react";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { PilotShell } from "@/components/layout/PilotShell";
import { useAuth } from "@/lib/AuthContext";
import { askKnowledgeBase, KnowledgeApiError } from "@/lib/ragApi";
import type { KnowledgeQueryResponse } from "@/types/rag";

export default function KnowledgeBasePage() {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<KnowledgeQueryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { user } = useAuth();
  const isAuthorized = user?.role === "admin" || user?.role === "manager";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = question.trim();
    if (!normalized) {
      setError("Escribe una pregunta sobre las políticas de TrackFlow.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setResult(null);
    try {
      setResult(await askKnowledgeBase(normalized));
    } catch (caught: unknown) {
      if (caught instanceof KnowledgeApiError && caught.statusCode === 403) {
        setError("Tu rol no tiene acceso a la base de conocimiento.");
      } else {
        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudo consultar la base de conocimiento.",
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthGuard>
      <PilotShell>
        <div className="mx-auto min-w-0 max-w-4xl">
          <header className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--tf-pilot-accent)]">
              TrackFlow Internal
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[var(--tf-pilot-navy)]">
              Base de conocimiento
            </h1>
            <p className="mt-3 text-sm text-[var(--tf-pilot-muted)]">
              Consulta políticas de entregas, devoluciones, transportistas y
              almacenamiento. Las respuestas se limitan al corpus aprobado.
            </p>
          </header>

          {!isAuthorized ? (
            <section
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800"
            >
              Tu rol no tiene acceso a la base de conocimiento.
            </section>
          ) : (
            <>
              <form
                onSubmit={submit}
                className="rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6"
              >
                <label
                  htmlFor="knowledge-question"
                  className="block text-sm font-medium text-[var(--tf-pilot-ink)]"
                >
                  Pregunta
                </label>
                <textarea
                  id="knowledge-question"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  rows={4}
                  maxLength={2000}
                  disabled={isSubmitting}
                  className={`mt-2 ${controls.field} resize-y`}
                  placeholder="Ej.: ¿Se garantiza el SLA durante Black Friday en España?"
                />
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-medium tabular-nums text-[var(--tf-pilot-muted)]">
                    {question.length} / 2000 caracteres
                  </span>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={controls.primary}
                  >
                    {isSubmitting ? "Consultando…" : "Consultar"}
                  </button>
                </div>
              </form>

              {error && (
                <section
                  role="alert"
                  className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800"
                >
                  {error}
                </section>
              )}

              {result && (
                <section
                  aria-live="polite"
                  className="mt-6 rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6"
                >
                  <h2 className="text-lg font-semibold text-[var(--tf-pilot-navy)]">Respuesta</h2>
                  <p className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-7 text-[var(--tf-pilot-ink)]">
                    {result.answer}
                  </p>
                  {result.sources.length > 0 && (
                    <div className="mt-5 border-t border-[var(--tf-pilot-line)] pt-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--tf-pilot-muted)]">
                        Fuentes
                      </h3>
                      <ul className="mt-2 divide-y divide-[var(--tf-pilot-line)] rounded-lg bg-[var(--tf-pilot-subtle)] px-3 text-sm text-[var(--tf-pilot-ink)]">
                        {result.sources.map((source) => (
                          <li className="break-words py-2" key={`${source.source_document}:${source.section}`}>
                            {source.source_document} · {source.section}
                            {source.retrieval_kind === "complementary"
                              ? " · contexto complementario"
                              : " · recuperación primaria"}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </PilotShell>
    </AuthGuard>
  );
}
