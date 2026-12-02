import type { Extracted } from "./schema";
import type { Enrichment } from "./enrich";

export type TraceEvent = { step: string; at: string; detail?: unknown };

export type Lead = {
  id: string;
  source: string;
  status: "AUTO_QUALIFIED" | "NEEDS_REVIEW" | "APPROVED" | "REJECTED";
  raw_text?: string;
  extracted: Extracted | null;
  enrichment: Enrichment | null;
  routing_reason: string | null;
  webhook_status: "NOT_SENT" | "SENT" | "FAILED";
  trace?: TraceEvent[];
  created_at: string;
};