"use client";
import { useEffect, useState } from "react";

export default function WebhookSettings() {
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setUrl(d.webhook_url ?? ""))
      .catch(() => {});
  }, []);

  async function save() {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ webhook_url: url }),
    });
    const d = await res.json();
    setMsg(res.ok ? { ok: true, text: "Saved" } : { ok: false, text: d.error });
  }

  return (
    <div className="space-y-2 rounded border p-4">
      <h2 className="font-semibold">Outbound webhook</h2>
      <p className="text-xs text-gray-500">Qualified and approved leads are POSTed here (webhook.site, Slack, Discord).</p>
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://webhook.site/…"
        className="w-full rounded border p-2 text-sm"
      />
      <div className="flex items-center gap-2">
        <button onClick={save} className="rounded bg-black px-3 py-1 text-sm text-white">Save</button>
        {msg && <span className={`text-xs ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}