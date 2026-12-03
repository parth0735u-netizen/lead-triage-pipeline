import { z } from "zod";
import sql from "@/lib/db";
import { isUuid } from "@/lib/leads";
import { enrichLead } from "@/lib/enrich";
import type { Extracted } from "@/lib/schema";

export const maxDuration = 30;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;

  if (!isUuid(id)) {
    return Response.json({ error: "Invalid lead id" }, { status: 400 });
  }

  const [lead] = await sql`
    SELECT * FROM leads WHERE id = ${id}
  `;

  if (!lead) {
    return Response.json({ error: "Lead not found" }, { status: 404 });
  }

  const parseJsonField = (value: unknown, fallback: unknown) => {
  if (typeof value !== "string") return value ?? fallback;

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

return Response.json({
  ...lead,
  extracted: parseJsonField(lead.extracted, null),
  enrichment: parseJsonField(lead.enrichment, null),
  trace: parseJsonField(lead.trace, []),
});
}

// Empty string becomes null
const nstr = (max: number) =>
  z.string().trim().max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();

const EditSchema = z.object({
  contact_name: nstr(200),
  email: nstr(254),
  company_name: nstr(200),
  company_domain: nstr(253),
  budget: nstr(200),
  summary: z.string().trim().max(1000).optional(),
  intent: z.enum(["SALES", "PARTNERSHIP", "SUPPORT", "SPAM", "UNKNOWN"]).optional(),
  urgency: z.enum(["HIGH", "MEDIUM", "LOW"]).optional(),
}).strict();

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;

  if (!isUuid(id)) {
    return Response.json({ error: "Invalid lead id" }, { status: 400 });
  }

  const parsed = EditSchema.safeParse(
    await req.json().catch(() => null)
  );

  if (!parsed.success) {
    return Response.json(
      {
        error: "Invalid fields",
        details: parsed.error.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const [lead] = await sql`
    SELECT * FROM leads WHERE id = ${id}
  `;

  if (!lead) {
    return Response.json({ error: "Lead not found" }, { status: 404 });
  }

  if (lead.status !== "NEEDS_REVIEW") {
    return Response.json(
      { error: `Only NEEDS_REVIEW leads can be edited (this one is ${lead.status})` },
      { status: 409 }
    );
  }

  // Merge only fields that were supplied
  const patch = Object.fromEntries(
    Object.entries(parsed.data).filter(([, v]) => v !== undefined)
  );

  const merged = {
    ...(lead.extracted as Extracted),
    ...patch,
  } as Extracted;

  merged.email = merged.email
    ? merged.email.trim().toLowerCase()
    : null;

  // Recompute missing fields
  merged.missing_fields = (
    ["contact_name", "email", "company_name", "budget"] as const
  ).filter((key) => !merged[key]);

  // Re-run enrichment after edits
  let enrichment = lead.enrichment;

  try {
    enrichment = await enrichLead(merged);
  } catch (e) {
    enrichment = {
      ...lead.enrichment,
      enrichment_errors: [
        ...(lead.enrichment?.enrichment_errors ?? []),
        `Re-enrichment crashed: ${(e as Error).message}`,
      ],
    };
  }

  const event = {
    step: "edited_by_reviewer",
    at: new Date().toISOString(),
    detail: {
      changed: Object.keys(patch),
      before: lead.extracted,
      after: merged,
    },
  };

  const [updated] = await sql`
    UPDATE leads
    SET
      extracted = ${sql.json(merged)},
      enrichment = ${sql.json(enrichment)},
      trace = trace || ${sql.json(event)}::jsonb,
      updated_at = now()
    WHERE id = ${id}
      AND status = 'NEEDS_REVIEW'
    RETURNING *
  `;

  if (!updated) {
    return Response.json(
      { error: "Lead changed state while editing" },
      { status: 409 }
    );
  }

  return Response.json(updated);
}