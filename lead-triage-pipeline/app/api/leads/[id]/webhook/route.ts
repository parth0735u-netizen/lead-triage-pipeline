import { NextResponse } from "next/server";
import { deliverWebhook } from "@/lib/webhook";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await deliverWebhook(id, "APPROVED");

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Failed to retry webhook" },
      { status: 500 }
    );
  }
}