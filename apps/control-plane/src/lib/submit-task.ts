import type { ActivePolicy, Event, Run, Task } from "@acp/contracts";
import { loadPolicy } from "@acp/config-loader";
import { validate_task_risk_tier } from "@acp/orchestrator";
import { ACP_METRICS } from "@acp/observability";
import { createRunTaskQueue } from "@acp/worker-queues";
import type { DependencyContainer } from "../server/dependency-container.ts";

export class TaskRejectedError extends Error {}

export interface CheckedTask {
  task: Task;
  active_policy: ActivePolicy;
}

export function new_run_id(): string {
  return `run-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Throws PolicyConfigError or TaskRejectedError. */
export function check_task(task: Task): CheckedTask {
  const { policy, active } = loadPolicy(task.policyProfile);
  const risk_check = validate_task_risk_tier(task, policy);
  if (!risk_check.ok) {
    throw new TaskRejectedError(risk_check.reason);
  }
  return { task: { ...task, risk_tier: risk_check.risk_tier }, active_policy: active };
}

/** Creates the run and queues its first job. */
export async function submit_task(
  dependencies: DependencyContainer,
  { task, active_policy }: CheckedTask,
  options: { run_id?: string; metadata?: Record<string, unknown> } = {}
): Promise<Run> {
  const now = new Date().toISOString();
  const run: Run = {
    id: options.run_id ?? new_run_id(),
    taskId: task.id,
    adapterId: task.workerAdapterId,
    state: "queued",
    currentAttempt: 0,
    risk_tier: task.risk_tier,
    phase: "intake",
    actor: "control-plane",
    cycle: 0,
    createdAt: now,
    updatedAt: now,
    metadata: { policyProfile: task.policyProfile, ...options.metadata }
  };
  dependencies.taskRepository.save(task);
  dependencies.runRepository.save(run);

  const event = (name: string, type: Event["type"], payload: Event["payload"]): Event => ({
    id: `event-${run.id}-${name}`,
    runId: run.id,
    taskId: task.id,
    type,
    occurredAt: now,
    source: "control-plane",
    payload
  });
  const events = [
    event("task-created", "task_created", { taskId: task.id, risk_tier: task.risk_tier }),
    event("task-validated", "task_validated", { runId: run.id, policy: active_policy }),
    event("run-queued", "run_queued", { runId: run.id, adapterId: task.workerAdapterId })
  ];
  for (const item of events) {
    dependencies.eventRepository.append(item);
  }

  // Saved first: the worker can take the job at once.
  await dependencies.runProjectionStore.save({
    run,
    task,
    active_policy,
    adapterRunId: "",
    evidenceBundleId: "",
    evidenceLevel: "minimal",
    nextAction: "retry",
    workerSummary: "Run queued by control-plane.",
    events,
    updatedAt: now
  });
  await createRunTaskQueue(dependencies.redis).add("run-task", { taskId: task.id, runId: run.id, task });
  dependencies.metrics.incrementCounter(ACP_METRICS.tasksSubmitted);
  return run;
}
