import type { Job } from "bullmq";
import type { Event, ReviewRequest, Run, Task } from "@acp/contracts";
import type { ExecutionContext } from "@acp/contracts";
import { resolveIntegrationConfiguration, resolvePolicyConfig } from "@acp/config-loader";
import { buildAdapterEvidenceBundle } from "@acp/evidence";
import { orchestrateRun } from "@acp/orchestrator";
import type { NextAction } from "@acp/orchestrator";
import { transitionRunState } from "@acp/orchestrator";
import type { RunProjectionStore } from "@acp/persistence";
import type { RunTaskJobData } from "@acp/worker-queues";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger } from "@acp/observability";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";
import { createReviewerFromIntegration, runReview } from "../integration/reviewer.ts";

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

export async function processRunTask(
  job: Job<RunTaskJobData>,
  runProjectionStore: RunProjectionStore,
  logger?: StructuredLogger
): Promise<{ runId: string; status: string; decision?: unknown }> {
  const { runId, taskId, task: jobTask } = job.data;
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

  const integration = resolveIntegrationConfiguration();
  log.info("processing run-task job", {
    githubMode: integration.github.mode,
    perplexityMode: integration.perplexity.mode,
    adapterId: jobTask.workerAdapterId
  });

  const { adapter, manifest: adapterManifest } = await resolveWorkerAdapter(jobTask.workerAdapterId, integration);
  const task: Task = jobTask;
  const now = new Date().toISOString();

  let run: Run = {
    id: runId,
    taskId,
    adapterId: adapterManifest.id,
    state: "queued",
    currentAttempt: 0,
    createdAt: now,
    updatedAt: now,
    metadata: {
      integrationModes: {
        github: integration.github.mode,
        perplexity: integration.perplexity.mode
      }
    }
  };

  run.state = transitionRunState(run.state, "submitted");
  run.updatedAt = new Date().toISOString();

  const executionContext: ExecutionContext = {
    taskId,
    runId,
    adapterId: adapterManifest.id,
    repository: task.targetRepository,
    workingDirectory: "/workspace",
    environment: {
      objective: task.objective,
      policyProfile: task.policyProfile,
      ...(task.instructions ? { instructions: task.instructions } : {})
    },
    evidenceRequirements: task.evidenceRequirements
  };

  const adapterSubmissionResult = await adapter.submitTask(executionContext);
  const adapterStatusResult = await adapter.getStatus(adapterSubmissionResult.adapterRunId);
  const adapterReferences = await adapter.collectReferences(adapterSubmissionResult.adapterRunId);

  log.info("adapter submission complete", {
    adapterRunId: adapterSubmissionResult.adapterRunId,
    state: adapterSubmissionResult.state,
    isSynchronous: adapterSubmissionResult.isSynchronous,
    mode: integration.github.mode
  });
  log.info("adapter status snapshot", {
    state: adapterStatusResult.state,
    summary: adapterStatusResult.summary
  });

  const adapterReference = `adapter:${adapterSubmissionResult.adapterRunId}`;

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
    id: `evidence-${runId}`,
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
      referenceCount: evidenceBundle.references.length
    }
  };

  const policy = resolvePolicyConfig(task.policyProfile);
  const reviewer = createReviewerFromIntegration(integration.perplexity);

  const reviewRequest: ReviewRequest = {
    id: `review-${runId}`,
    taskId,
    runId,
    policyProfile: task.policyProfile,
    reviewerProfile: task.reviewerProfile,
    evidenceBundleId: evidenceBundle.id,
    summary: `Review evidence for task ${task.objective}`,
    createdAt: new Date().toISOString()
  };

  const reviewDecision = await runReview(reviewer, reviewRequest, evidenceBundle, policy);

  log.info("review decision resolved", {
    reviewerMode: reviewer.mode,
    verdict: reviewDecision.verdict,
    severity: reviewDecision.severity
  });

  const decision = orchestrateRun(task, run, evidenceBundle, reviewDecision, policy);

  log.info("orchestrator decision resolved", { nextAction: decision.nextAction });

  const projectedState = projectRunState(decision.nextAction);
  const workerSummary = `Adapter ${adapterManifest.id} (${integration.github.mode}) + reviewer (${reviewer.mode}) → ${decision.nextAction}.`;

  const projectedRun: Run = {
    ...run,
    state: projectedState,
    updatedAt: new Date().toISOString(),
    metadata: {
      ...run.metadata,
      workerOutcome: {
        nextAction: decision.nextAction,
        projectedState,
        workerSummary,
        evidenceBundleId: evidenceBundle.id,
        evidenceLevel: evidenceBundle.level,
        adapterRunId: adapterSubmissionResult.adapterRunId,
        reviewVerdict: reviewDecision.verdict,
        reviewerMode: reviewer.mode,
        githubMode: integration.github.mode
      }
    }
  };

  const syncedEvent: Event = {
    id: `event-${runId}-${decision.nextAction}`,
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
      githubMode: integration.github.mode,
      nextAction: decision.nextAction,
      projectedState,
      workerSummary
    }
  };

  await runProjectionStore.save({
    run: projectedRun,
    adapterRunId: adapterSubmissionResult.adapterRunId,
    evidenceBundleId: evidenceBundle.id,
    evidenceLevel: evidenceBundle.level,
    nextAction: decision.nextAction,
    workerSummary,
    events: [syncedEvent],
    updatedAt: projectedRun.updatedAt
  });

  return {
    runId,
    status: "orchestration_complete",
    decision: decision.nextAction
  };
}
