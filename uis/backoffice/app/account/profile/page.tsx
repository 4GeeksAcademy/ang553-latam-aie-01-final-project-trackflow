"use client";

import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useState,
} from "react";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { PilotShell } from "@/components/layout/PilotShell";
import controls from "@/components/layout/PilotControls.module.css";
import { useAuth } from "@/lib/AuthContext";
import { ApiError, getMyProfile, updateMyProfile } from "@/lib/authApi";
import type { UpdateProfilePayload, UserProfile } from "@/types/auth";

/** Friendly label for potentially null profile values. */
const NOT_PROVIDED = (
  <span className="italic text-[var(--tf-pilot-muted)]">Not provided</span>
);

/** Render a single profile field row in read-only mode. */
function ProfileField({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}): React.ReactElement {
  return (
    <div className="border-b border-[var(--tf-pilot-line)] pb-3 last:border-0 last:pb-0">
      <dt className="text-sm font-medium text-[var(--tf-pilot-muted)]">
        {label}
      </dt>
      <dd className="mt-1 break-words text-sm text-[var(--tf-pilot-ink)]">
        {value != null && value.trim().length > 0 ? value : NOT_PROVIDED}
      </dd>
    </div>
  );
}

/** Render a single editable input row. */
function EditableField({
  label,
  name,
  value,
  onChange,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
}): React.ReactElement {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={`profile-${name}`}
        className="block text-sm font-medium text-[var(--tf-pilot-ink)]"
      >
        {label}
      </label>
      <input
        id={`profile-${name}`}
        name={name}
        type="text"
        value={value}
        onChange={onChange}
        className={controls.field}
      />
    </div>
  );
}

