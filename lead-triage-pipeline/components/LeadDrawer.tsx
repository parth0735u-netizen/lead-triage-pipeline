"use client";
import { useCallback, useEffect, useState } from "react";
import type { Lead } from "@/lib/types";
import { BADGE } from "@/lib/badge";

const FIELDS = ["contact_name", "email", "company_name", "company_domain", "budget", "summary"] as const;

export default function LeadDrawer({
  id, onClose, onChanged,
}: { id: string; onClose: () => void; onChanged: () => void }) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [intent, setIntent] = useState("UNKNOWN");
  const [urgency, setUrgency] = useState("LOW");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/leads/${id}`, { cache: "no-store" });
    if (!res.ok) { setMsg("Could not load lead"); return; }
    const l: Lead = await res.json();
    setLead(l);
    const e = (l.extracted ?? {}) as unknown as Record<string, string | null>;
    setForm(Object.fromEntries(FIELDS.map((f) => [f, e[f] ?? ""])));
    setIntent(e.intent ?? "UNKNOWN");
    setUrgency(e.urgency ?? "LOW");
  }, [id]);

  useEffect(() => { load(); }, [load]);

  async function call(url: string, method: string, body?: unknown, okText = "Done") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await res.json().catch(() => ({}));
      setMsg(res.ok ? okText : d.error ?? `HTTP ${res.status}`);
      await load();
      onChanged();
    } catch (e) {
      setMsg(`Network error: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const editable = lead?.status === "NEEDS_REVIEW";
  const canRetry = lead && (lead.status === "AUTO_QUALIFIED" || lead.status === "APPROVED");

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <aside
        className="h-full w-full max-w-xl space-y-4 overflow-y-auto bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Lead detail</h2>
          <button onClick={onClose} className="text-xl leading-none">×</button>
        </div>

        {!lead ? <p className="text-sm text-gray-500">{msg ?? "Loading…"}</p> : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className={`rounded px-2 py-0.5 text-xs font-medium ${BADGE[lead.status]}`}>{lead.status}</span>
              <span className="text-gray-500">source: {lead.source} · webhook: {lead.webhook_status}</span>
            </div>
            <p className="text-sm"><b>Routing reason:</b> {lead.routing_reason}</p>

            <section>
              <h3 className="mb-1 text-sm font-semibold">Raw input</h3>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-gray-50 p-2 text-xs">{lead.raw_text}</pre>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Extracted fields {editable ? "(editable)" : ""}</h3>
              {FIELDS.map((f) => (
                <label key={f} className="block text-xs text-gray-500">
                  {f}
                  <input
                    disabled={!editable}
                    value={form[f] ?? ""}
                    onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                    className="mt-0.5 w-full rounded border p-1.5 text-sm text-black disabled:bg-gray-50"
                  />
                </label>
              ))}
              <div className="flex gap-2">
                <select disabled={!editable} value={intent} onChange={(e) => setIntent(e.target.value)} className="rounded border p-1.5 text-sm">
                  {["SALES", "PARTNERSHIP", "SUPPORT", "SPAM", "UNKNOWN"].map((x) => <option key={x}>{x}</option>)}
                </select>
                <select disabled={!editable} value={urgency} onChange={(e) => setUrgency(e.target.value)} className="rounded border p-1.5 text-sm">
                  {["HIGH", "MEDIUM", "LOW"].map((x) => <option key={x}>{x}</option>)}
                </select>
              </div>
              <p className="text-xs text-gray-500">
                confidence: {lead.extracted?.confidence_score ?? "—"} · missing: {(lead.extracted?.missing_fields ?? []).join(", ") || "none"}
              </p>
            </section>

            <section>
              <h3 className="mb-1 text-sm font-semibold">Enrichment</h3>
              <pre className="overflow-auto rounded bg-gray-50 p-2 text-xs">{JSON.stringify(lead.enrichment, null, 2)}</pre>
            </section>

            <div className="flex flex-wrap gap-2">
              {editable && (
                <>
                  <button disabled={busy} onClick={() => call(`/api/leads/${id}`, "PATCH", { ...form, intent, urgency }, "Saved and re-enriched")}
                    className="rounded border px-3 py-1.5 text-sm">Save edits</button>
                  <button disabled={busy} onClick={() => call(`/api/leads/${id}/approve`, "POST", undefined, "Approved")}
                    className="rounded bg-green-600 px-3 py-1.5 text-sm text-white">Approve</button>
                  <button disabled={busy} onClick={() => call(`/api/leads/${id}/reject`, "POST", undefined, "Rejected")}
                    className="rounded bg-red-600 px-3 py-1.5 text-sm text-white">Reject</button>
                </>
              )}
              {canRetry && (
                <button disabled={busy} onClick={() => call(`/api/leads/${id}/webhook`, "POST", undefined, "Webhook re-sent")}
                  className="rounded border px-3 py-1.5 text-sm">Retry webhook</button>
              )}
            </div>
            {msg && <p className="text-sm text-gray-700">{msg}</p>}

            <section>
              <h3 className="mb-2 text-sm font-semibold">Execution trace</h3>
              <ol className="space-y-2 border-l pl-3">
                {(Array.isArray(lead.trace) ? lead.trace : []).map((t, i) => (
                  <li key={i} className="text-xs">
                    <div className="font-medium">{t.step} <span className="font-normal text-gray-400">{t.at && !isNaN(Date.parse(t.at))
  ? t.at ? new Date(t.at).toLocaleTimeString() : "Time unavailable"
  : "Time unavailable"}</span></div>
                    {t.detail !== undefined && (
                      <details>
                        <summary className="cursor-pointer text-gray-500">details</summary>
                        <pre className="mt-1 max-h-48 overflow-auto rounded bg-gray-50 p-2">{JSON.stringify(t.detail, null, 2)}</pre>
                      </details>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </aside>
    </div>
  );
}