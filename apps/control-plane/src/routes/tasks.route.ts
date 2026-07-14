import type { FastifyInstance } from "fastify";
import { TaskSchema, type Event, type Task, type Run } from "@acp/contracts";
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
    createdAt: now,
    updatedAt: now,
    metadata: { policyProfile: task.policyProfile }
  };
}

export function registerTasksRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.post("/tasks", async (request, reply) => {
    const task = TaskSchema.parse(request.body) as Task;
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
      taskId: task.id,
      adapterId: task.workerAdapterId,
      policyProfile: task.policyProfile
    });

    dependencies.taskRepository.save(task);

    // Create a Run in "created" state
    let run = createRun(task);

    // Transition: created -> validated
    run.state = "validated";
    run.updatedAt = new Date().toISOString();

    // Transition: validated -> queued
    run.state = "queued";
    run.updatedAt = new Date().toISOString();

    // Save run
    dependencies.runRepository.save(run);

    const baseOccurredAt = new Date().toISOString();
    const intakeEvents: Event[] = [
      {
        id: `event-${run.id}-task-created`,
        runId: run.id,
        taskId: task.id,
        type: "task_created",
        occurredAt: baseOccurredAt,
        source: "control-plane",
        payload: { taskId: task.id }
      },
      {
        id: `event-${run.id}-task-validated`,
        runId: run.id,
        taskId: task.id,
        type: "task_validated",
        occurredAt: baseOccurredAt,
        source: "control-plane",
        payload: { runId: run.id }
      },
      {
        id: `event-${run.id}-run-queued`,
        runId: run.id,
        taskId: task.id,
        type: "run_queued",
        occurredAt: baseOccurredAt,
        source: "control-plane",
        payload: { runId: run.id, adapterId: task.workerAdapterId }
      }
    ];

    for (const event of intakeEvents) {
      dependencies.eventRepository.append(event);
    }

    // Enqueue job to worker
    const runTaskQueue = createRunTaskQueue(dependencies.redis);
    const jobData: RunTaskJobData = { taskId: task.id, runId: run.id, task };
    await runTaskQueue.add("run-task", jobData);

    await dependencies.runProjectionStore.save({
      run,
      adapterRunId: "",
      evidenceBundleId: "",
      evidenceLevel: "minimal",
      nextAction: "retry",
      workerSummary: "Run queued by control-plane.",
      events: intakeEvents,
      updatedAt: run.updatedAt
    });

    requestLogger.child({ runId: run.id, taskId: task.id }).info("task queued", {
      adapterId: task.workerAdapterId,
      runState: run.state
    });

    dependencies.metrics.incrementCounter(ACP_METRICS.tasksSubmitted);

    reply.code(201);
    return { taskId: task.id, runId: run.id };
  });

  app.get<{ Params: { taskId: string } }>("/tasks/:taskId", async (request, reply) => {
    const task = dependencies.taskRepository.findById(request.params.taskId);
    if (!task) {
      reply.code(404);
      return { message: "Task not found." };
    }

    return task;
  });
}
