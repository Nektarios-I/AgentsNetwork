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
      const place = finding.file ? `${finding.file}${finding.line ? `:${finding.line}` : ""}: ` : "";
      lines.push(`- [${finding.classification}] ${place}${finding.summary}`);
      if (finding.recommendation) {
        lines.push(`  Suggested fix: ${finding.recommendation}`);
      }
    }
    lines.push("");
  } else if (decision.blockingIssues.length > 0) {
    lines.push("### Blocking issues");
    for (const issue of decision.blockingIssues) {
      lines.push(`- ${issue}`);
    }
    lines.push("");
  }

  const other_actions = decision.recommendedActions.filter(
    (action) => !findings.some((finding) => finding.recommendation === action)
  );
  if (other_actions.length > 0) {
    lines.push("### Recommended actions");
    for (const action of other_actions) {
      lines.push(`- ${action}`);
    }
  }

  lines.push("", "Do not repeat unchanged context; address only the actionable findings above.");

  return lines.join("\n").trim();
}
