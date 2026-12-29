import type { RunDelivery } from "@acp/contracts";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import { SpendStore, type RunProjection } from "@acp/persistence";
import type { DependencyContainer } from "../server/dependency-container.ts";
import { read_queue } from "./task-queue.ts";

const RECENT_RUNS = 500;

export interface CheckInQuestion {
  kind: "human" | "approval";
  id: string;
  text: string;
  options: Array<{ id: string; label: string }>;
}

export interface CheckInItem {
  queue_id?: string;
  run_id?: string;
  objective: string;
  state: string;
  summary: string;
  updated_at: string;
  cost_usd?: number;
  delivery?: RunDelivery;
  question?: CheckInQuestion;
  /** Something the user has to fix; there is nothing to answer. */
  problem?: string;
}

export interface CheckIn {
  since: string;
  needs_me: CheckInItem[];
  finished: CheckInItem[];
  failed: CheckInItem[];
  running: CheckInItem[];
  waiting: CheckInItem[];
  cost: { today_usd: number; daily_limit_usd: number; period_usd: number; has_estimates: boolean; has_unknown: boolean };
}

async function read_question(dependencies: DependencyContainer, projection: RunProjection): Promise<CheckInQuestion | undefined> {
  const { waiting } = projection.run;
  if (waiting?.kind === "approval") {
    const review = projection.last_review?.decision.summary;
    return {
      kind: "approval",
      id: waiting.ref_id,
      text: [waiting.reason, review && `Review: ${review}`].filter(Boolean).join(" ") || "Approve this change?",
      options: [
        { id: "approve", label: "Approve" },
        { id: "request_changes", label: "Ask for changes" },
        { id: "reject", label: "Reject" }
      ]
    };
  }
  if (waiting?.kind === "human") {
    const record = await dependencies.humanRequestStore.findById(waiting.ref_id);
    return {
      kind: "human",
      id: waiting.ref_id,
      text: record?.question ?? record?.instructions ?? record?.context_summary ?? waiting.reason ?? "ACP needs your answer.",
      options: (record?.options ?? []).map(({ id, label }) => ({ id, label }))
    };
  }
  return undefined;
}

/** Everything the user has to know, once or twice a day. */
export async function build_check_in(dependencies: DependencyContainer, hours: number): Promise<CheckIn> {
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const { limits } = resolveIntegrationConfiguration();
  const check_in: CheckIn = {
    since,
    needs_me: [],
    finished: [],
    failed: [],
    running: [],
    waiting: [],
    cost: {
      today_usd: await new SpendStore(dependencies.redis).total(),
      daily_limit_usd: limits.dailyUsd,
      period_usd: 0,
      has_estimates: false,
      has_unknown: false
    }
  };

  const queue = await read_queue(dependencies);
  const queue_ids = new Map(queue.map(({ entry }) => [entry.run_id, entry.id]));

  for (const { entry, status, projection } of queue) {
    const item = { queue_id: entry.id, objective: entry.task.objective, state: status, updated_at: entry.added_at };
    if (status === "waiting") {
      check_in.waiting.push({ ...item, summary: entry.after ? `Waits for ${entry.after}.` : "Waits for its turn." });
    } else if (status === "blocked") {
      const problem = `The task it depends on (${entry.after}) failed or was removed. Resume that one, or remove this one.`;
      check_in.needs_me.push({ ...item, summary: problem, problem });
    } else if (entry.start_error && !projection) {
      check_in.failed.push({ ...item, summary: entry.start_error });
    }
  }

  for (const run_id of await dependencies.runProjectionStore.listRecentIds(RECENT_RUNS)) {
    const projection = await dependencies.runProjectionStore.findByRunId(run_id);
    if (!projection) {
      continue;
    }
    const { run, task, delivery } = projection;
    const waits = run.state === "awaiting_human" || run.state === "awaiting_approval";
    const problem = delivery?.status === "failed" ? `No pull request was opened: ${delivery.error}` : undefined;
    // Old runs without an end were abandoned; only questions stay until they are answered.
    if (projection.updatedAt < since && !waits && !problem) {
      continue;
    }

    const records = await dependencies.usageStore.listByRunId(run_id);
    for (const record of records.filter(({ recorded_at }) => recorded_at >= since)) {
      check_in.cost.period_usd += record.cost_usd ?? 0;
      check_in.cost.has_estimates ||= record.source === "locally_estimated";
      check_in.cost.has_unknown ||= record.cost_usd === undefined;
    }
    const known = records.filter(({ cost_usd }) => cost_usd !== undefined);
    const item: CheckInItem = {
      queue_id: queue_ids.get(run_id),
      run_id,
      objective: task?.objective ?? run.taskId,
      state: run.state,
      summary: projection.workerSummary,
      updated_at: projection.updatedAt,
      cost_usd: known.length > 0 ? known.reduce((sum, { cost_usd }) => sum + (cost_usd ?? 0), 0) : undefined,
      delivery,
      problem
    };

    if (waits) {
      check_in.needs_me.push({ ...item, question: await read_question(dependencies, projection) });
    } else if (problem) {
      check_in.needs_me.push(item);
    } else if (run.state === "completed") {
      check_in.finished.push({ ...item, summary: projection.last_review?.decision.summary ?? item.summary });
    } else if (run.state === "failed" || run.state === "escalated" || run.state === "cancelled") {
      check_in.failed.push(item);
    } else {
      check_in.running.push(item);
    }
  }
  return check_in;
}
