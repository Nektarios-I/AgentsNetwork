import type { ReviewDecision } from "@acp/contracts";

export function buildRemediationInstructions(decision: ReviewDecision): string {
  const lines = [
    "## Remediation requested",
    "",
    decision.summary,
    ""
  ];

  if (decision.blockingIssues.length > 0) {
    lines.push("### Blocking issues");
    for (const issue of decision.blockingIssues) {
      lines.push(`- ${issue}`);
    }
    lines.push("");
  }

  if (decision.recommendedActions.length > 0) {
    lines.push("### Recommended actions");
    for (const action of decision.recommendedActions) {
      lines.push(`- ${action}`);
    }
  }

  return lines.join("\n").trim();
}
