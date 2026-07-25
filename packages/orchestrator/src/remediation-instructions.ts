import type { ReviewDecision } from "@acp/contracts";
import { normalize_findings } from "./findings.ts";

export function buildRemediationInstructions(decision: ReviewDecision): string {
  const lines = [
    "## Remediation requested",
    "",
    decision.summary,
    ""
  ];

  const findings = normalize_findings(decision).filter(
    (finding) =>
      finding.classification === "blocker" || finding.classification === "required_change"
  );

  if (findings.length > 0) {
    lines.push("### Actionable findings");
    for (const finding of findings) {
      lines.push(`- [${finding.classification}] ${finding.summary}`);
    }
    lines.push("");
  } else if (decision.blockingIssues.length > 0) {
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

  lines.push("", "Do not repeat unchanged context; address only the actionable findings above.");

  return lines.join("\n").trim();
}
