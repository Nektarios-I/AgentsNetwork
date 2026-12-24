import type { ActivePolicy, NextAction, ReviewDecision, CollaborationSummary, EvidenceLevel, Event, Run, Task, UsageAggregate, BudgetStatus } from "@acp/contracts";
import { normalize_legacy_projection, summarize_projection } from "./legacy-projection.ts";

type Redis = {
  set(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<string | null | undefined>;
  zadd(key: string, score: number, member: string): Promise<unknown>;
  zrevrange(key: string, start: number, stop: number): Promise<string[]>;
};

export type RunProjectionNextAction = NextAction;

export interface RunProjection {
  run: Run;
  task?: Task;
  adapterRunId: string;
  evidenceBundleId: string;
  evidenceLevel: EvidenceLevel;
  nextAction: RunProjectionNextAction;
  workerSummary: string;
  last_review_verdict?: string;
  /** Kept so that a run can be re-evaluated on the same evidence without a second paid review. */
  last_review?: { decision: ReviewDecision; evidence_hash: string };
  active_policy?: ActivePolicy;
  collaboration_summary?: CollaborationSummary;
  usage_summary?: UsageAggregate;
  budget_status?: BudgetStatus;
  events: Event[];
  updatedAt: string;
}

export interface RunSummary {
  id: string;
  taskId: string;
  adapterId: string;
  state: Run["state"];
  risk_tier?: Run["risk_tier"];
  phase?: string;
  actor?: string;
  cycle?: number;
  waiting?: Run["waiting"];
  updatedAt: string;
}

export class RunProjectionStore {
  private readonly redis: Redis;
  private readonly indexKey = "run-projection:index";

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async save(projection: RunProjection): Promise<void> {
    await this.redis.set(this.key(projection.run.id), JSON.stringify(projection));
    const score = Date.parse(projection.updatedAt);
    await this.redis.zadd(this.indexKey, Number.isFinite(score) ? score : Date.now(), projection.run.id);
  }

  async findByRunId(runId: string): Promise<RunProjection | undefined> {
    const raw = await this.redis.get(this.key(runId));
    if (!raw) {
      return undefined;
    }

    return normalize_legacy_projection(JSON.parse(raw) as RunProjection);
  }

  async listRecent(limit = 20): Promise<RunSummary[]> {
    const boundedLimit = Math.min(Math.max(limit, 1), 100);
    const runIds = await this.redis.zrevrange(this.indexKey, 0, boundedLimit - 1);
    const summaries: RunSummary[] = [];

    for (const runId of runIds) {
      const projection = await this.findByRunId(runId);
      if (!projection) {
        continue;
      }

      summaries.push(summarize_projection(projection));
    }

    return summaries;
  }

  async appendEvents(
    runId: string,
    events: Event[],
    runPatch?: Partial<Run> & { metadata?: Record<string, unknown> }
  ): Promise<RunProjection | undefined> {
    const existing = await this.findByRunId(runId);
    if (!existing) {
      return undefined;
    }

    const mergedMetadata = {
      ...(existing.run.metadata ?? {}),
      ...(runPatch?.metadata ?? {})
    };

    const updated: RunProjection = {
      ...existing,
      run: {
        ...existing.run,
        ...runPatch,
        metadata: mergedMetadata,
        updatedAt: new Date().toISOString()
      },
      events: [...existing.events, ...events],
      updatedAt: new Date().toISOString()
    };

    await this.save(updated);
    return updated;
  }

  private key(runId: string): string {
    return `run-projection:${runId}`;
  }
}
