import sql from "./db";
import { safeFetch } from "./enrich";

type TraceEvent = {
  step: string;
  at: string;
  detail?: unknown;
};

const ev = (step: string, detail?: unknown): TraceEvent => ({
  step,
  at: new Date().toISOString(),
  detail,
});

export async function getWebhookUrl(): Promise<string | null> {
  const [row] = await sql`
    SELECT value FROM settings WHERE key = 'webhook_url'
  `;
  return row?.value || null;
}

export async function setWebhookUrl(url: string) {
  await sql`
    INSERT INTO settings (key, value)
    VALUES ('webhook_url', ${url})
    ON CONFLICT (key)
    DO UPDATE SET value = EXCLUDED.value
  `;
}

export async function deliverWebhook(
  leadId: string,
  trigger: "AUTO_QUALIFIED" | "APPROVED"
) {
  const [lead] = await sql`
    SELECT * FROM leads WHERE id = ${leadId}
  `;

  if (!lead) {
    return { webhook_status: "FAILED", error: "Lead not found" };
  }

  const url = await getWebhookUrl();

  if (!url) {
    await sql`
      UPDATE leads
      SET trace = trace || ${sql.json([
        ev("webhook", { skipped: "no webhook URL configured" }),
      ])}
      WHERE id = ${leadId}
    `;

    return {
      webhook_status: lead.webhook_status,
      skipped: true,
    };
  }

  const e = lead.extracted ?? {};

  const summary = `[${lead.status}] ${e.contact_name ?? "Unknown"} (${e.email ?? "no email"})`;

  const payload = {
    content: summary,
    text: summary,
    trigger,
    lead_id: lead.id,
    status: lead.status,
    source: lead.source,
    extracted: lead.extracted,
    enrichment: lead.enrichment,
    routing_reason: lead.routing_reason,
    created_at: lead.created_at,
  };

  let ok = false;
  let detail: Record<string, unknown>;

  try {
    const res = await safeFetch(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      8000
    );

    const body = (await res.text().catch(() => "")).slice(0, 300);

    ok = res.ok;
    detail = {
      trigger,
      url,
      http_status: res.status,
      response: body,
    };
  } catch (err) {
    detail = {
      trigger,
      url,
      error: (err as Error).message,
    };
  }

  const status = ok ? "SENT" : "FAILED";

  await sql`
    UPDATE leads
    SET webhook_status = ${status},
        trace = trace || ${sql.json([
          ev(ok ? "webhook_sent" : "webhook_failed", detail),
        ])},
        updated_at = NOW()
    WHERE id = ${leadId}
  `;

  return { webhook_status: status, ...detail };
}