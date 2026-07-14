import type { EvidenceLevel, Event, Run } from "@acp/contracts";

// Avoid depending on ioredis types at the package boundary to keep this
// package lightweight for tests and consumers. Use a minimal Redis-like
// interface for the methods we need.
type Redis = {
  set(key: string, value: string): Promise<void>;
  get(key: string): Promise<string | null | undefined>;
};

export type RunProjectionNextAction = "complete" | "remediate" | "retry" | "escalate" | "cancel";

export interface RunProjection {
  run: Run;
  adapterRunId: string;
  evidenceBundleId: string;
  evidenceLevel: EvidenceLevel;
  nextAction: RunProjectionNextAction;
  workerSummary: string;
  events: Event[];
  updatedAt: string;
}

export class RunProjectionStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async save(projection: RunProjection): Promise<void> {
    await this.redis.set(this.key(projection.run.id), JSON.stringify(projection));
  }

  async findByRunId(runId: string): Promise<RunProjection | undefined> {
    const raw = await this.redis.get(this.key(runId));
    if (!raw) {
      return undefined;
    }

    return JSON.parse(raw) as RunProjection;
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
