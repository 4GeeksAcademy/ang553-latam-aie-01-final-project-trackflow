"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AuthScreen } from "@/components/layout/AuthScreen";
import styles from "@/components/layout/AuthScreen.module.css";
import controls from "@/components/layout/PilotControls.module.css";
import { resetPassword, ApiError } from "@/lib/authApi";

/**
 * Inner form component that reads the reset token from query parameters.
 *
 * Extracted into its own component so it can use
 * ``useSearchParams()`` and be wrapped in a ``<Suspense>`` boundary
 * as required by Next.js.
 */
function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Token missing → show error + link to request new one ─────────
  if (!token || token.trim().length === 0) {
    return (
      <AuthScreen title="Reset your password">
        <div role="alert" className="mb-4 break-words rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          Missing password reset link.
        </div>

        <p className="text-center text-sm text-[var(--tf-pilot-muted)]">
          <Link
            href="/forgot-password"
            className={styles.link}
          >
            Request a new reset link
          </Link>
        </p>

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

  // Token is guaranteed to be a non-empty string below this point.
  const resetToken: string = token;

  // ── Submit handler ────────────────────────────────────────────────
  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (submitting) {
      return;
    }

    setError(null);

    // Local validation: passwords must match
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);

    try {
      await resetPassword({ token: resetToken, new_password: newPassword });
      // Success — redirect to login
      router.replace("/login");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode === 400) {
          setError("Invalid or expired password reset link.");
        } else if (err.statusCode != null && err.statusCode >= 500) {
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

  // ── Render ────────────────────────────────────────────────────────
  return (
    <AuthScreen title="Reset your password">
      {/* Error banner */}
      {error && (
        <div role="alert" className="mb-4 break-words rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
          {error === "Invalid or expired password reset link." && (
            <span className="mt-2 block">
              <Link
                href="/forgot-password"
                className={styles.link}
              >
                Request a new reset link
              </Link>
            </span>
          )}
        </div>
      )}

      <p className="mb-6 text-sm text-[var(--tf-pilot-muted)]">
        Enter your new password below.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* New password */}
        <div>
          <label
            htmlFor="new-password"
            className="mb-1.5 block text-sm font-medium text-[var(--tf-pilot-ink)]"
          >
            New password
          </label>
          <input
            id="new-password"
            type="password"
            required
            autoComplete="new-password"
            placeholder="Min. 8 characters"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={submitting}
            className={controls.field}
          />
        </div>

        {/* Confirm new password */}
        <div>
          <label
            htmlFor="confirm-password"
            className="mb-1.5 block text-sm font-medium text-[var(--tf-pilot-ink)]"
          >
            Confirm new password
          </label>
          <input
            id="confirm-password"
            type="password"
            required
            autoComplete="new-password"
            placeholder="Re-enter new password"
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={submitting}
            className={controls.field}
          />
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={submitting}
          className={`w-full ${controls.primary}`}
        >
          {submitting ? "Resetting..." : "Reset password"}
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

/**
 * Reset password page.
 *
 * Reads the ``token`` query parameter from the URL and allows the
 * user to set a new password.
 *
 * The ``<Suspense>`` boundary is required by Next.js when using
 * ``useSearchParams()`` — it prevents the build from failing with
 * a missing suspense boundary error.
 */
export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthScreen title="Reset your password">
          <p role="status" className="text-sm text-[var(--tf-pilot-muted)]">Loading...</p>
        </AuthScreen>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
