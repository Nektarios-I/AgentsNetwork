import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { AgentAdapter, AdapterSubmissionResult, AdapterStatusResult } from "@acp/adapter-sdk";
import type { Event, ReviewRequest, Run, Task } from "@acp/contracts";
import type { ExecutionContext } from "@acp/contracts";
import { resolveIntegrationConfiguration, resolvePolicyConfig } from "@acp/config-loader";
import { buildAdapterEvidenceBundle } from "@acp/evidence";
import { buildRemediationInstructions, orchestrateRun } from "@acp/orchestrator";
import type { NextAction } from "@acp/orchestrator";
import { transitionRunState } from "@acp/orchestrator";
import type { RunProjection, RunProjectionStore, AdapterRunRecordStore } from "@acp/persistence";
import { createRemediationQueue, createAdapterPollQueue, type RunTaskJobData } from "@acp/worker-queues";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger, getProcessMetrics, ACP_METRICS } from "@acp/observability";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";
import { createReviewerFromIntegration, runReview } from "../integration/reviewer.ts";
import { shouldDeferForAsyncAdapterCompletion } from "../integration/async-adapter.ts";

function projectRunState(nextAction: NextAction): Run["state"] {
  switch (nextAction) {
    case "complete":
      return "completed";
    case "remediate":
      return "remediation_requested";
    case "retry":
      return "running";
    case "cancel":
      return "cancelled";
    case "escalate":
    default:
      return "escalated";
  }
}

function projectEventType(nextAction: NextAction): Event["type"] {
  switch (nextAction) {
    case "complete":
      return "run_completed";
    case "remediate":
      return "remediation_requested";
    case "retry":
      return "run_started";
    case "cancel":
      return "run_cancelled";
    case "escalate":
    default:
      return "run_escalated";
  }
}

function buildExecutionContext(task: Task, runId: string, adapterId: string): ExecutionContext {
  return {
    taskId: task.id,
    runId,
    adapterId,
    repository: task.targetRepository,
    workingDirectory: "/workspace",
    environment: {
      objective: task.objective,
      policyProfile: task.policyProfile,
      ...(task.instructions ? { instructions: task.instructions } : {})
    },
    evidenceRequirements: task.evidenceRequirements
  };
}

function initializeRun(task: Task, runId: string, existing: RunProjection | undefined, integrationModes: Record<string, string>): Run {
  const now = new Date().toISOString();

  if (existing) {
    return {
      ...existing.run,
      updatedAt: now,
      metadata: {
        ...existing.run.metadata,
        integrationModes
      }
    };
  }

  return {
    id: runId,
    taskId: task.id,
    adapterId: task.workerAdapterId,
    state: "queued",
    currentAttempt: 0,
    createdAt: now,
    updatedAt: now,
    metadata: { integrationModes }
  };
}

async function executeAdapterCycle(
  adapter: AgentAdapter,
  task: Task,
  runId: string,
  adapterId: string,
  existing: RunProjection | undefined
): Promise<{
  submission: AdapterSubmissionResult;
  status: AdapterStatusResult;
  references: string[];
}> {
  const adapterPollCompleted = Boolean(
    (existing?.run.metadata?.adapterPoll as { completedAt?: string } | undefined)?.completedAt
  );

  if (existing?.adapterRunId && (existing.run.currentAttempt > 0 || adapterPollCompleted)) {
    const adapterRunId = existing.adapterRunId;
    return {
      submission: {
        adapterRunId,
        state: "running",
        externalIds: (existing.run.metadata?.adapterSubmissionResult as { externalIds?: Record<string, string> } | undefined)
          ?.externalIds,
        metadata: existing.run.metadata?.adapterSubmissionResult as Record<string, unknown> | undefined,
        isSynchronous: false
      },
      status: await adapter.getStatus(adapterRunId),
      references: await adapter.collectReferences(adapterRunId)
    };
  }

  const submission = await adapter.submitTask(buildExecutionContext(task, runId, adapterId));
  return {
    submission,
    status: await adapter.getStatus(submission.adapterRunId),
    references: await adapter.collectReferences(submission.adapterRunId)
  };
}

