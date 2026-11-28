"use client";

import { useState, useEffect, type FormEvent } from "react";
import Link from "next/link";
import { AuthScreen } from "@/components/layout/AuthScreen";
import styles from "@/components/layout/AuthScreen.module.css";
import controls from "@/components/layout/PilotControls.module.css";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { login, ApiError } from "@/lib/authApi";

export default function LoginPage() {
  const router = useRouter();
  const { isLoading, isAuthenticated, setSession } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Redirect already-authenticated users away from login ──────────
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, router]);

  // ── Don't render the form while checking existing session ─────────
  if (isLoading) {
    return null;
  }

  // ── Don't show the form at all if already authenticated ― the
  //    useEffect above will redirect immediately.
  if (isAuthenticated) {
    return null;
  }

  // ── Submit handler ────────────────────────────────────────────────
  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await login({ email, password });
      await setSession(response.access_token);
      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("An unexpected error occurred. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  // ── Render ────────────────────────────────────────────────────────
  return (
    <AuthScreen title="Backoffice Access">
      {/* Error banner */}
      {error && (
        <div role="alert" className="mb-4 break-words rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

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
            disabled={submitting}
            className={controls.field}
          />
        </div>

        {/* Password */}
        <div>
          <label
            htmlFor="password"
            className="mb-1.5 block text-sm font-medium text-[var(--tf-pilot-ink)]"
          >
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            className={controls.field}
          />
        </div>

        {/* Forgot password link */}
        <div className="text-right text-sm">
          <Link
            href="/forgot-password"
            className={styles.link}
          >
            Forgot your password?
          </Link>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={submitting}
          className={`w-full ${controls.primary}`}
        >
          {submitting ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-[var(--tf-pilot-muted)]">
        Don&apos;t have an account?{" "}
        <Link
          href="/register"
          className={styles.link}
        >
          Register
        </Link>
      </p>
    </AuthScreen>
  );
}
