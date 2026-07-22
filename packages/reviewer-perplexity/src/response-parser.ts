import { ReviewDecisionSchema } from "@acp/contracts";
import { normalizeDecision, normalizeSeverity, normalizeVerdict } from "./verdict-normalizer.ts";

export function parseReviewerResponse(raw: unknown) {
  if (typeof raw === "string") {
    const verdict = normalizeVerdict(raw);
    return ReviewDecisionSchema.parse(
      normalizeDecision({
        verdict,
        severity: normalizeSeverity(verdict === "approve" ? "low" : "high"),
        summary: raw
      })
    );
  }

  return ReviewDecisionSchema.parse(normalizeDecision(raw as Record<string, unknown>));
}