export default function ProfilePage(): React.ReactElement {
  const { user } = useAuth();

  // ── Data state ────────────────────────────────────────────────────
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // ── Edit mode state ───────────────────────────────────────────────
  const [isEditing, setIsEditing] = useState(false);
  const [formValues, setFormValues] = useState({
    name: "",
    phone: "",
    address: "",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // ── Fetch profile on mount ────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    setIsProfileLoading(true);
    setLoadError(null);

    getMyProfile()
      .then((data) => {
        if (!cancelled) {
          setProfile(data);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;

        // 404 means the user has no profile yet — that's not a fatal error.
        if (err instanceof ApiError && err.statusCode === 404) {
          setProfile(null);
          return;
        }

        if (err instanceof ApiError) {
          setLoadError(err.message);
        } else if (err instanceof Error) {
          setLoadError(err.message);
        } else {
          setLoadError("Failed to load profile.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsProfileLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  /** Initialise form values from the current profile (or empty strings). */
  const initForm = useCallback((p: UserProfile | null) => {
    setFormValues({
      name: p?.name ?? "",
      phone: p?.phone ?? "",
      address: p?.address ?? "",
    });
  }, []);

  // ── Enter edit mode ───────────────────────────────────────────────
  const handleStartEditing = useCallback(() => {
    initForm(profile);
    setSaveError(null);
    setSuccessMessage(null);
    setIsEditing(true);
  }, [profile, initForm]);

  // ── Cancel editing ────────────────────────────────────────────────
  const handleCancel = useCallback(() => {
    setIsEditing(false);
    setSaveError(null);
    initForm(profile); // Discard local changes
  }, [profile, initForm]);

  // ── Handle input changes ──────────────────────────────────────────
  const handleInputChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const { name, value } = e.target;
      setFormValues((prev) => ({ ...prev, [name]: value }));
    },
    [],
  );

  // ── Save (PUT /profiles/me) ───────────────────────────────────────
  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setIsSaving(true);
      setSaveError(null);
      setSuccessMessage(null);

      // Build payload — send all three editable fields.
      // The backend checks ``if payload.name is not None: update``,
      // sending an empty string ``""`` updates the field to empty.
      // We always send all fields since the form is fully controlled.
      const payload: UpdateProfilePayload = {
        name: formValues.name,
        phone: formValues.phone,
        address: formValues.address,
      };

      try {
        const updatedProfile = await updateMyProfile(payload);
        setProfile(updatedProfile);
        setIsEditing(false);
        setSuccessMessage("Profile saved successfully.");
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          setSaveError(err.message);
        } else if (err instanceof Error) {
          setSaveError(err.message);
        } else {
          setSaveError("Failed to save profile.");
        }
        // Stay in edit mode — preserve user's typed values.
      } finally {
        setIsSaving(false);
      }
    },
    [formValues],
  );

  // ── Render ────────────────────────────────────────────────────────
  const showContent = !isProfileLoading && loadError == null;

  return (
    <AuthGuard>
      <PilotShell>
        <div className="mx-auto max-w-5xl">
          {/* ── Page header ── */}
          <header>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--tf-pilot-accent)]">
              Account
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[var(--tf-pilot-navy)]">Profile</h1>
            <p className="mt-2 max-w-3xl text-sm text-[var(--tf-pilot-muted)]">
              Your account details and profile information.
            </p>
          </header>

          {/* ── Load error (fatal) ── */}
          {loadError != null && (
            <div role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3">
              <p className="break-words text-sm text-rose-800">{loadError}</p>
            </div>
          )}

          {/* ── Loading state ── */}
          {isProfileLoading && (
            <p role="status" className="mt-5 rounded-lg border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] px-4 py-3 text-sm text-[var(--tf-pilot-muted)]">Loading profile...</p>
          )}

          {/* ── Success message ── */}
          {successMessage != null && (
            <div role="status" className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
              <p className="text-sm text-emerald-800">
                {successMessage}
              </p>
            </div>
          )}

          {/* ── Save error ── */}
          {saveError != null && isEditing && (
            <div role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3">
              <p className="break-words text-sm text-rose-800">{saveError}</p>
            </div>
          )}

          {/* ── Main card area ── */}
          {showContent && (
            <div className="mt-6 grid items-start gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              {/* ── Email (always read-only, from AuthContext) ── */}
              <div className="min-w-0 rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5 shadow-[var(--tf-pilot-shadow)]">
                <h2 className="mb-4 text-lg font-semibold text-[var(--tf-pilot-navy)]">
                  Account
                </h2>
                <dl className="space-y-4">
                  <ProfileField label="Email" value={user?.email ?? null} />
                </dl>
              </div>

              {/* ── Profile Details (read or edit) ── */}
              <div className="min-w-0 rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5 shadow-[var(--tf-pilot-shadow)]">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-[var(--tf-pilot-navy)]">
                    Profile Details
                  </h2>

                  {!isEditing && (
                    <button
                      type="button"
                      onClick={handleStartEditing}
                      className={controls.secondary}
                    >
                      Edit profile
                    </button>
                  )}
                </div>

                {isEditing ? (
                  <form onSubmit={handleSubmit}>
                    <div className="space-y-4">
                      <EditableField
                        label="Name"
                        name="name"
                        value={formValues.name}
                        onChange={handleInputChange}
                      />
                      <EditableField
                        label="Phone"
                        name="phone"
                        value={formValues.phone}
                        onChange={handleInputChange}
                      />
                      <EditableField
                        label="Address"
                        name="address"
                        value={formValues.address}
                        onChange={handleInputChange}
                      />
                    </div>

                    <div className="mt-5 flex flex-wrap gap-3">
                      <button
                        type="submit"
                        disabled={isSaving}
                        className={controls.primary}
                      >
                        {isSaving ? "Saving..." : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={handleCancel}
                        disabled={isSaving}
                        className={controls.secondary}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <dl className="space-y-4">
                    <ProfileField label="Name" value={profile?.name ?? null} />
                    <ProfileField
                      label="Phone"
                      value={profile?.phone ?? null}
                    />
                    <ProfileField
                      label="Address"
                      value={profile?.address ?? null}
                    />
                  </dl>
                )}
              </div>
            </div>
          )}
        </div>
      </PilotShell>
    </AuthGuard>
  );
}
