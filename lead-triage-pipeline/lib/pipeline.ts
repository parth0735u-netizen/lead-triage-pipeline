import sql from "./db";
import { deliverWebhook } from "./webhook";
import { extractLead } from "./extract";
import { enrichLead } from "./enrich";
import { route } from "./route";
import { createHash } from "node:crypto";
import type { Extracted } from "./schema";

export async function processLead(
  source: string,
  rawText: string,
  externalId?: string
) {
  // 1. Generate a stable hash for deduplication
  const rawHash = createHash("sha256")
    .update(rawText.trim())
    .digest("hex");

  // 2. Check for duplicate leads
  const existing = await sql`
    SELECT id, status
    FROM leads
    WHERE raw_hash = ${rawHash}
    LIMIT 1
  `;

  if (existing.length > 0) {
    return {
      id: existing[0].id,
      status: existing[0].status,
      duplicate: true,
    };
  }

  // 3. Extract structured lead data
  const extraction = await extractLead(rawText);
  console.log("GROQ EXTRACTION DEBUG:", extraction);
  const extracted: Extracted = extraction.extracted;

  // 4. Enrich lead information
  const enrichment = await enrichLead(extracted);

  // 5. Route the lead
  const decision = route(
    extracted,
    enrichment,
    extraction.usedFallback,
    rawText
  );

  // 6. Save the lead in Supabase
  const trace = [
  {
    step: "extraction",
    at: new Date().toISOString(),
    detail: {
      attempts: extraction.attempts,
      usedFallback: extraction.usedFallback,
      errors: extraction.errors,
      extracted: extraction.extracted,
    },
  },
  {
    step: "enrichment",
    at: new Date().toISOString(),
    detail: enrichment,
  },
  {
    step: "routing",
    at: new Date().toISOString(),
    detail: {
      status: decision.status,
      reason: decision.reason,
    },
  },
];

  const rows = await sql`
    INSERT INTO leads (
      source,
      external_id,
      raw_text,
      raw_hash,
      extracted,
      enrichment,
      status,
      routing_reason,
      trace
    )
    VALUES (
      ${source},
      ${externalId ?? null},
      ${rawText},
      ${rawHash},
      ${JSON.stringify(extracted)}::jsonb,
      ${JSON.stringify(enrichment)}::jsonb,
      ${decision.status},
      ${decision.reason},
      ${JSON.stringify(trace)}::jsonb
    )
    RETURNING id, status
  `;

  let webhookStatus = "NOT_SENT";

if (decision.status === "AUTO_QUALIFIED") {
  const delivery = await deliverWebhook(
    rows[0].id,
    "AUTO_QUALIFIED"
  );

  webhookStatus = delivery.webhook_status;
}

return {
  id: rows[0].id,
  status: rows[0].status,
  duplicate: false,
  extracted,
  enrichment,
  routing_reason: decision.reason,
  webhook_status: webhookStatus,
};
}