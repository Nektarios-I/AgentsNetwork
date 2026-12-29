import type { FastifyInstance } from "fastify";
import { TaskSchema } from "@acp/contracts";
import { is_local_request, PolicyConfigError } from "@acp/config-loader";
import { check_task, submit_task, TaskRejectedError, type CheckedTask } from "../lib/submit-task.ts";
import type { DependencyContainer } from "../server/dependency-container.ts";

export function registerTasksRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.post("/tasks", async (request, reply) => {
    const parsed = TaskSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return { message: "The task is not valid.", issues: parsed.error.issues };
    }
    if (parsed.data.acceptance_commands?.length && !is_local_request(request.headers)) {
      reply.code(403);
      return { message: "Tasks with commands are accepted only from this machine." };
    }

    let checked: CheckedTask;
    try {
      checked = check_task(parsed.data);
    } catch (error) {
      if (error instanceof PolicyConfigError || error instanceof TaskRejectedError) {
        reply.code(400);
        return { error: error instanceof PolicyConfigError ? error.code : undefined, message: error.message };
      }
      throw error;
    }

    const { task } = checked;
    const run = await submit_task(dependencies, checked);
    const correlation_id = request.headers["x-correlation-id"];
    dependencies.logger.info("task queued", {
      component: "tasks-route",
      correlationId: typeof correlation_id === "string" && correlation_id ? correlation_id : run.id,
      runId: run.id,
      taskId: task.id,
      adapterId: task.workerAdapterId,
      policy: checked.active_policy,
      risk_tier: task.risk_tier
    });

    reply.code(201);
    return { taskId: task.id, runId: run.id, risk_tier: task.risk_tier };
  });

  app.get<{ Params: { taskId: string } }>("/tasks/:taskId", async (request, reply) => {
    let task = dependencies.taskRepository.findById(request.params.taskId);
    if (!task) {
      const recent = await dependencies.runProjectionStore.listRecent(100);
      for (const summary of recent) {
        if (summary.taskId !== request.params.taskId) {
          continue;
        }
        const projection = await dependencies.runProjectionStore.findByRunId(summary.id);
        if (projection?.task) {
          task = projection.task;
          dependencies.taskRepository.save(task);
          break;
        }
      }
    }

    if (!task) {
      reply.code(404);
      return { message: "Task not found." };
    }

    return task;
  });
}
