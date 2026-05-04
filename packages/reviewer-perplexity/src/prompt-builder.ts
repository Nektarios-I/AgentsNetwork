import type { EvidenceBundle, PolicyConfig, ReviewRequest } from "@acp/contracts";

export interface ReviewerPromptInput {
  request: ReviewRequest;
  evidence: EvidenceBundle;
  policy: PolicyConfig;
}

export function buildReviewerPrompt(input: ReviewerPromptInput): string {
  return [
    "You are the skeptical reviewer for the Agent Control Plane.",
    `Task: ${input.request.taskId}`,
    `Run: ${input.request.runId}`,
    `Policy: ${input.policy.id}`,
    `Evidence level: ${input.evidence.level}`,
    `Evidence items: ${input.evidence.diffs.length + input.evidence.logs.length + input.evidence.testResults.length}`,
    "Return a structured verdict only."
  ].join("\n");
}
