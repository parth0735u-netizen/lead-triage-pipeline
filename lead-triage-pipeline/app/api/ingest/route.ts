import { NextResponse } from "next/server";
import { IngestBodySchema } from "@/lib/schema";
import { processLead } from "@/lib/pipeline";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = IngestBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await processLead(
      parsed.data.source,
      parsed.data.raw_text,
      parsed.data.external_id
    );

    return NextResponse.json(result);
  } catch (error) {
    console.error("Ingest error:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Ingestion failed" },
      { status: 500 }
    );
  }
}