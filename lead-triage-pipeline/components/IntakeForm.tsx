"use client";
import { useState } from "react";
import { PRESETS } from "@/lib/presets";

export default function IntakeForm({ onDone }: { onDone: () => void }) {
  const [source, setSource] = useState("email");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, raw_text: text }),
      });
      const data = await res.json();
      if (!res.ok) {
        const d = data.details?.map((x: { message: string }) => x.message).join("; ");
        setMsg({ ok: false, text: d || data.error || `HTTP ${res.status}` });
      } else {
        setMsg({
          ok: true,
          text: `${data.duplicate ? "Duplicate of existing lead → " : ""}${data.status}: ${data.routing_reason}`,
        });
        onDone();
      }
    } catch (err) {
      setMsg({ ok: false, text: `Network error: ${(err as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded border p-4">
      <h2 className="font-semibold">Add a lead</h2>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            type="button"
            key={p.label}
            onClick={() => { setSource(p.source); setText(p.text); }}
            className="rounded border px-2 py-1 text-xs hover:bg-gray-100"
          >
            {p.label}
          </button>
        ))}
      </div>
      <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded border p-2 text-sm">
        {["email", "form", "dm", "transcript"].map((s) => <option key={s}>{s}</option>)}
      </select>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        maxLength={20000}
        placeholder="Paste the raw email, DM or form text here…"
        className="w-full rounded border p-2 text-sm"
      />
      <div className="flex items-center gap-3">
        <button
          disabled={busy || !text.trim()}
          className="rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-40"
        >
          {busy ? "Processing…" : "Submit lead"}
        </button>
        {msg && <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}