import type {
  CollaborationSummary,
  EvidenceBundle,
  PolicyConfig,
  Task
} from "@acp/contracts";
import { CollaborationPolicySchema } from "@acp/contracts";

export function resolve_collaboration_policy(policy: PolicyConfig) {
  return CollaborationPolicySchema.parse(policy.collaboration ?? {});
}

const MAX_TEST_CHARS_IN_REVIEW_PROMPT = 6_000;

export interface ReviewContext {
  text: string;
  /** Part of the diff was left out, so an approval does not cover the whole change. */
  diff_truncated: boolean;
}

export function build_review_context(input: {
  task: Task;
  evidence: EvidenceBundle;
  policy: PolicyConfig;
  collaboration?: CollaborationSummary;
}): ReviewContext {
  const { evidence, collaboration } = input;
  const limits = resolve_collaboration_policy(input.policy);
  const unresolved = collaboration?.unresolved_findings ?? [];
  const checks = evidence.checks?.map(
    (check) => `${check.command}: ${check.status} (exit code ${check.exit_code ?? "none"})\n${check.output}`
  );

  const diffs = join_truncated(evidence.diffs, limits.max_diff_chars_in_review_prompt);
  const tests = join_truncated(checks ?? evidence.testResults, MAX_TEST_CHARS_IN_REVIEW_PROMPT, "end");
  const logs = join_truncated(evidence.logs, limits.max_log_chars_in_review_prompt);

  const text = [
    `## Compact review context (cycle ${collaboration?.current_cycle ?? 0})`,
    `Risk tier: ${input.task.risk_tier ?? "medium"}`,
    `Evidence refs: ${evidence.references.join(", ") || "(none)"}`,
    evidence.collection === "none" ? "The diff could not be collected for this worker." : undefined,
    evidence.changed_files ? `Changed files: ${evidence.changed_files.join(", ") || "(none)"}` : undefined,
    unresolved.length > 0
      ? `Findings from the previous review; check that each is fixed:\n${unresolved.map((finding) => `- [${finding.classification}] ${finding.summary}`).join("\n")}`
      : undefined,
    `## Diff\n${diffs.text || "(empty)"}`,
    `## Tests\n${tests.text || "(none ran)"}`,
    `## Logs\n${logs.text || "(none)"}`
  ]
    .filter(Boolean)
    .join("\n\n");

  return { text, diff_truncated: diffs.truncated || Boolean(evidence.review_truncated) };
}

export function build_compact_review_context(input: Parameters<typeof build_review_context>[0]): string {
  return build_review_context(input).text;
}

function join_truncated(parts: string[], max_chars: number, keep: "start" | "end" = "start") {
  const joined = parts.join("\n");
  if (joined.length <= max_chars) {
    return { text: joined, truncated: false };
  }

  const marker = `[truncated: ${max_chars} of ${joined.length} characters shown]`;
  return {
    text: keep === "start" ? `${joined.slice(0, max_chars)}\n${marker}` : `${marker}\n${joined.slice(-max_chars)}`,
    truncated: true
  };
}
