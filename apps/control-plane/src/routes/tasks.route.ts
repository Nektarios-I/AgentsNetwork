import type { FastifyInstance } from "fastify";
import { TaskSchema, type Event, type Task, type Run } from "@acp/contracts";
import { loadPolicy, PolicyConfigError, type LoadedPolicy } from "@acp/config-loader";
import { validate_task_risk_tier } from "@acp/orchestrator";
import { createRunTaskQueue, type RunTaskJobData } from "@acp/worker-queues";
import type { DependencyContainer } from "../server/dependency-container.ts";
import { ACP_METRICS } from "@acp/observability";

function createRun(task: Task): Run {
  const now = new Date().toISOString();
  return {
    id: `run-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    taskId: task.id,
    adapterId: task.workerAdapterId,
    state: "created",
    currentAttempt: 0,
    risk_tier: task.risk_tier,
    phase: "intake",
    actor: "control-plane",
    cycle: 0,
    createdAt: now,
    updatedAt: now,
    metadata: { policyProfile: task.policyProfile }
  };
}

export function registerTasksRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.post("/tasks", async (request, reply) => {
    const task = TaskSchema.parse(request.body) as Task;
    let loaded_policy: LoadedPolicy;
    try {
      loaded_policy = loadPolicy(task.policyProfile);
    } catch (error) {
      if (error instanceof PolicyConfigError) {
        reply.code(400);
        return { error: error.code, message: error.message };
      }
      throw error;
    }

    const { policy, active: active_policy } = loaded_policy;
    const risk_check = validate_task_risk_tier(task, policy);
    if (!risk_check.ok) {
      reply.code(400);
      return { message: risk_check.reason };
    }

    const normalized_task: Task = {
      ...task,
      risk_tier: risk_check.risk_tier
    };

    const correlationIdHeader = request.headers["x-correlation-id"];
    const correlationId =
      typeof correlationIdHeader === "string" && correlationIdHeader.length > 0
        ? correlationIdHeader
        : `task-${Date.now()}`;

    const requestLogger = dependencies.logger.child({
      component: "tasks-route",
      correlationId
    });

    requestLogger.info("task intake received", {
      taskId: normalized_task.id,
      adapterId: normalized_task.workerAdapterId,
      policy: active_policy,
      risk_tier: normalized_task.risk_tier
    });

    dependencies.taskRepository.save(normalized_task);

    const run = createRun(normalized_task);
    run.state = "validated";
    run.updatedAt = new Date().toISOString();
    run.state = "queued";
    run.updatedAt = new Date().toISOString();
    dependencies.runRepository.save(run);

    const baseOccurredAt = new Date().toISOString();
    const intakeEvents: Event[] = [
      {
        id: `event-${run.id}-task-created`,
        runId: run.id,
        taskId: normalized_task.id,
        type: "task_created",
        occurredAt: baseOccurredAt,
        source: "control-plane",
        payload: { taskId: normalized_task.id, risk_tier: normalized_task.risk_tier }
      },
      {
        id: `event-${run.id}-task-validated`,
        runId: run.id,
        taskId: normalized_task.id,
        type: "task_validated",
        occurredAt: baseOccurredAt,
        source: "control-plane",
        payload: { runId: run.id, policy: active_policy }
      },
      {
        id: `event-${run.id}-run-queued`,
        runId: run.id,
        taskId: normalized_task.id,
        type: "run_queued",
        occurredAt: baseOccurredAt,
        source: "control-plane",
        payload: { runId: run.id, adapterId: normalized_task.workerAdapterId }
      }
    ];

    for (const event of intakeEvents) {
      dependencies.eventRepository.append(event);
    }

    // Saved first: the worker can take the job at once.
    await dependencies.runProjectionStore.save({
      run,
      task: normalized_task,
      active_policy,
      adapterRunId: "",
      evidenceBundleId: "",
      evidenceLevel: "minimal",
      nextAction: "retry",
      workerSummary: "Run queued by control-plane.",
      events: intakeEvents,
      updatedAt: run.updatedAt
    });

    const runTaskQueue = createRunTaskQueue(dependencies.redis);
    const jobData: RunTaskJobData = {
      taskId: normalized_task.id,
      runId: run.id,
      task: normalized_task
    };
    await runTaskQueue.add("run-task", jobData);

    requestLogger.child({ runId: run.id, taskId: normalized_task.id }).info("task queued", {
      adapterId: normalized_task.workerAdapterId,
      runState: run.state,
      risk_tier: normalized_task.risk_tier
    });

    dependencies.metrics.incrementCounter(ACP_METRICS.tasksSubmitted);

    reply.code(201);
    return {
      taskId: normalized_task.id,
      runId: run.id,
      risk_tier: normalized_task.risk_tier
    };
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
