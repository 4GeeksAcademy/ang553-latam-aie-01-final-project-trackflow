import { buildOperationalSnapshot } from "@/lib/operationalSnapshot";

function MetricCard({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <article className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5 shadow-[var(--tf-pilot-shadow)]">
      <p className="text-sm font-medium text-[color:var(--tf-pilot-muted)]">{title}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight text-[color:var(--tf-pilot-navy)]">{value}</p>
      <p className="mt-2 text-sm text-[color:var(--tf-pilot-muted)]">{hint}</p>
    </article>
  );
}

export function OperationalSummary() {
  const snapshot = buildOperationalSnapshot();

  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--tf-pilot-accent)]">Resumen operativo</p>
        <h2 className="mt-2 text-3xl font-bold tabular-nums text-[color:var(--tf-pilot-navy)]">TrackFlow Backoffice</h2>
        <p className="mt-2 max-w-3xl text-[color:var(--tf-pilot-muted)]">
          Visión consolidada del inventario, alertas de stock y recomendaciones logísticas para apoyar la operación diaria de TrackFlow.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard
          title="Valor total del inventario"
          value={`$${snapshot.totalInventoryValue.toFixed(2)}`}
          hint="Valor consolidado del inventario disponible."
        />
        <MetricCard
          title="Productos con stock bajo"
          value={String(snapshot.lowStockProducts.length)}
          hint="Productos actualmente por debajo de su nivel mínimo de stock."
        />
        <MetricCard
          title="Datos de muestra válidos"
          value={`${snapshot.validationSummary.validProducts}/${snapshot.validationSummary.totalProducts} productos`}
          hint={`${snapshot.validationSummary.validCarriers}/${snapshot.validationSummary.totalCarriers} carriers válidos y envío ${snapshot.validationSummary.shipmentValid ? "válido" : "inválido"}.`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <section className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
          <div className="flex items-center justify-between gap-4 border-b border-[color:var(--tf-pilot-line)] pb-4">
            <div>
              <h3 className="text-xl font-semibold text-[color:var(--tf-pilot-navy)]">Alertas de stock</h3>
              <p className="mt-1 text-sm text-[color:var(--tf-pilot-muted)]">Productos que requieren atención por niveles bajos de inventario.</p>
            </div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900">
              {snapshot.lowStockProducts.length} alertas
            </span>
          </div>
          <div className="mt-5 space-y-4">
            {snapshot.lowStockProducts.map((product) => (
              <article key={product.sku} className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-subtle)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold text-[color:var(--tf-pilot-navy)]">{product.name}</p>
                    <p className="mt-1 text-sm text-[color:var(--tf-pilot-muted)]">{product.sku} · {product.warehouse}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-amber-900">{product.stockQuantity} uds.</p>
                    <p className="text-xs text-[color:var(--tf-pilot-muted)]">mínimo {product.minStockThreshold}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <article className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
            <h3 className="text-xl font-semibold text-[color:var(--tf-pilot-navy)]">Mejor transportista sugerido</h3>
            <p className="mt-2 text-sm text-[color:var(--tf-pilot-muted)]">
              Transportista recomendado según coste, fiabilidad y requisitos del envío.
            </p>
            {snapshot.bestCarrierRecommendation ? (
              <div className="mt-5 rounded-xl border border-cyan-400/20 bg-cyan-50 p-4">
                <p className="text-lg font-semibold text-[color:var(--tf-pilot-accent)]">{snapshot.bestCarrierRecommendation.name}</p>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm text-[color:var(--tf-pilot-ink)]">
                  <div>
                    <p className="text-[color:var(--tf-pilot-muted)]">Score</p>
                    <p className="mt-1 font-semibold">{snapshot.bestCarrierRecommendation.score}</p>
                  </div>
                  <div>
                    <p className="text-[color:var(--tf-pilot-muted)]">Coste estimado</p>
                    <p className="mt-1 font-semibold">${snapshot.bestCarrierRecommendation.cost.toFixed(2)}</p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-5 text-sm text-rose-800">No se encontró una recomendación válida.</p>
            )}
          </article>

          <article className="rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] shadow-[var(--tf-pilot-shadow)] p-6">
            <h3 className="text-xl font-semibold text-[color:var(--tf-pilot-navy)]">Distribución por categoría</h3>
            <div className="mt-4 space-y-3 text-sm text-[color:var(--tf-pilot-muted)]">
              {Object.entries(snapshot.categoryCounts).map(([category, count]) => (
                <div key={category} className="flex items-center justify-between rounded-lg bg-[var(--tf-pilot-subtle)] px-3 py-2">
                  <span>{category}</span>
                  <span className="font-semibold text-[color:var(--tf-pilot-navy)]">{count}</span>
                </div>
              ))}
            </div>
          </article>
        </section>
      </div>
    </section>
  );
}
