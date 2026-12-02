import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { isUuid, appendTrace } from "@/lib/leads";
import { deliverWebhook } from "@/lib/webhook";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid lead id" }, { status: 400 });
  }

  const [lead] = await sql`
    UPDATE leads
    SET status = 'APPROVED', updated_at = now()
    WHERE id = ${id} AND status = 'NEEDS_REVIEW'
    RETURNING id
  `;

  if (!lead) {
    return NextResponse.json(
      { error: "Lead not found or not awaiting review" },
      { status: 409 }
    );
  }

  await appendTrace(id, "approved_by_reviewer");

  const webhook = await deliverWebhook(id, "APPROVED");

  return NextResponse.json({
    success: true,
    id,
    status: "APPROVED",
    webhook,
  });
}