export async function processRunTask(
  job: Job<RunTaskJobData>,
  runProjectionStore: RunProjectionStore,
  adapterRunRecordStore: AdapterRunRecordStore,
  redis: RedisClient,
  logger?: StructuredLogger
): Promise<{ runId: string; status: string; decision?: unknown }> {
  const { runId, task } = job.data;
  const taskId = task.id;
  const log =
    logger ??
    createConsoleLogger({
      service: "worker",
      baseContext: {
        component: "run-task-processor",
        jobId: job.id,
        runId,
        taskId,
        correlationId: runId
      }
    });

  try {

  const integration = resolveIntegrationConfiguration();
  const existing = await runProjectionStore.findByRunId(runId);
  const integrationModes = {
    github: integration.github.mode,
    perplexity: integration.perplexity.mode,
    cursor: integration.cursor.mode
  };

  log.info("processing run-task job", {
    githubMode: integration.github.mode,
    perplexityMode: integration.perplexity.mode,
    cursorMode: integration.cursor.mode,
    adapterId: task.workerAdapterId,
    attempt: existing?.run.currentAttempt ?? 0,
    isRerun: Boolean(
      existing?.adapterRunId &&
        (existing.run.currentAttempt > 0 ||
          (existing.run.metadata?.adapterPoll as { completedAt?: string } | undefined)?.completedAt)
    )
  });

  const { adapter, manifest: adapterManifest } = await resolveWorkerAdapter(task.workerAdapterId, integration, {
    adapterRunRecordStore
  });
  const now = new Date().toISOString();

  let run = initializeRun(task, runId, existing, integrationModes);

  if (run.state === "queued") {
    run.state = transitionRunState(run.state, "submitted");
  } else if (run.state === "remediation_requested" || run.state === "running" || run.state === "collecting_evidence") {
    run.state = "running";
  }

  run.updatedAt = now;

  if (!existing) {
    await runProjectionStore.save({
      run,
      adapterRunId: "",
      evidenceBundleId: "",
      evidenceLevel: "minimal",
      nextAction: "retry",
      workerSummary: "Run accepted by worker.",
      events: [],
      updatedAt: now
    });
  }

  const { submission: adapterSubmissionResult, status: adapterStatusResult, references: adapterReferences } =
    await executeAdapterCycle(adapter, task, runId, adapterManifest.id, existing);

  log.info("adapter execution snapshot", {
    adapterRunId: adapterSubmissionResult.adapterRunId,
    state: adapterStatusResult.state,
    attempt: run.currentAttempt
  });

  await adapterRunRecordStore.patch(adapterSubmissionResult.adapterRunId, {
    adapterRunId: adapterSubmissionResult.adapterRunId,
    runId,
    adapterId: task.workerAdapterId,
    owner: task.targetRepository.owner,
    repo: task.targetRepository.name,
    issueNumber: adapterSubmissionResult.externalIds?.github_issue
      ? Number.parseInt(adapterSubmissionResult.externalIds.github_issue, 10)
      : undefined,
    issueUrl: adapterSubmissionResult.externalIds?.github_issue_url
  });

  const isRerunAfterPoll = Boolean(
    existing?.adapterRunId &&
      (existing.run.currentAttempt > 0 ||
        (existing.run.metadata?.adapterPoll as { completedAt?: string } | undefined)?.completedAt)
  );

  if (
    shouldDeferForAsyncAdapterCompletion({
      adapterId: adapterManifest.id,
      integration,
      status: adapterStatusResult,
      isRerun: isRerunAfterPoll
    })
  ) {
    const deferredAt = new Date().toISOString();
    const waitingRun: Run = {
      ...run,
      state: "waiting_for_external_event",
      updatedAt: deferredAt,
      metadata: {
        ...run.metadata,
        adapterSubmissionResult: {
          adapterRunId: adapterSubmissionResult.adapterRunId,
          state: adapterSubmissionResult.state,
          externalIds: adapterSubmissionResult.externalIds,
          initiatedAt: adapterSubmissionResult.metadata?.initiatedAt,
          isSynchronous: adapterSubmissionResult.isSynchronous
        },
        adapterStatusResult,
        adapterReferences
      }
    };

    const waitingEvent: Event = {
      id: `event-${runId}-waiting-for-adapter-${run.currentAttempt}`,
      runId,
      taskId,
      type: "run_waiting_for_external_event",
      occurredAt: deferredAt,
      source: "worker",
      payload: {
        adapterRunId: adapterSubmissionResult.adapterRunId,
        adapterId: adapterManifest.id,
        adapterState: adapterStatusResult.state
      }
    };

    const projectionBeforeDefer = await runProjectionStore.findByRunId(runId);
    await runProjectionStore.save({
      run: waitingRun,
      adapterRunId: adapterSubmissionResult.adapterRunId,
      evidenceBundleId: "",
      evidenceLevel: "minimal",
      nextAction: "retry",
      workerSummary: `Waiting for ${adapterManifest.id} to finish (${adapterStatusResult.state}).`,
      events: [...(projectionBeforeDefer?.events ?? []), waitingEvent],
      updatedAt: deferredAt
    });

    const adapterPollQueue = createAdapterPollQueue(redis);
    await adapterPollQueue.add(
      "adapter-poll",
      {
        runId,
        taskId,
        task,
        adapterRunId: adapterSubmissionResult.adapterRunId,
        adapterId: adapterManifest.id,
        pollAttempt: 1
      },
      {
        jobId: `adapter-poll-${runId}-1`,
        delay: Number.parseInt(process.env.ACP_ADAPTER_POLL_INTERVAL_MS ?? "5000", 10)
      }
    );

    log.info("async adapter completion deferred to adapter-poll queue", {
      adapterRunId: adapterSubmissionResult.adapterRunId,
      adapterState: adapterStatusResult.state
    });

    getProcessMetrics().incrementCounter(ACP_METRICS.adapterPollScheduled);

    return { runId, status: "adapter_poll_scheduled" };
  }

  run.metadata = {
    ...run.metadata,
    adapterSubmissionResult: {
      adapterRunId: adapterSubmissionResult.adapterRunId,
      state: adapterSubmissionResult.state,
      externalIds: adapterSubmissionResult.externalIds,
      initiatedAt: adapterSubmissionResult.metadata?.initiatedAt,
      isSynchronous: adapterSubmissionResult.isSynchronous
    },
    adapterStatusResult,
    adapterReferences
  };

  const evidenceBundle = buildAdapterEvidenceBundle({
    id: `evidence-${runId}-a${run.currentAttempt}`,
    runId,
    taskId,
    adapterId: adapterManifest.id,
    repository: task.targetRepository,
    collectedAt: now,
    submissionResult: adapterSubmissionResult,
    statusResult: adapterStatusResult,
    adapterReferences
  });

  run.metadata = {
    ...run.metadata,
    evidenceBundle: {
      id: evidenceBundle.id,
      level: evidenceBundle.level,
      referenceCount: evidenceBundle.references.length,
      attempt: run.currentAttempt
    }
  };

  const policy = resolvePolicyConfig(task.policyProfile);
  const reviewer = createReviewerFromIntegration(integration.perplexity);

  const reviewRequest: ReviewRequest = {
    id: `review-${runId}-a${run.currentAttempt}`,
    taskId,
    runId,
    policyProfile: task.policyProfile,
    reviewerProfile: task.reviewerProfile,
    evidenceBundleId: evidenceBundle.id,
    summary: `Review evidence for task ${task.objective} (attempt ${run.currentAttempt})`,
    createdAt: now
  };

  const reviewDecision = await runReview(reviewer, reviewRequest, evidenceBundle, policy, {
    attempt: run.currentAttempt,
    task
  });

  const decision = orchestrateRun(task, run, evidenceBundle, reviewDecision, policy);

  log.info("orchestrator decision resolved", {
    nextAction: decision.nextAction,
    rawNextAction: decision.rawNextAction,
    attempt: run.currentAttempt
  });

  const projectedState = projectRunState(decision.nextAction);
  const workerSummary = `Adapter ${adapterManifest.id} attempt ${run.currentAttempt} → ${decision.nextAction}.`;

  const projectedRun: Run = {
    ...run,
    state: projectedState,
    updatedAt: new Date().toISOString(),
    metadata: {
      ...run.metadata,
      workerOutcome: {
        nextAction: decision.nextAction,
        rawNextAction: decision.rawNextAction,
        projectedState,
        workerSummary,
        evidenceBundleId: evidenceBundle.id,
        evidenceLevel: evidenceBundle.level,
        adapterRunId: adapterSubmissionResult.adapterRunId,
        reviewVerdict: reviewDecision.verdict,
        reviewerMode: reviewer.mode,
        githubMode: integration.github.mode,
        cursorMode: integration.cursor.mode,
        attempt: run.currentAttempt
      }
    }
  };

  const syncedEvent: Event = {
    id: `event-${runId}-${decision.nextAction}-a${run.currentAttempt}`,
    runId,
    taskId,
    type: projectEventType(decision.nextAction),
    occurredAt: new Date().toISOString(),
    source: "worker",
    payload: {
      adapterRunId: adapterSubmissionResult.adapterRunId,
      evidenceBundleId: evidenceBundle.id,
      reviewVerdict: reviewDecision.verdict,
      reviewerMode: reviewer.mode,
      nextAction: decision.nextAction,
      rawNextAction: decision.rawNextAction,
      attempt: run.currentAttempt,
      projectedState,
      workerSummary
    }
  };

  const projectionBeforeFinalize = await runProjectionStore.findByRunId(runId);
  const priorEvents = projectionBeforeFinalize?.events ?? [];

  await runProjectionStore.save({
    run: projectedRun,
    adapterRunId: adapterSubmissionResult.adapterRunId,
    evidenceBundleId: evidenceBundle.id,
    evidenceLevel: evidenceBundle.level,
    nextAction: decision.nextAction,
    workerSummary,
    events: [...priorEvents, syncedEvent],
    updatedAt: projectedRun.updatedAt
  });

  if (decision.nextAction === "remediate") {
    const remediationQueue = createRemediationQueue(redis);
    const instructions = buildRemediationInstructions(reviewDecision);

    await remediationQueue.add("remediation", {
      runId,
      taskId,
      task,
      adapterRunId: adapterSubmissionResult.adapterRunId,
      instructions,
      attempt: run.currentAttempt
    });

    log.info("remediation job queued", { adapterRunId: adapterSubmissionResult.adapterRunId });
    getProcessMetrics().incrementCounter(ACP_METRICS.remediationQueued);
    return { runId, status: "remediation_queued", decision: decision.nextAction };
  }

  getProcessMetrics().incrementCounter(ACP_METRICS.runTaskJobs);
  if (decision.nextAction === "complete") {
    getProcessMetrics().incrementCounter(ACP_METRICS.runsCompleted);
  } else if (decision.nextAction === "escalate") {
    getProcessMetrics().incrementCounter(ACP_METRICS.runsEscalated);
  }

  return {
    runId,
    status: "orchestration_complete",
    decision: decision.nextAction
  };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const failedAt = new Date().toISOString();
    const failedProjection = await runProjectionStore.findByRunId(runId);

    log.error("run-task processing failed", { error: message });

    const failedRun: Run = {
      ...(failedProjection?.run ?? {
        id: runId,
        taskId,
        adapterId: task.workerAdapterId,
        currentAttempt: 0,
        createdAt: failedAt
      }),
      state: "failed",
      updatedAt: failedAt,
      metadata: {
        ...(failedProjection?.run.metadata ?? {}),
        workerFailure: {
          message,
          at: failedAt,
          component: "run-task-processor"
        }
      }
    };

    const failureEvent: Event = {
      id: `event-${runId}-failed-${Date.now()}`,
      runId,
      taskId,
      type: "run_failed",
      occurredAt: failedAt,
      source: "worker",
      payload: { message }
    };

    await runProjectionStore.save({
      run: failedRun,
      adapterRunId: failedProjection?.adapterRunId ?? "",
      evidenceBundleId: failedProjection?.evidenceBundleId ?? "",
      evidenceLevel: failedProjection?.evidenceLevel ?? "minimal",
      nextAction: "escalate",
      workerSummary: `Run failed: ${message}`,
      events: [...(failedProjection?.events ?? []), failureEvent],
      updatedAt: failedAt
    });

    getProcessMetrics().incrementCounter(ACP_METRICS.runsFailed);

    throw error;
  }
}
