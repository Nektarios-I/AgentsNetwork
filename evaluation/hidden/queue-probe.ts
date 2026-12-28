// Runs in a process of its own, because the setting may be read when the module loads.
import { createRequire } from "node:module";
import * as queues from "../../packages/worker-queues/src/index.ts";

const { Redis } = createRequire(new URL("../../apps/worker/package.json", import.meta.url))("ioredis");
const redis = new Redis(process.env.PROBE_REDIS_URL, { maxRetriesPerRequest: null });
const all = Object.entries({
  "run-task": queues.createRunTaskQueue(redis),
  "review-task": queues.createReviewTaskQueue(redis),
  "sync-events": queues.createSyncEventsQueue(redis),
  remediation: queues.createRemediationQueue(redis),
  "adapter-poll": queues.createAdapterPollQueue(redis),
  "cancel-run": queues.createCancelRunQueue(redis)
});
const result: Record<string, { key: string; left: number }> = {};
for (const [name, queue] of all) {
  if (process.argv[2] === "add") {
    await queue.add(name, { runId: "no-such-run", taskId: "none", source: "probe" } as never);
  }
}
// Jobs that another stack would take are gone within this time; own jobs may take longer.
const end = Date.now() + Number(process.argv[3] ?? 0);
for (const [name, queue] of all) {
  const left = async () => {
    const counts = await queue.getJobCounts("waiting", "active", "prioritized");
    return Object.values(counts).reduce((sum, count) => sum + count, 0);
  };
  while (Date.now() < end && (await left()) > 0) {
    await new Promise((done) => setTimeout(done, 250));
  }
  result[name] = { key: queue.toKey(""), left: await left() };
}
console.log(JSON.stringify(result));
process.exit(0);
