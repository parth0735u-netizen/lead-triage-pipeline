import sql from "@/lib/db";
import { parseStatus } from "@/lib/leads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);

  const status = parseStatus(searchParams.get("status"));

  if (status === "INVALID") {
    return Response.json(
      { error: "Invalid status filter" },
      { status: 400 }
    );
  }

  const limit = Math.min(
    Math.max(Number(searchParams.get("limit")) || 100, 1),
    200
  );

  const offset = Math.max(
    Number(searchParams.get("offset")) || 0,
    0
  );

  // Get leads
  const leads = await sql`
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
    LIMIT ${limit}
    OFFSET ${offset}
  `;

  // Get counts for each status
  const counts = await sql`
    SELECT status, COUNT(*)::int AS n
    FROM leads
    GROUP BY status
  `;

  const byStatus = Object.fromEntries(
    counts.map((c) => [c.status, c.n])
  );

  return Response.json({
    leads,
    counts: byStatus,
  });
}