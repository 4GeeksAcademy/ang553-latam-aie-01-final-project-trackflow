import type { ReactNode } from "react";
import styles from "./PilotShell.module.css";

export function AuthScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className={`${styles.frame} grid place-items-center`}>
      <div className={`${styles.content} w-full`}>
        <section className="mx-auto w-full max-w-md rounded-xl border border-[var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-6 shadow-[var(--tf-pilot-shadow)] sm:p-8">
          <header className="mb-6 border-b border-[var(--tf-pilot-line)] pb-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--tf-pilot-accent)]">
              TrackFlow Internal
            </p>
            <h1 className="mt-2 text-2xl font-bold leading-tight text-[var(--tf-pilot-navy)]">
              {title}
            </h1>
          </header>
          {children}
        </section>
      </div>
    </main>
  );
}
