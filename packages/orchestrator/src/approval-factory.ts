import { createHash } from "node:crypto";
import type {
  ApprovalRecord,
  EvidenceBundle,
  HumanAnswerEffect,
  HumanRequest,
  HumanRequestOption,
  HumanRequestTopic,
  ReviewDecision,
  RiskTier,
  Task
} from "@acp/contracts";
import { compute_question_fingerprint } from "./human-answers.ts";

/** Of the content only: the same change with the same test results gives the same hash in every cycle. */
export function compute_evidence_hash(evidence_bundle: EvidenceBundle): string {
  const material = JSON.stringify({
    level: evidence_bundle.level,
    references: evidence_bundle.references,
    diffs: evidence_bundle.diffs,
    checks: evidence_bundle.checks?.map(({ command, status, exit_code }) => ({ command, status, exit_code })),
    completeness: evidence_bundle.completeness
  });
  return createHash("sha256").update(material).digest("hex");
}

export function build_approval_record(input: {
  task: Task;
  run_id: string;
  risk_tier: RiskTier;
  evidence_bundle: EvidenceBundle;
  review_decision: ReviewDecision;
  reason?: string;
  correlation_id?: string;
  expires_at?: string;
}): ApprovalRecord {
  const now = new Date().toISOString();
  const evidence_hash = compute_evidence_hash(input.evidence_bundle);

  return {
    id: `approval-${input.run_id}-${Date.now()}`,
    task_id: input.task.id,
    run_id: input.run_id,
    correlation_id: input.correlation_id,
    risk_tier: input.risk_tier,
    action_proposal: {
      action_type: "complete_run",
      summary: `Complete run after reviewer verdict "${input.review_decision.verdict}"`,
      details: {
        objective: input.task.objective,
        reason: input.reason
      }
    },
    evidence_bundle_id: input.evidence_bundle.id,
    evidence_hash,
    reviewer_verdict: input.review_decision.verdict,
    reviewer_severity: input.review_decision.severity,
    reviewer_rationale: input.review_decision.summary,
    requested_human_action:
      input.reason ??
      "Review the evidence and approve, reject, or request changes.",
    status: "pending",
    created_at: now,
    expires_at: input.expires_at,
    audit_history: [
      {
        at: now,
        actor: "orchestrator",
        action: "created",
        detail: { risk_tier: input.risk_tier }
      }
    ]
  };
}

const CANCEL_OPTION: HumanRequestOption = { id: "cancel", label: "Cancel the run", effect: "cancel" };

function build_options(topic: HumanRequestTopic, recommended_actions: string[],
  continue_effect: HumanAnswerEffect = "continue"
): HumanRequestOption[] {
  if (topic === "duplicate") {
    return [{ id: "continue", label: "Run it anyway", effect: "continue" }, CANCEL_OPTION];
  }
  if (topic === "budget") {
    return [{ id: "continue", label: "Allow the same budget again and go on", effect: continue_effect }, CANCEL_OPTION];
  }

  return [
    ...recommended_actions.map((action, index): HumanRequestOption => ({
      id: `opt-${index + 1}`,
      label: action,
      effect: "revise"
    })),
    { id: "revise", label: "Send my answer to the worker and try again", effect: "revise" },
    { id: "continue", label: "Test and review again without new work", effect: "continue" },
    CANCEL_OPTION
  ];
}

export function build_human_request(input: {
  task: Task;
  run_id: string;
  risk_tier: RiskTier;
  review_decision: ReviewDecision;
  reason?: string;
  kind?: "clarification" | "manual_action";
  topic?: HumanRequestTopic;
  /** With topic "budget": whether going on means a fix or only a review. */
  continue_effect?: HumanAnswerEffect;
  correlation_id?: string;
  deadline?: string;
}): HumanRequest {
  const now = new Date().toISOString();
  const kind = input.kind ?? "clarification";
  const topic = input.topic ?? "review";

  return {
    id: `human-${input.run_id}-${Date.now()}`,
    task_id: input.task.id,
    run_id: input.run_id,
    correlation_id: input.correlation_id,
    kind,
    topic,
    fingerprint: compute_question_fingerprint(topic, input.reason, input.review_decision.summary),
    risk_tier: input.risk_tier,
    question:
      kind === "clarification"
        ? input.review_decision.summary
        : undefined,
    instructions:
      kind === "manual_action"
        ? input.review_decision.recommendedActions.join("\n") || input.review_decision.summary
        : undefined,
    context_summary: [
      input.reason,
      input.review_decision.summary,
      ...input.review_decision.blockingIssues.map((issue) => `blocking: ${issue}`)
    ]
      .filter(Boolean)
      .join(" | "),
    options: build_options(topic, input.review_decision.recommendedActions, input.continue_effect),
    recommendation: input.review_decision.recommendedActions[0],
    consequences: "The run remains paused until you answer, defer, reject, or complete the manual action.",
    required_input_format:
      kind === "manual_action"
        ? "Provide completion_attestation and optional secret_ref. Do not send secret values."
        : "Select an option id and/or provide answer_text. Text alone is sent to the worker as a new instruction.",
    deadline: input.deadline,
    status: "open",
    created_at: now
  };
}
