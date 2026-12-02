import { z } from "zod";

export const SOURCES = ["email", "form", "dm", "transcript"] as const;

export const ExtractedSchema = z.object({
  contact_name: z.string().nullable(),
  email: z.string().nullable(),
  company_name: z.string().nullable(),
  company_domain: z.string().nullable(),
  intent: z.enum(["SALES", "PARTNERSHIP", "SUPPORT", "SPAM", "UNKNOWN"]),
  urgency: z.enum(["HIGH", "MEDIUM", "LOW"]),
  budget: z.string().nullable(),
  summary: z.string(),
  confidence_score: z.number().min(0).max(1),
  missing_fields: z.array(z.string()),
});

export type Extracted = z.infer<typeof ExtractedSchema>;

// What we return when the LLM fails completely: the "safe fallback"
export const FALLBACK_EXTRACTED: Extracted = {
  contact_name: null,
  email: null,
  company_name: null,
  company_domain: null,
  intent: "UNKNOWN",
  urgency: "LOW",
  budget: null,
  summary: "Extraction failed; needs manual review.",
  confidence_score: 0,
  missing_fields: ["contact_name", "email", "company_name", "budget"],
};

// What the API accepts
export const IngestBodySchema = z.object({
  source: z.enum(SOURCES).default("form"),
  raw_text: z.string().trim().min(1, "raw_text must be a non-empty string")
  .max(20000, "raw_text must be at most 20000 characters"),
  external_id: z.string().optional(),
});