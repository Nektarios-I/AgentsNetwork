import type {
  CollaborationSummary,
  EvidenceBundle,
  PolicyConfig,
  ReviewDecision,
  Task
} from "@acp/contracts";
import { CollaborationPolicySchema } from "@acp/contracts";

export function resolve_collaboration_policy(policy: PolicyConfig) {
  return CollaborationPolicySchema.parse(policy.collaboration ?? {});
}

export function build_compact_review_context(input: {
  task: Task;
  evidence: EvidenceBundle;
  policy: PolicyConfig;
  collaboration?: CollaborationSummary;
  prior_decision?: ReviewDecision;
}): string {
  const collab_policy = resolve_collaboration_policy(input.policy);
  const max_logs = collab_policy.max_log_chars_in_review_prompt;
  const max_diffs = collab_policy.max_diff_chars_in_review_prompt;

  const unresolved =
    input.collaboration?.unresolved_findings.map((finding) => `- [${finding.classification}] ${finding.summary}`) ??
    [];
  const prior_blocking = input.prior_decision?.blockingIssues.map((issue) => `- ${issue}`) ?? [];

  const logs = join_truncated(input.evidence.logs, max_logs);
  const diffs = join_truncated(input.evidence.diffs, max_diffs);
  const tests = join_truncated(input.evidence.testResults, 2000);

  return [
    `## Compact review context (cycle ${input.collaboration?.current_cycle ?? 0})`,
    `Objective: ${input.task.objective}`,
    `Risk tier: ${input.task.risk_tier ?? "medium"}`,
    `Evidence level: ${input.evidence.level}`,
    `Evidence refs: ${input.evidence.references.join(", ") || "(none)"}`,
    input.collaboration?.compact_summary
      ? `Stable summary: ${input.collaboration.compact_summary}`
      : undefined,
    unresolved.length > 0 ? `Unresolved findings:\n${unresolved.join("\n")}` : "Unresolved findings: (none)",
    prior_blocking.length > 0 ? `Prior blocking issues:\n${prior_blocking.join("\n")}` : undefined,
    `## Logs (truncated)\n${logs || "(none)"}`,
    `## Diffs (truncated)\n${diffs || "(none)"}`,
    `## Tests (truncated)\n${tests || "(none)"}`
  ]
    .filter(Boolean)
    .join("\n\n");
}

function join_truncated(parts: string[], max_chars: number): string {
  if (parts.length === 0) {
    return "";
  }
  let remaining = max_chars;
  const out: string[] = [];
  for (const part of parts) {
    if (remaining <= 0) {
      out.push("…[truncated]");
      break;
    }
    if (part.length <= remaining) {
      out.push(part);
      remaining -= part.length + 1;
    } else {
      out.push(`${part.slice(0, remaining)}…[truncated]`);
      remaining = 0;
    }
  }
  return out.join("\n");
}
