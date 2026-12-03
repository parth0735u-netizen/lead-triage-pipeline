import sql from "@/lib/db";
import { parseStatus } from "@/lib/leads";

function csvEscape(value: unknown): string {
  const s = value == null ? "" : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const status = parseStatus(searchParams.get("status"));

  if (status === "INVALID") {
    return Response.json(
      { error: "Invalid status filter" },
      { status: 400 }
    );
  }

  const rows = await sql`
    SELECT
      id,
      source,
      status,
      extracted,
      enrichment,
      routing_reason,
      webhook_status,
      created_at
    FROM leads
    WHERE ${status ? sql`status = ${status}` : sql`true`}
    ORDER BY created_at DESC
    LIMIT 10000
  `;

  const headers = [
    "id",
    "source",
    "status",
    "contact_name",
    "email",
    "company_name",
    "intent",
    "urgency",
    "budget",
    "confidence_score",
    "domain_valid",
    "website_live",
    "routing_reason",
    "webhook_status",
    "created_at",
  ];

  const lines = [
    headers.join(","),
    ...rows.map((r) => {
      const e = r.extracted ?? {};
      const n = r.enrichment ?? {};

      return [
        r.id,
        r.source,
        r.status,
        e.contact_name,
        e.email,
        e.company_name,
        e.intent,
        e.urgency,
        e.budget,
        e.confidence_score,
        n.domain_valid,
        n.website_live,
        r.routing_reason,
        r.webhook_status,
        r.created_at,
      ].map(csvEscape).join(",");
    }),
  ];

  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="leads.csv"',
    },
  });
}