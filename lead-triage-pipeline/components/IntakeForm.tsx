"use client";

import { useState } from "react";
import { PRESETS } from "@/lib/presets";
import Papa from "papaparse";

type RowResult = {
  row: number;
  status: string;
  message: string;
};

export default function IntakeForm({ onDone }: { onDone: () => void }) {
  const [source, setSource] = useState("email");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState("");
  const [results, setResults] = useState<RowResult[]>([]);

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
          text: `${data.duplicate ? "Duplicate of existing lead → " : ""}${data.status}: ${data.routing_reason ?? ""}`,
        });
        onDone();
      }
    } catch (err) {
      setMsg({ ok: false, text: `Network error: ${(err as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  async function uploadCsv() {
    if (!file) return;

    setBusy(true);
    setResults([]);
    setProgress("Reading CSV...");

    try {
      const parsed = Papa.parse<Record<string, string>>(await file.text(), {
        header: true,
        skipEmptyLines: true,
        transformHeader: (h) => h.trim().toLowerCase(),
      });

      if (parsed.errors.length > 0) {
        setProgress("CSV parsing found errors. Valid rows will still be processed.");
      }

      const rows = parsed.data;
      const output: RowResult[] = [];
      const validRows = rows
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => {
          return ["email", "form", "dm", "transcript"].includes(
            (row.source || "").trim().toLowerCase()
          ) && !!row.raw_text?.trim();
        });

      for (let i = 0; i < rows.length; i += 3) {
        const batch = rows.slice(i, i + 3);

        const batchResults = await Promise.all(
          batch.map(async (row, batchIndex) => {
            const rowNumber = i + batchIndex + 2;
            const rowSource = (row.source || "").trim().toLowerCase();
            const rawText = row.raw_text?.trim();

            if (!["email", "form", "dm", "transcript"].includes(rowSource) || !rawText) {
              return {
                row: rowNumber,
                status: "FAILED",
                message: "Missing raw_text or invalid source",
              };
            }

            try {
              const res = await fetch("/api/ingest", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  source: rowSource,
                  raw_text: rawText,
                  external_id: row.external_id?.trim() || undefined,
                }),
              });

              const data = await res.json();

              if (!res.ok) {
                return {
                  row: rowNumber,
                  status: "FAILED",
                  message: data.error || `HTTP ${res.status}`,
                };
              }

              return {
                row: rowNumber,
                status: data.duplicate ? "DUPLICATE" : data.status,
                message: data.duplicate ? "Already exists" : "Processed",
              };
            } catch (err) {
              return {
                row: rowNumber,
                status: "FAILED",
                message: (err as Error).message,
              };
            }
          })
        );

        output.push(...batchResults);
        setResults([...output]);
        setProgress(`Processed ${Math.min(i + 3, rows.length)} of ${rows.length} rows...`);
      }

      const succeeded = output.filter((r) => r.status !== "FAILED").length;
      const failed = output.length - succeeded;

      setProgress(`Completed: ${succeeded} successful, ${failed} failed.`);
      onDone();
    } catch (err) {
      setProgress(`CSV error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded border p-4">
      <form onSubmit={submit} className="space-y-3">
        <h2 className="font-semibold">Add a lead</h2>

        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              type="button"
              key={p.label}
              onClick={() => {
                setSource(p.source);
                setText(p.text);
              }}
              className="rounded border px-2 py-1 text-xs hover:bg-gray-100"
            >
              {p.label}
            </button>
          ))}
        </div>

        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded border p-2 text-sm"
        >
          {["email", "form", "dm", "transcript"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={20000}
          placeholder="Paste the raw email, DM or form text here..."
          className="w-full rounded border p-2 text-sm"
        />

        <div className="flex items-center gap-3">
          <button
            disabled={busy || !text.trim()}
            className="rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-40"
          >
            {busy ? "Processing..." : "Submit lead"}
          </button>

          {msg && (
            <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>
              {msg.text}
            </span>
          )}
        </div>
      </form>

      <hr />

      <section className="space-y-3">
        <h2 className="font-semibold">Bulk CSV Upload</h2>
        <p className="text-xs text-gray-500">
          Required columns: source, raw_text. Optional: external_id.
        </p>

        <input
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setResults([]);
            setProgress("");
          }}
          className="block w-full text-sm"
        />

        <button
          type="button"
          onClick={uploadCsv}
          disabled={busy || !file}
          className="rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-40"
        >
          {busy ? "Processing..." : "Upload CSV"}
        </button>

        {progress && <p className="text-sm">{progress}</p>}

        {results.length > 0 && (
          <div className="max-h-48 overflow-y-auto rounded border p-2 text-xs">
            {results.map((r) => (
              <p key={r.row}>
                Row {r.row}: <strong>{r.status}</strong> — {r.message}
              </p>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}