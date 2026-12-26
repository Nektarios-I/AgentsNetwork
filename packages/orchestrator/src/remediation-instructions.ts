import type { HumanAnswer, ReviewDecision } from "@acp/contracts";
import { normalize_findings } from "./findings.ts";
import { format_human_answers } from "./human-answers.ts";

export function buildRemediationInstructions(decision?: ReviewDecision, answers: HumanAnswer[] = []): string {
  const lines = [
    "## Remediation requested",
    "",
    decision?.needsRemediation ? decision.summary : "The user answered. Act on the answers below.",
    ""
  ];

  const user_answers = format_human_answers(answers);
  if (user_answers) {
    lines.push("### Answers from the user (these take precedence)", user_answers, "");
  }

  const findings = (decision ? normalize_findings(decision) : []).filter(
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
  } else if (decision && decision.blockingIssues.length > 0) {
    lines.push("### Blocking issues");
    for (const issue of decision.blockingIssues) {
      lines.push(`- ${issue}`);
    }
    lines.push("");
  }

  const other_actions = (decision?.recommendedActions ?? []).filter(
    (action) => !findings.some((finding) => finding.recommendation === action)
  );
  if (other_actions.length > 0) {
    lines.push("### Recommended actions");
    for (const action of other_actions) {
      lines.push(`- ${action}`);
    }
  }

  lines.push("", "Do not repeat unchanged context; address only the actionable findings and answers above.");

  return lines.join("\n").trim();
}
