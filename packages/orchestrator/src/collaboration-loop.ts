import type {
  CollaborationCycleReason,
  CollaborationSummary,
  EvidenceBundle,
  PolicyConfig,
  ReviewDecision,
  Task
} from "@acp/contracts";
import { CollaborationSummarySchema } from "@acp/contracts";
import { blocking_fingerprint, normalize_findings } from "./findings.ts";
import { resolve_collaboration_policy } from "./compact-context.ts";
import type { NextAction } from "./next-action-resolver.ts";

export function empty_collaboration_summary(): CollaborationSummary {
  return CollaborationSummarySchema.parse({});
}

export function detect_non_progress(
  collaboration: CollaborationSummary,
  decision: ReviewDecision,
  policy: PolicyConfig,
  evidence_hash?: string
): { non_progress: boolean; identical_blocking_streak: number; unchanged_cycles: number; fingerprint: string } {
  const collab_policy = resolve_collaboration_policy(policy);
  const fingerprint = blocking_fingerprint(decision);
  const remediate_like =
    decision.needsRemediation ||
    decision.verdict === "request_changes" ||
    decision.verdict === "insufficient_evidence";

  if (!remediate_like) {
    return { non_progress: false, identical_blocking_streak: 0, unchanged_cycles: 0, fingerprint };
  }

  const prior = collaboration.prior_blocking_fingerprints;
  const last = prior[prior.length - 1];
  const streak =
    last && last === fingerprint ? (collaboration.identical_blocking_streak || 1) + 1 : 1;

  // Reviewers word the same problem differently, but the same change stays the same change.
  // The list is emptied when the user answers, like the other counts.
  const earlier = prior.length > 0 ? collaboration.cycles.slice(-prior.length) : [];
  let unchanged_cycles = 0;
  while (evidence_hash && earlier[earlier.length - 1 - unchanged_cycles]?.evidence_hash === evidence_hash) {
    unchanged_cycles += 1;
  }

  return {
    non_progress:
      streak >= collab_policy.max_identical_blocking_cycles ||
      unchanged_cycles + 1 >= collab_policy.max_identical_blocking_cycles,
    identical_blocking_streak: streak,
    unchanged_cycles,
    fingerprint
  };
}

export function apply_non_progress_action(
  next_action: NextAction,
  non_progress: boolean
): NextAction {
  if (!non_progress) {
    return next_action;
  }
  if (next_action === "remediate" || next_action === "retry") {
    return "await_human";
  }
  return next_action;
}

export function update_collaboration_summary(input: {
  previous?: CollaborationSummary;
  cycle: number;
  reason: CollaborationCycleReason;
  evidence?: EvidenceBundle;
  evidence_hash?: string;
  decision?: ReviewDecision;
  local_check?: CollaborationSummary["last_local_check"];
  task?: Task;
}): CollaborationSummary {
  const previous = input.previous ?? empty_collaboration_summary();
  const findings = input.decision ? normalize_findings(input.decision) : previous.unresolved_findings;
  const fingerprint = input.decision ? blocking_fingerprint(input.decision) : undefined;

  let identical_blocking_streak = previous.identical_blocking_streak;
  const prior_blocking_fingerprints = [...previous.prior_blocking_fingerprints];
  if (fingerprint && input.decision) {
    const remediate_like =
      input.decision.needsRemediation ||
      input.decision.verdict === "request_changes" ||
      input.decision.verdict === "insufficient_evidence";
    if (remediate_like) {
      const last = prior_blocking_fingerprints[prior_blocking_fingerprints.length - 1];
      identical_blocking_streak = last === fingerprint ? (previous.identical_blocking_streak || 0) + 1 : 1;
      prior_blocking_fingerprints.push(fingerprint);
    } else {
      identical_blocking_streak = 0;
    }
  }

  const unresolved_findings = findings.filter(
    (finding) =>
      !finding.resolved &&
      finding.classification !== "accepted" &&
      finding.classification !== "optional_improvement"
  );

  const cycle_entry = {
    cycle: input.cycle,
    reason: input.reason,
    started_at: new Date().toISOString(),
    evidence_hash: input.evidence_hash,
    blocking_fingerprint: fingerprint,
    review_verdict: input.decision?.verdict,
    findings,
    notes: input.decision?.summary
  };

  const stable_refs = [
    ...new Set([
      ...previous.stable_context_refs,
      ...(input.evidence?.references ?? []),
      ...(input.evidence ? [`evidence:${input.evidence.id}`] : [])
    ])
  ].slice(0, 40);

  const compact_summary = [
    input.task ? `Objective: ${input.task.objective}` : undefined,
    `Cycle ${input.cycle} (${input.reason})`,
    input.decision ? `Last verdict: ${input.decision.verdict}` : previous.compact_summary,
    unresolved_findings.length > 0
      ? `Unresolved: ${unresolved_findings.map((f) => f.summary).slice(0, 5).join("; ")}`
      : "Unresolved: none"
  ]
    .filter(Boolean)
    .join(" | ");

  return CollaborationSummarySchema.parse({
    current_cycle: input.cycle,
    current_reason: input.reason,
    unresolved_findings,
    accepted_finding_ids: findings
      .filter((finding) => finding.classification === "accepted" || finding.resolved)
      .map((finding) => finding.id),
    prior_blocking_fingerprints: prior_blocking_fingerprints.slice(-20),
    stable_context_refs: stable_refs,
    compact_summary,
    identical_blocking_streak,
    last_local_check: input.local_check ?? previous.last_local_check,
    cycles: [...previous.cycles, cycle_entry].slice(-30)
  });
}
