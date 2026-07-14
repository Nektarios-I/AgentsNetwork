import type { Job } from "bullmq";
// Import adapter dynamically at runtime to avoid a hard compile-time dependency
// on the adapter package's build output during workspace typechecking.
import type { Event, Task, Run, EvidenceBundle, ReviewDecision, PolicyConfig } from "@acp/contracts";
import type { ExecutionContext } from "@acp/contracts";
import { buildAdapterEvidenceBundle } from "@acp/evidence";
import { orchestrateRun } from "@acp/orchestrator";
import type { NextAction } from "@acp/orchestrator";
import { transitionRunState } from "@acp/orchestrator";
import type { RunProjectionStore } from "@acp/persistence";
import type { RunTaskJobData } from "@acp/worker-queues";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger } from "@acp/observability";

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
  const { runId, taskId } = job.data;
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

  log.info("processing run-task job");

  // A1.3: Queue payload is ids-only; processor constructs ExecutionContext
  // and calls real adapter (not GitHub-integrated yet, but real internal execution).

  const pkgName = ["@acp", "adapter-copilot-pr"].join("/");
  const mod = await import(pkgName as string);
  const CopilotPrAdapter = (mod as any).CopilotPrAdapter as any;
  const adapter = new CopilotPrAdapter();
  const adapterManifest = adapter.manifest();

  const task: Task = {
    id: taskId,
    objective: "A1.3 adapter execution task",
    targetRepository: { owner: "test", name: "test-repo" },
    workerAdapterId: adapterManifest.id,
    policyProfile: "default-review-policy",
    evidenceRequirements: [],
    constraints: [],
    metadata: {}
  };

  const now = new Date().toISOString();

  let run: Run = {
    id: runId,
    taskId,
    adapterId: adapterManifest.id,
    state: "queued",
    currentAttempt: 0,
    createdAt: now,
    updatedAt: now,
    metadata: {}
  };

  // A1.3: Transition queued -> submitted
  run.state = transitionRunState(run.state, "submitted");
  run.updatedAt = new Date().toISOString();

  // A1.3: Build ExecutionContext for adapter
  const executionContext: ExecutionContext = {
    taskId,
    runId,
    adapterId: adapterManifest.id,
    repository: task.targetRepository,
    workingDirectory: "/workspace",
    environment: {},
    evidenceRequirements: task.evidenceRequirements
  };

  // A1.3: Call real adapter through package boundary
  const adapterSubmissionResult = await adapter.submitTask(executionContext);
  const adapterStatusResult = await adapter.getStatus(adapterSubmissionResult.adapterRunId);
  const adapterReferences = await adapter.collectReferences(adapterSubmissionResult.adapterRunId);

  log.info("adapter submission complete", {
    adapterRunId: adapterSubmissionResult.adapterRunId,
    state: adapterSubmissionResult.state,
    isSynchronous: adapterSubmissionResult.isSynchronous
  });
  log.info("adapter status snapshot", {
    state: adapterStatusResult.state,
    summary: adapterStatusResult.summary
  });

  const adapterReference = `adapter:${adapterSubmissionResult.adapterRunId}`;

  // A1.3: Store adapter result in run metadata for future reference
  run.metadata = {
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

  // A1.4: Build evidence bundle from adapter-produced outputs.
  const evidenceBundle: EvidenceBundle = buildAdapterEvidenceBundle({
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

  // A1.4: Create review decision (still placeholder; real reviewer in A1.x+)
  const reviewDecision: ReviewDecision = {
    verdict: "insufficient_evidence",
    severity: "none",
    confidence: "low",
    summary: "Placeholder decision - real review not yet invoked",
    needsRemediation: false,
    shouldEscalate: false,
    reasons: ["A1.4 placeholder - real reviewer not yet invoked"],
    blockingIssues: [],
    nonBlockingIssues: [],
    recommendedActions: [],
    evidenceReferences: [adapterReference, ...adapterReferences]
  };

  // A1.3: Create policy config
  const policy: PolicyConfig = {
    id: "placeholder-policy",
    review: {
      requireStructuredVerdict: true,
      minEvidenceLevel: evidenceBundle.level,
      allowApproveWithNotes: true,
      autoApproveMaxSeverity: "none",
      blockOnSeverities: [],
      blockOnVerdicts: []
    },
    actions: {}
  };

  // Call orchestrator with adapter-informed contracts
  const decision = orchestrateRun(task, run, evidenceBundle, reviewDecision, policy);

  log.info("orchestrator decision resolved", { nextAction: decision.nextAction });

  const projectedState = projectRunState(decision.nextAction);
  const workerSummary = `Adapter ${adapterManifest.id} produced ${adapterSubmissionResult.state} and orchestrator chose ${decision.nextAction}.`;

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
        adapterRunId: adapterSubmissionResult.adapterRunId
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

