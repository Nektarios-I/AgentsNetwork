import { expect } from "vitest";
import { advance_queue } from "../../../apps/control-plane/src/lib/task-queue.ts";
import { sweep_runs } from "../../../apps/worker/src/maintenance.ts";
import { AdapterRunRecordStore } from "../../../packages/persistence/src/index.ts";
import type { Loop } from "./loop-harness.ts";

type Entry = { id: string; status: string; run_id?: string };

export function queue_helpers(get_loop: () => Loop) {
  let count = 0;
  const list = async (): Promise<Entry[]> => get_loop().get("/queue");
  return {
    async add(more: object = {}): Promise<string> {
      const { status, body } = await get_loop().post("/queue", {
        objective: `Queued task ${++count}`,
        acceptance_commands: ["node test.js"],
        owner: "acme",
        repo: "demo",
        risk_tier: "low",
        ...more
      });
      expect(status, JSON.stringify(body)).toBe(201);
      return body.id;
    },
    states: async () => Object.fromEntries((await list()).map(({ id, status }) => [id, status])),
    run_of: async (id: string) => (await list()).find((entry) => entry.id === id)!.run_id!,
    /** One tick of the control plane, all jobs, and one sweep of the worker. */
    async tick(): Promise<void> {
      const loop = get_loop();
      await advance_queue(loop.deps);
      await loop.drain();
      await sweep_runs({
        store: loop.deps.runProjectionStore,
        records: new AdapterRunRecordStore(loop.redis),
        redis: loop.redis,
        logger: loop.deps.logger
      });
    }
  };
}
