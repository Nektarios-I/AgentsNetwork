import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { QueueAddRequestSchema, type QueueEntry } from "@acp/contracts";
import { is_local_request, PolicyConfigError } from "@acp/config-loader";
import { QueueStore } from "@acp/persistence";
import { build_check_in } from "../lib/check-in.ts";
import { check_task, TaskRejectedError } from "../lib/submit-task.ts";
import { read_queue, with_queue } from "../lib/task-queue.ts";
import type { DependencyContainer } from "../server/dependency-container.ts";

export function registerQueueRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  const store = new QueueStore(dependencies.redis);

  app.post("/queue", async (request, reply) => {
    if (!is_local_request(request.headers)) {
      reply.code(403);
      return { message: "Tasks with commands are accepted only from this machine." };
    }
    const parsed = QueueAddRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return {
        message: parsed.error.issues.map(({ path, message }) => [path.join("."), message].filter(Boolean).join(": ")).join("; ")
      };
    }

    const { owner, repo, ref, adapter, policy, after, ...input } = parsed.data;
    const id = `queue-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    try {
      const { task } = check_task({
        ...input,
        id,
        targetRepository: { owner, name: repo, ref },
        workerAdapterId: adapter,
        policyProfile: policy,
        deliver_as: "pull_request",
        evidenceRequirements: [],
        constraints: [],
        metadata: { source: "queue" },
        createdAt: now
      });
      return await with_queue(async () => {
        if (after && !(await store.list()).some((entry) => entry.id === after)) {
          reply.code(400);
          return { message: `after: there is no queued task "${after}".` };
        }
        const entry: QueueEntry = { id, task, after, added_at: now };
        await store.save(entry);
        reply.code(201);
        return entry;
      });
    } catch (error) {
      if (error instanceof PolicyConfigError || error instanceof TaskRejectedError) {
        reply.code(400);
        return { message: error.message };
      }
      throw error;
    }
  });

  app.get("/queue", async () =>
    (await read_queue(dependencies)).map(({ entry, status, projection }) => ({
      ...entry,
      status,
      delivery: projection?.delivery
    }))
  );

  app.delete<{ Params: { id: string } }>("/queue/:id", (request, reply) =>
    with_queue(async () => {
      const entry = (await store.list()).find(({ id }) => id === request.params.id);
      if (!entry) {
        reply.code(404);
        return { message: "There is no such queued task." };
      }
      if (entry.run_id) {
        reply.code(409);
        return { message: `The task has started. Cancel its run instead: ${entry.run_id}` };
      }
      await store.remove(entry.id);
      return { removed: entry.id };
    })
  );

  /** After the user removed what prevented the pull request. */
  app.post<{ Params: { runId: string } }>("/runs/:runId/deliver", async (request, reply) => {
    if (!is_local_request(request.headers)) {
      reply.code(403);
      return { message: "This is accepted only from this machine." };
    }
    const updated = await dependencies.runProjectionStore.update(request.params.runId, (current) =>
      current.delivery?.status === "failed" || current.delivery?.status === "skipped" ? { ...current, delivery: { status: "pending", attempts: 0 } } : undefined
    );
    if (!updated) {
      reply.code(409);
      return { message: "This run is not waiting for a pull request." };
    }
    return { runId: updated.run.id, delivery: updated.delivery };
  });

  app.get<{ Querystring: { hours?: string } }>("/check-in", async (request) => {
    const hours = Number(request.query.hours);
    return build_check_in(dependencies, hours > 0 ? hours : 24);
  });
}
