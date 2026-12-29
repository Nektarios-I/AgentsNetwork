import type { HumanAnswer } from "@acp/contracts";
import { buildRemediationInstructions } from "@acp/orchestrator";
import type { RunProjection } from "@acp/persistence";
import { createRemediationQueue, createRunTaskQueue } from "@acp/worker-queues";
import type { DependencyContainer } from "../server/dependency-container.ts";

/**
 * Records the answer and moves the run on. Both limits that led to a question, fix
 * cycles and repeated findings, count from here again.
 */
export function apply_human_answer(current: RunProjection, answer: HumanAnswer, now: string): RunProjection {
  return {
    ...current,
    run: {
      ...current.run,
      state: answer.effect === "revise" ? "remediation_requested" : "queued",
      waiting: undefined,
      phase: answer.effect === "revise" ? "remediation" : "resumed",
      actor: "human",
      updatedAt: now,
      // The time limit starts again: it does not count the time spent waiting.
      metadata: { ...current.run.metadata, cycles_counted_from: current.run.currentAttempt, deadline_at: undefined }
    },
    nextAction: answer.effect === "revise" ? "remediate" : "retry",
    collaboration_summary: current.collaboration_summary && {
      ...current.collaboration_summary,
      prior_blocking_fingerprints: [],
      identical_blocking_streak: 0
    },
    human_answers: [...(current.human_answers ?? []), answer],
    updatedAt: now
  };
}

/** The job ids make sure that one answer starts one cycle. */
export async function queue_after_answer(
  dependencies: DependencyContainer,
  projection: RunProjection,
  answer: HumanAnswer
): Promise<void> {
  const { run, task, adapterRunId, human_answers, last_review } = projection;
  if (!task) {
    return;
  }

  const ids = { runId: run.id, taskId: task.id, task };
  if (answer.effect === "revise") {
    await createRemediationQueue(dependencies.redis).add(
      "remediation",
      {
        ...ids,
        adapterRunId,
        instructions: buildRemediationInstructions(last_review?.decision, human_answers),
        attempt: run.currentAttempt
      },
      { jobId: `remediation-${answer.request_id}` }
    );
    return;
  }

  await createRunTaskQueue(dependencies.redis).add("run-task", ids, { jobId: `run-task-${answer.request_id}` });
}
