import type { Extracted } from "./schema";
import type { Enrichment } from "./enrich";

export type Status = "AUTO_QUALIFIED" | "NEEDS_REVIEW" | "REJECTED";

export function route(
  extracted: Extracted,
  enrichment: Enrichment,
  usedFallback: boolean,
  rawText: string
): { status: Status; reason: string } {

  if (usedFallback) {
    return {
      status: "NEEDS_REVIEW",
      reason: "LLM extraction failed; manual review required"
    };
  }

  if (extracted.intent === "SPAM") {
    return { status: "REJECTED", reason: "Classified as spam" };
  }

  const letters = (rawText.match(/[a-z]/gi) ?? []).length;

  if (letters < 5) {
    return { status: "REJECTED", reason: "Input is gibberish or has no readable content" };
  }

  const noContactInfo = !extracted.email && !extracted.contact_name && !extracted.company_name;

  if (extracted.intent === "UNKNOWN" && noContactInfo && extracted.confidence_score < 0.5) {
    return { status: "REJECTED", reason: "No actionable business request or contact details" };
  }

  const isLead = extracted.intent === "SALES" || extracted.intent === "PARTNERSHIP";
  const confident = extracted.confidence_score >= 0.75;
  const hasContact = !!extracted.email;

  const businessEmailVerified =
    !!extracted.email && enrichment.domain_valid && !enrichment.is_free_email;

  const verified = businessEmailVerified || enrichment.website_live;

  if (isLead && confident && hasContact && verified) {
    return {
      status: "AUTO_QUALIFIED",
      reason: `${extracted.intent} intent, confidence ${extracted.confidence_score.toFixed(2)}, ${businessEmailVerified ? "valid business email domain" : "live company website"}`
    };
  }

  const why: string[] = [];

  if (extracted.intent === "SUPPORT") why.push("support request");
  if (extracted.intent === "UNKNOWN") why.push("unclear intent");
  if (!confident) why.push(`low confidence (${extracted.confidence_score.toFixed(2)})`);
  if (!hasContact) why.push("no email provided");
  if (enrichment.is_free_email) why.push("free email provider");
  if (hasContact && !verified) why.push("could not verify domain or website");

  return {
    status: "NEEDS_REVIEW",
    reason: why.join("; ") || "Did not meet auto-qualify criteria"
  };
}