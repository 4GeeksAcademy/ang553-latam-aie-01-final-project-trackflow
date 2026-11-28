import controls from "@/components/layout/PilotControls.module.css";

const CATEGORY_LABELS = [
  "Damage",
  "Delayed delivery",
  "Lost parcel",
  "Return request",
  "Wrong address",
];

const STATUS_LABELS = ["Closed", "Discarded", "Open"];
const COUNTRY_LABELS = ["US", "ES"];
const SCORE_LABELS = [
  "Score 1 — Very dissatisfied",
  "Score 2 — Dissatisfied",
  "Score 3 — Neutral",
  "Score 4 — Satisfied",
  "Score 5 — Very satisfied",
];

function EmptyRow({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-between border-b border-[color:var(--tf-pilot-line)] py-2.5 last:border-none">
      <span className="text-sm text-[color:var(--tf-pilot-muted)]">{label}</span>
      <span className="text-sm text-[color:var(--tf-pilot-muted)]">&mdash;</span>
    </div>
  );
}

function EmptySection({ title, rows }: { title: string; rows: string[] }) {
  return (
    <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-6 shadow-[var(--tf-pilot-shadow)]">
      <h3 className="text-xl font-semibold text-[color:var(--tf-pilot-navy)]">{title}</h3>
      <p className="mt-1 text-sm text-[color:var(--tf-pilot-muted)]">
        Available once a CSV file has been analysed.
      </p>
      <div className="mt-3">
        {rows.map((label) => (
          <EmptyRow key={label} label={label} />
        ))}
      </div>
    </section>
  );
}

export function IncidentSummaryPlaceholder() {
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {["Total records", "Valid records", "Invalid records", "Average satisfaction"].map(
          (title) => (
            <article
              key={title}
              className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5 shadow-[var(--tf-pilot-shadow)]"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-[color:var(--tf-pilot-muted)]">{title}</p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-[color:var(--tf-pilot-navy)]">&mdash;</p>
            </article>
          ),
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <EmptySection title="Breakdown by category" rows={CATEGORY_LABELS} />
        <EmptySection title="Breakdown by status" rows={STATUS_LABELS} />
        <EmptySection title="Breakdown by country" rows={COUNTRY_LABELS} />
        <EmptySection title="Invalid records breakdown" rows={["Error detail"]} />
        <EmptySection title="Satisfaction distribution" rows={SCORE_LABELS} />
        <EmptySection
          title="Satisfaction summary"
          rows={["Closed & scored", "Average"]}
        />
      </div>

      <div className="flex justify-end">
        <button
          disabled
          className={controls.secondary}
        >
          Download results CSV
        </button>
      </div>
    </div>
  );
}
