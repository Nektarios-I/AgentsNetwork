import type { PolicyConfig, ReviewDecision } from "@acp/contracts";

export type NextAction =
  | "complete"
  | "remediate"
  | "retry"
  | "escalate"
  | "cancel"
  | "await_approval"
  | "await_human";

const POLICY_ACTION_MAP: Record<string, NextAction> = {
  complete: "complete",
  remediate: "remediate",
  retry: "retry",
  escalate: "escalate",
  cancel: "cancel",
  await_approval: "await_approval",
  await_human: "await_human",
  collect_more_evidence: "retry",
  human_review: "await_human"
};

function resolvePolicyAction(
  actions: Record<string, string> | undefined,
  key: string,
  fallback: NextAction
): NextAction {
  const configured = actions?.[key];
  if (!configured) {
    return fallback;
  }

  return POLICY_ACTION_MAP[configured] ?? fallback;
}

export function resolveNextAction(decision: ReviewDecision, policy?: PolicyConfig): NextAction {
  const actions = policy?.actions;

  if (decision.shouldEscalate || decision.verdict === "escalate") {
    return resolvePolicyAction(actions, "onEscalate", "await_human");
  }

  if (decision.needsRemediation || decision.verdict === "request_changes") {
    return resolvePolicyAction(actions, "onRequestChanges", "remediate");
  }

  if (decision.verdict === "insufficient_evidence") {
    return resolvePolicyAction(actions, "onInsufficientEvidence", "retry");
  }

  if (decision.verdict === "reject") {
    return resolvePolicyAction(actions, "onReject", "await_human");
  }

  if (decision.verdict === "approve" || decision.verdict === "approve_with_notes") {
    return resolvePolicyAction(actions, "onApprove", "complete");
  }

  return "retry";
}
