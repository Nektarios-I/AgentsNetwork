import type { RiskTier } from "@acp/contracts";
import type { RunProjection, RunSummary } from "./run-projection-store.ts";

/**
 * M6 migration defaults for older Redis projections.
 * Plan §12: missing risk_tier → medium on read.
 */
export function resolve_legacy_risk_tier(
  run_risk_tier: RiskTier | undefined,
  task_risk_tier: RiskTier | undefined
): RiskTier {
  return run_risk_tier ?? task_risk_tier ?? "medium";
}

/**
 * Normalize a loaded projection without rewriting Redis.
 * Callers that need durable backfill can save the result separately.
 */
export function normalize_legacy_projection(projection: RunProjection): RunProjection {
  const risk_tier = resolve_legacy_risk_tier(projection.run.risk_tier, projection.task?.risk_tier);
  if (projection.run.risk_tier === risk_tier) {
    return projection;
  }

  return {
    ...projection,
    run: {
      ...projection.run,
      risk_tier
    }
  };
}

export function summarize_projection(projection: RunProjection): RunSummary {
  const normalized = normalize_legacy_projection(projection);
  return {
    id: normalized.run.id,
    taskId: normalized.run.taskId,
    adapterId: normalized.run.adapterId,
    state: normalized.run.state,
    risk_tier: resolve_legacy_risk_tier(normalized.run.risk_tier, normalized.task?.risk_tier),
    phase: normalized.run.phase,
    actor: normalized.run.actor,
    cycle: normalized.run.cycle ?? normalized.run.currentAttempt,
    waiting: normalized.run.waiting,
    updatedAt: normalized.updatedAt
  };
}
