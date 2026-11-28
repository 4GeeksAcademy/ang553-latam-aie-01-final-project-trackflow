"use client";

import controls from "@/components/layout/PilotControls.module.css";
import { useRef, useState } from "react";

interface Props {
  /** Called when the user clicks “Analyse” with a valid CSV file. */
  onAnalyze: (file: File) => void;
  /** While ``true`` the “Analyse” button shows a spinner. */
  isLoading: boolean;
  /** An optional error message to display after a failed attempt. */
  errorMessage: string | null;
}

export function IncidentUploadCard({ onAnalyze, isLoading, errorMessage }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    setLocalError(null);

    if (!selected) {
      setFile(null);
      return;
    }

    if (!selected.name.toLowerCase().endsWith(".csv")) {
      setLocalError("Only .csv files are accepted.");
      setFile(null);
      // Reset the input so the same invalid file can't be re-submitted
      // without re-selecting.
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setFile(selected);
  };

  const handleClick = () => {
    if (isLoading) return;
    if (!file) return;
    onAnalyze(file);
  };

  const displayError = localError ?? errorMessage;

  return (
    <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-6 shadow-[var(--tf-pilot-shadow)]">
      <h3 className="text-xl font-semibold text-[color:var(--tf-pilot-navy)]">Upload CSV</h3>
      <p className="mt-1 text-sm text-[color:var(--tf-pilot-muted)]">
        Select a TrackFlow incident CSV file to analyse its metrics.
      </p>

      {/* ── Drop / click zone ── */}
      <div className={`${controls.dropZone} mt-4 flex flex-col items-center gap-3 rounded-xl border border-dashed bg-[var(--tf-pilot-subtle)] px-4 py-5 text-center transition-colors sm:px-6`}>
        <svg
          className="size-10 rounded-lg bg-cyan-50 p-2 text-[color:var(--tf-pilot-accent)]"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"
          />
        </svg>

        {/* Selected file name */}
        {file ? (
          <p className="max-w-full truncate text-sm font-semibold text-[color:var(--tf-pilot-navy)]" title={file.name}>
            {file.name}
          </p>
        ) : (
          <>
            <p className="text-sm text-[color:var(--tf-pilot-muted)]">
              <span
                className={controls.ghost}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    inputRef.current?.click();
                  }
                }}
                role="button"
                tabIndex={0}
              >
                Select CSV file
              </span>
            </p>
            <p className="text-xs text-[color:var(--tf-pilot-muted)]">.csv files only</p>
          </>
        )}

        {/* Hidden file input */}
        <input
          ref={inputRef}
          type="file"
          accept=".csv"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Action button */}
        {file && (
          <button
            onClick={handleClick}
            disabled={isLoading}
            className={controls.primary}
          >
            {isLoading ? (
              <span className="flex items-center gap-2">
                <svg
                  className="h-4 w-4 animate-spin"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                  />
                </svg>
                Analysing…
              </span>
            ) : (
              "Analyse CSV"
            )}
          </button>
        )}

        {/* Error message */}
        {displayError && (
          <p className="max-w-full text-center text-sm text-rose-800">
            {displayError}
          </p>
        )}
      </div>
    </section>
  );
}
