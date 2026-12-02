import sql from "./db";

export const STATUSES = [
  "AUTO_QUALIFIED",
  "NEEDS_REVIEW",
  "APPROVED",
  "REJECTED",
] as const;

export type LeadStatus = (typeof STATUSES)[number];

export const isUuid = (s: string) =>
  /^[0-9a-f-]{36}$/i.test(s);

// Append one event to a lead's audit trace
export async function appendTrace(
  id: string,
  step: string,
  detail?: unknown
) {
  const event = {
    step,
    at: new Date().toISOString(),
    detail,
  };

  await sql`
    UPDATE leads
    SET
      trace = trace || ${sql.json(event)}::jsonb,
      updated_at = now()
    WHERE id = ${id}
  `;
}

// Status filter parser
export function parseStatus(
  v: string | null
): LeadStatus | null | "INVALID" {
  if (!v || v.toUpperCase() === "ALL") return null;

  const s = v.toUpperCase();

  return (STATUSES as readonly string[]).includes(s)
    ? (s as LeadStatus)
    : "INVALID";
}