import type { ReviewDecision } from "@acp/contracts";

export type NextAction =
  | "complete"
  | "remediate"
  | "retry"
  | "escalate"
  | "cancel";

export function resolveNextAction(decision: ReviewDecision): NextAction {
  if (decision.shouldEscalate || decision.verdict === "escalate") {
    return "escalate";
  }

  if (decision.needsRemediation || decision.verdict === "request_changes") {
    return "remediate";
  }

  if (decision.verdict === "approve" || decision.verdict === "approve_with_notes") {
    return "complete";
  }

  return "retry";
}
