"use client";

import controls from "@/components/layout/PilotControls.module.css";
import { FormEvent, useEffect, useState } from "react";
import {
  ApiError,
  createOperationalIncident,
  getOperationalIncident,
  listOperationalClients,
  updateOperationalIncident,
} from "@/lib/incidentsApi";
import type { OperationalClient, OperationalIncident } from "@/types/incidents";
import { useAuth } from "@/lib/AuthContext";


export function IncidentOperations() {
  const { user } = useAuth();
  const [clients, setClients] = useState<OperationalClient[]>([]);
  const [incident, setIncident] = useState<OperationalIncident | null>(null);
  const [lookup, setLookup] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [closingScore, setClosingScore] = useState("");
  const canWrite = user?.role === "admin" || user?.role === "manager";

  useEffect(() => {
    listOperationalClients().then(setClients).catch(() => setMessage("Client access could not be loaded."));
  }, []);

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setMessage(null);
    try {
      const created = await createOperationalIncident({
        client_id: String(data.get("client_id")), incident_date: String(data.get("incident_date")),
        country: String(data.get("country")), customer_type: String(data.get("customer_type")),
        tracking_number: String(data.get("tracking_number")), carrier: String(data.get("carrier")),
        category: String(data.get("category")), description: String(data.get("description")),
        customer_email: String(data.get("customer_email") || "") || undefined, source_channel: "backoffice",
      });
      setIncident(created); setLookup(created.incident_id); setMessage(`Created ${created.incident_id}.`);
      form.reset();
    } catch (error) { setMessage(error instanceof ApiError ? error.message : "Incident could not be created."); }
  }

  async function submitLookup(event: FormEvent) {
    event.preventDefault(); setMessage(null);
    try { setIncident(await getOperationalIncident(lookup.trim().toUpperCase())); }
    catch (error) { setIncident(null); setMessage(error instanceof ApiError ? error.message : "Incident could not be loaded."); }
  }

  async function changeStatus(status: "OPEN" | "CLOSED" | "DISCARDED") {
    if (!incident) return;
    const reason = status === "OPEN" ? window.prompt("Reason for reopening") : undefined;
    if (status === "OPEN" && !reason) return;
    try {
      setIncident(await updateOperationalIncident(incident.incident_id, {
        expected_version: incident.version, status, reason: reason ?? undefined,
        satisfaction_score: status === "CLOSED" ? Number(closingScore) : undefined,
      }));
      setMessage("Status updated.");
    } catch (error) { setMessage(error instanceof ApiError ? error.message : "Status could not be updated."); }
  }

  return <section className="mt-6 rounded-xl border border-[color:var(--tf-pilot-line)] bg-[var(--tf-pilot-surface)] p-5 shadow-[var(--tf-pilot-shadow)]">
    <h3 className="text-xl font-semibold text-[color:var(--tf-pilot-navy)]">Operational incidents</h3>
    <p className="mt-1 text-sm text-[color:var(--tf-pilot-muted)]">Create and query current records within your assigned clients.</p>
    {message && <p role="status" className="mt-3 text-sm text-[color:var(--tf-pilot-accent)]">{message}</p>}
    <form onSubmit={submitLookup} className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,20rem)_auto] sm:justify-start">
      <input className={controls.field} value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="TRF-000001" required />
      <button className={controls.secondary}>Look up</button>
    </form>
    {canWrite && <form onSubmit={submitCreate} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <select className={controls.field} name="client_id" required defaultValue=""><option value="" disabled>Client</option>{clients.map((c) => <option key={c.client_id} value={c.client_id}>{c.display_name}</option>)}</select>
      <input className={controls.field} name="incident_date" type="date" required />
      <select className={controls.field} name="country" required defaultValue="US"><option>US</option><option>ES</option></select>
      <select className={controls.field} name="customer_type" required defaultValue="B2C"><option>B2C</option><option>B2B</option></select>
      <input className={controls.field} name="tracking_number" placeholder="Tracking number" required />
      <input className={controls.field} name="carrier" placeholder="Carrier" required />
      <select className={controls.field} name="category" required defaultValue="DELAYED_DELIVERY"><option>LOST_PARCEL</option><option>DELAYED_DELIVERY</option><option>WRONG_ADDRESS</option><option>RETURN_REQUEST</option><option>DAMAGE</option></select>
      <input className={controls.field} name="customer_email" type="email" placeholder="Customer email (optional)" />
      <input className={controls.field} name="description" placeholder="Description" minLength={5} required />
      <button className={`${controls.primary} sm:col-span-2 lg:col-span-3 justify-self-start`}>Create incident</button>
    </form>}
    {incident && <div className="mt-6 rounded-lg border border-[color:var(--tf-pilot-line)] p-4 text-sm text-[color:var(--tf-pilot-ink)]">
      <div className="flex flex-wrap items-center justify-between gap-3"><strong>{incident.incident_id} · {incident.status}</strong><span>v{incident.version}</span></div>
      <p className="mt-2">{incident.description}</p><p className="mt-1 text-[color:var(--tf-pilot-muted)]">{incident.tracking_number} · {incident.carrier}</p>
      {canWrite && <div className="mt-4 flex flex-wrap items-center gap-2">{incident.status === "OPEN" && <><label className="flex items-center gap-1 text-xs text-[color:var(--tf-pilot-muted)]">Satisfaction score <input className={`${controls.field} ml-1 max-w-20`} type="number" min="1" max="5" value={closingScore} onChange={(event) => setClosingScore(event.target.value)} /></label><button disabled={!/^[1-5]$/.test(closingScore)} onClick={() => changeStatus("CLOSED")} className={controls.secondary}>Close</button><button onClick={() => changeStatus("DISCARDED")} className={controls.secondary}>Discard</button></>}{incident.status === "CLOSED" && <button onClick={() => changeStatus("OPEN")} className={controls.secondary}>Reopen</button>}</div>}
      <ol className="mt-4 space-y-1 text-xs text-[color:var(--tf-pilot-muted)]">{incident.history.map((item) => <li key={item.version}>v{item.version}: {item.new_status}{item.reason ? ` — ${item.reason}` : ""}</li>)}</ol>
    </div>}
  </section>;
}
