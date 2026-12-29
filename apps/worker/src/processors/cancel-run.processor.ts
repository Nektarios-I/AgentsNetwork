import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import { resolveIntegrationConfiguration } from "@acp/config-loader";
import type { AdapterRunRecordStore, RunProjectionStore } from "@acp/persistence";
import type { CancelRunJobData } from "@acp/worker-queues";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";
import { stop_cancelled_worker } from "../integration/run-control.ts";

/** The run is already cancelled; this stops the provider's work. */
export async function processCancelRun(
  job: Job<CancelRunJobData>,
  runProjectionStore: RunProjectionStore,
  adapterRunRecordStore: AdapterRunRecordStore,
  _redis: RedisClient
): Promise<{ runId: string; status: string }> {
  const { runId } = job.data;
  const projection = await runProjectionStore.findByRunId(runId);
  if (!projection?.adapterRunId) {
    // If a submission is under way, the run-task job stops it as soon as it has an id.
    return { runId, status: "nothing_to_stop" };
  }

  const { adapter } = await resolveWorkerAdapter(projection.run.adapterId, resolveIntegrationConfiguration(), {
    adapterRunRecordStore
  });
  await stop_cancelled_worker(runProjectionStore, adapter, runId);
  return { runId, status: "stop_requested" };
}
