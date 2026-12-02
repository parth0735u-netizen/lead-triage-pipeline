import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { isUuid, appendTrace } from "@/lib/leads";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!isUuid(id)) {
    return NextResponse.json(
      { error: "Invalid lead id" },
      { status: 400 }
    );
  }

  const [lead] = await sql`
    UPDATE leads
    SET status = 'REJECTED', updated_at = now()
    WHERE id = ${id}
      AND status IN ('NEEDS_REVIEW', 'AUTO_QUALIFIED')
    RETURNING id
  `;

  if (!lead) {
    return NextResponse.json(
      { error: "Lead not found or cannot be rejected" },
      { status: 409 }
    );
  }

  await appendTrace(id, "rejected_by_reviewer");

  return NextResponse.json({
    success: true,
    id,
    status: "REJECTED",
  });
}