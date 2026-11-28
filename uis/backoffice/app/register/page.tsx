"use client";

import { useState, useEffect, type FormEvent } from "react";
import Link from "next/link";
import { AuthScreen } from "@/components/layout/AuthScreen";
import styles from "@/components/layout/AuthScreen.module.css";
import controls from "@/components/layout/PilotControls.module.css";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { ApiError, login, register } from "@/lib/authApi";
import type { RegisterPayload } from "@/types/auth";

export default function RegisterPage() {
  const router = useRouter();
  const { isLoading, isAuthenticated, setSession } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) {
    return null;
  }

  if (isAuthenticated) {
    return null;
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (submitting) {
      return;
    }

    setError(null);
    setSubmitting(true);

    const normalizedEmail = email.trim();
    const payload: RegisterPayload = {
      email: normalizedEmail,
      password,
    };

    const normalizedName = name.trim();
    if (normalizedName.length > 0) {
      payload.name = normalizedName;
    }

    const normalizedPhone = phone.trim();
    if (normalizedPhone.length > 0) {
      payload.phone = normalizedPhone;
    }

    const normalizedAddress = address.trim();
    if (normalizedAddress.length > 0) {
      payload.address = normalizedAddress;
    }

    try {
      await register(payload);
      const loginResponse = await login({
        email: normalizedEmail,
        password,
      });
      await setSession(loginResponse.access_token);
      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode === 409) {
          setError(err.message);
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

  return (
    <AuthScreen title="Create Backoffice Account">
      {error && (
        <div role="alert" className="mb-4 break-words rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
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
            minLength={8}
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            className={controls.field}
          />
        </div>

        <div>
          <label
            htmlFor="name"
            className="mb-1.5 block text-sm font-medium text-[var(--tf-pilot-ink)]"
          >
            Name (optional)
          </label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={submitting}
            className={controls.field}
          />
        </div>

        <div>
          <label
            htmlFor="phone"
            className="mb-1.5 block text-sm font-medium text-[var(--tf-pilot-ink)]"
          >
            Phone (optional)
          </label>
          <input
            id="phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={submitting}
            className={controls.field}
          />
        </div>

        <div>
          <label
            htmlFor="address"
            className="mb-1.5 block text-sm font-medium text-[var(--tf-pilot-ink)]"
          >
            Address (optional)
          </label>
          <input
            id="address"
            type="text"
            autoComplete="street-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            disabled={submitting}
            className={controls.field}
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className={`w-full ${controls.primary}`}
        >
          {submitting ? "Creating account..." : "Create account"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-[var(--tf-pilot-muted)]">
        Already have an account?{" "}
        <Link
          href="/login"
          className={styles.link}
        >
          Sign in
        </Link>
      </p>
    </AuthScreen>
  );
}
