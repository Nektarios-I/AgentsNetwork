import type {
  ActivePolicy,
  BudgetStatus,
  CollaborationSummary,
  Event,
  EvidenceLevel,
  HumanAnswer,
  NextAction,
  ReviewDecision,
  Run,
  RunCancellation,
  RunDelivery,
  RunState,
  Task,
  UsageAggregate
} from "@acp/contracts";
import { can_change_run_state } from "@acp/contracts";
import { normalize_legacy_projection, summarize_projection } from "./legacy-projection.ts";

type Redis = {
  set(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<string | null | undefined>;
  zadd(key: string, score: number, member: string): Promise<unknown>;
  zrevrange(key: string, start: number, stop: number): Promise<string[]>;
  /** Absent only in the in-memory stand-ins of tests. */
  eval?(script: string, key_count: number, ...args: Array<string | number>): Promise<unknown>;
};

/** Saves only if nobody changed the record since it was read. */
const SAVE_IF_UNCHANGED = `
if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('ZADD', KEYS[2], ARGV[3], ARGV[4])
return 1`;

const MAX_SAVE_ATTEMPTS = 50;

export class RunTransitionError extends Error {
  readonly from: RunState;
  readonly to: RunState;

  constructor(run_id: string, from: RunState, to: RunState) {
    super(`Run ${run_id} cannot change from ${from} -> ${to}.`);
    this.name = "RunTransitionError";
    this.from = from;
    this.to = to;
  }
}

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
  /** Given to every later worker and reviewer cycle. */
  human_answers?: HumanAnswer[];
  cancellation?: RunCancellation;
  delivery?: RunDelivery;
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
    await this.write(projection.run.id, () => projection);
  }

  /**
   * Changes the stored run. `change` gets the current record and may run again when
   * someone else saved in between, so it must not have side effects. It returns
   * undefined to leave the run as it is.
   */
  async update(
    runId: string,
    change: (current: RunProjection) => RunProjection | undefined
  ): Promise<RunProjection | undefined> {
    return this.write(runId, (current) => (current ? change(current) : undefined));
  }

  private async write(
    runId: string,
    change: (current: RunProjection | undefined) => RunProjection | undefined
  ): Promise<RunProjection | undefined> {
    for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt += 1) {
      const raw = (await this.redis.get(this.key(runId))) ?? "";
      const current = raw ? normalize_legacy_projection(JSON.parse(raw) as RunProjection) : undefined;
      const next = change(current);
      if (!next) {
        return undefined;
      }
      if (current && !can_change_run_state(current.run.state, next.run.state)) {
        throw new RunTransitionError(runId, current.run.state, next.run.state);
      }

      const score = Date.parse(next.updatedAt) || Date.now();
      if (!this.redis.eval) {
        await this.redis.set(this.key(runId), JSON.stringify(next));
        await this.redis.zadd(this.indexKey, score, runId);
        return next;
      }

      const saved = await this.redis.eval(
        SAVE_IF_UNCHANGED, 2, this.key(runId), this.indexKey, raw, JSON.stringify(next), score, runId
      );
      if (saved === 1) {
        return next;
      }
    }
    throw new Error(`Run ${runId} is being changed too often to save.`);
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

  /** Most recently changed first. */
  async listRecentIds(limit: number): Promise<string[]> {
    return this.redis.zrevrange(this.indexKey, 0, limit - 1);
  }

  async appendEvents(
    runId: string,
    events: Event[],
    runPatch?: Partial<Run> & { metadata?: Record<string, unknown> }
  ): Promise<RunProjection | undefined> {
    const now = new Date().toISOString();
    return this.update(runId, (existing) => ({
      ...existing,
      run: {
        ...existing.run,
        ...runPatch,
        metadata: { ...(existing.run.metadata ?? {}), ...(runPatch?.metadata ?? {}) },
        updatedAt: now
      },
      events: [...existing.events, ...events],
      updatedAt: now
    }));
  }

  private key(runId: string): string {
    return `run-projection:${runId}`;
  }
}
