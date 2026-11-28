"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthScreen } from "@/components/layout/AuthScreen";
import styles from "@/components/layout/AuthScreen.module.css";
import controls from "@/components/layout/PilotControls.module.css";
import { forgotPassword, ApiError } from "@/lib/authApi";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (submitting) {
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const response = await forgotPassword({ email: email.trim() });
      setSuccessMessage(response.message);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode != null && err.statusCode >= 500) {
          setError(
            "The password reset service is temporarily unavailable. " +
              "Please try again later.",
          );
        } else {
          setError(err.message);
        }
      } else {
        setError("An unexpected error occurred. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isDone = successMessage !== null;

  return (
    <AuthScreen title="Reset your password">
      {/* Success banner */}
      {successMessage && (
        <div role="status" className="mb-4 break-words rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {successMessage}
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div role="alert" className="mb-4 break-words rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <p className="mb-6 text-sm text-[var(--tf-pilot-muted)]">
        Enter the email address linked to your account and we&apos;ll send
        you a link to reset your password.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Email */}
        <div>
          <label
            htmlFor="email"
            className="mb-1.5 block text-sm font-medium text-[var(--tf-pilot-ink)]"
          >
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting || isDone}
            className={controls.field}
          />
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={submitting || isDone}
          className={`w-full ${controls.primary}`}
        >
          {submitting
            ? "Sending..."
            : isDone
              ? "Link sent"
              : "Send reset link"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-[var(--tf-pilot-muted)]">
        <Link
          href="/login"
          className={styles.link}
        >
          Back to sign in
        </Link>
      </p>
    </AuthScreen>
  );
}
