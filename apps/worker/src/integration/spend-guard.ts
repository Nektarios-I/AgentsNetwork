import type { Redis as RedisClient } from "ioredis";
import type { ResolvedIntegrationConfiguration } from "@acp/config-loader";
import type { AdapterUsage } from "@acp/adapter-sdk";
import type { Run, UsageRecord } from "@acp/contracts";
import { build_usage_record } from "@acp/orchestrator";
import {
  SpendStore,
  UsageStore,
  type RunProjectionStore,
  type SpendReservation
} from "@acp/persistence";
import { advance_run } from "./run-control.ts";

/** The call was not made. The job continues when the next day starts. */
export class DailyLimitError extends Error {
  readonly delay_ms: number;

  constructor(limit_usd: number, spent_usd: number, now = new Date()) {
    const next_day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 1);
    super(
      `The daily spending limit of $${limit_usd.toFixed(2)} leaves no room for the next paid call ` +
        `($${spent_usd.toFixed(2)} spent or reserved today). The run continues tomorrow.`
    );
    this.name = "DailyLimitError";
    this.delay_ms = next_day.getTime() - now.getTime();
  }
}

export async function reserve_spend(redis: RedisClient, amount_usd: number, limit_usd: number): Promise<SpendReservation> {
  const store = new SpendStore(redis);
  const reservation = await store.reserve(amount_usd, limit_usd);
  if (!reservation) {
    throw new DailyLimitError(limit_usd, await store.total());
  }
  return reservation;
}

/** Shows on the run why nothing happens. Its time limit does not run meanwhile. */
export async function note_daily_limit(store: RunProjectionStore, run_id: string, error: DailyLimitError): Promise<void> {
  await advance_run(store, run_id, (current) => ({
    ...current,
    run: { ...current.run, phase: "daily_limit", metadata: { ...current.run.metadata, deadline_at: undefined } },
    workerSummary: error.message
  }));
}

export interface WorkerCall {
  settled?: boolean;
  usage: UsageRecord;
  reservation: SpendReservation;
}

/**
 * Reserves the money for one worker call and records its estimated cost before the call,
 * because the call cannot be undone when recording fails afterwards.
 */
export async function pay_for_worker_call(
  redis: RedisClient,
  integration: ResolvedIntegrationConfiguration,
  run: Run,
  attempt: number
): Promise<WorkerCall> {
  const { dailyUsd, workerCallUsd } = integration.limits;
  const reservation = await reserve_spend(redis, workerCallUsd, dailyUsd);
  const usage = build_usage_record({
    provider: run.adapterId,
    tool: "worker",
    task_id: run.taskId,
    run_id: run.id,
    attempt,
    cycle: attempt,
    snippet: {
      source: "locally_estimated",
      estimation_confidence: "low",
      cost_usd: workerCallUsd,
      notes: "Estimate set by ACP_WORKER_CALL_ESTIMATE_USD."
    }
  });
  await new UsageStore(redis).save(usage);
  return { usage, reservation };
}

/** Replaces the estimate by what the provider reported. Call it once per worker call. */
export async function settle_worker_call(
  redis: RedisClient,
  call: WorkerCall | undefined,
  reported: AdapterUsage | undefined
): Promise<void> {
  if (!call || call.settled || !reported) {
    return;
  }

  const cost_known = reported.cost_usd !== undefined;
  await new UsageStore(redis).save({
    ...call.usage,
    ...reported,
    cost_usd: reported.cost_usd ?? call.usage.cost_usd,
    source: cost_known ? "provider_reported" : "locally_estimated",
    estimation_confidence: cost_known ? "high" : "low",
    notes: cost_known ? undefined : "Tokens reported by the provider; the cost is ACP's estimate."
  });
  if (cost_known) {
    await new SpendStore(redis).settle(call.reservation, reported.cost_usd!);
  }
}

/**
 * Corrects what was reserved for the requests of one review. Requests the provider
 * refused cost nothing; those without a reported cost keep the estimate.
 */
export async function settle_review(
  redis: RedisClient,
  reservations: SpendReservation[],
  cost_usd: number
): Promise<void> {
  const store = new SpendStore(redis);
  for (const [index, reservation] of reservations.entries()) {
    await store.settle(reservation, index === 0 ? cost_usd : 0);
  }
}
