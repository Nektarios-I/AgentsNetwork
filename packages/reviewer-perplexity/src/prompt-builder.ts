import type { EvidenceBundle, PolicyConfig, ReviewRequest } from "@acp/contracts";

export interface ReviewerPromptInput {
  request: ReviewRequest;
  evidence: EvidenceBundle;
  policy: PolicyConfig;
}

export function buildReviewerPrompt(input: ReviewerPromptInput): string {
  const lines = [
    "You are the skeptical reviewer for the Agent Control Plane.",
    `Task: ${input.request.taskId}`,
    `Run: ${input.request.runId}`,
    `Policy: ${input.policy.id}`,
    `Evidence level: ${input.evidence.level}`,
    `Evidence bundle: ${input.evidence.id}`,
    `Evidence refs: ${input.evidence.references.join(", ") || "(none)"}`,
    `Collaboration cycle: ${input.request.collaboration_cycle ?? 0}`,
    "Classify each finding as one of: blocker, required_change, optional_improvement, question_for_human, accepted.",
    "Return a structured verdict only."
  ];

  if (input.request.compact_context) {
    lines.push("", input.request.compact_context);
  } else {
    lines.push(
      `Evidence items: ${input.evidence.diffs.length + input.evidence.logs.length + input.evidence.testResults.length}`
    );
  }

  return lines.join("\n");
}
