"use client";
import { useCallback, useEffect, useState } from "react";
import { BADGE } from "@/lib/badge";
import type { Lead } from "@/lib/types";
import IntakeForm from "./IntakeForm";
import WebhookSettings from "./WebhookSettings";
import LeadDrawer from "./LeadDrawer";

const TABS = [
  ["ALL", "All"],
  ["AUTO_QUALIFIED", "Auto-Qualified"],
  ["NEEDS_REVIEW", "Needs Review"],
  ["APPROVED", "Approved"],
  ["REJECTED", "Rejected"],
] as const;


export default function Dashboard() {
  const [filter, setFilter] = useState<string>("ALL");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/leads?status=${filter}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setLeads(data.leads);
      setCounts(data.counts);
      setError(null);
    } catch (e) {
      setError(`Could not load leads: ${(e as Error).message}`);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header>
        <h1 className="text-2xl font-bold">Lead Intake &amp; Triage</h1>
        <p className="text-sm text-gray-500">Paste a messy lead, upload a CSV, or POST to /api/ingest.</p>
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-2"><IntakeForm onDone={load} /></div>
        <WebhookSettings />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`rounded-full border px-3 py-1 text-sm ${
                filter === key ? "bg-black text-white" : "bg-white hover:bg-gray-100"
              }`}
            >
              {label} ({key === "ALL" ? total : counts[key] ?? 0})
            </button>
          ))}
          <div className="ml-auto flex gap-2">
            <button onClick={load} className="rounded border px-3 py-1 text-sm hover:bg-gray-100">Refresh</button>
            <a
              href={`/api/export?status=${filter}`}
              className="rounded border px-3 py-1 text-sm hover:bg-gray-100"
            >
              Export CSV
            </a>
          </div>
        </div>

        {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}

        <div className="overflow-x-auto rounded border">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="p-2">Status</th>
                <th className="p-2">Contact</th>
                <th className="p-2">Company</th>
                <th className="p-2">Intent</th>
                <th className="p-2">Conf.</th>
                <th className="p-2">Webhook</th>
                <th className="p-2">Created</th>
              </tr>
            </thead>
            <tbody>
              {leads.length === 0 && (
                <tr><td colSpan={7} className="p-6 text-center text-gray-400">No leads yet</td></tr>
              )}
              {leads.map((l) => (
                <tr
                  key={l.id}
                  onClick={() => setSelected(l.id)}
                  className="cursor-pointer border-t hover:bg-gray-50"
                >
                  <td className="p-2">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${BADGE[l.status]}`}>
                      {l.status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="p-2">
                    <div>{l.extracted?.contact_name ?? "—"}</div>
                    <div className="text-xs text-gray-500">{l.extracted?.email ?? "no email"}</div>
                  </td>
                  <td className="p-2">{l.extracted?.company_name ?? "—"}</td>
                  <td className="p-2">{l.extracted?.intent}</td>
                  <td className="p-2">{l.extracted?.confidence_score?.toFixed(2)}</td>
                  <td className="p-2 text-xs">{l.webhook_status}</td>
                  <td className="p-2 text-xs text-gray-500">{new Date(l.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selected && (
        <LeadDrawer id={selected} onClose={() => setSelected(null)} onChanged={load} />
      )}
    </main>
  );
}