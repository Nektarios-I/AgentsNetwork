import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { AgentAdapter, AdapterSubmissionResult, AdapterStatusResult } from "@acp/adapter-sdk";
import type {
  CollaborationSummary,
  Event,
  ExecutionContext,
  ReviewDecision,
  ReviewRequest,
  Run,
  Task
} from "@acp/contracts";
import { resolveIntegrationConfiguration, resolvePolicyConfig } from "@acp/config-loader";
import { buildAdapterEvidenceBundle } from "@acp/evidence";
import {
  buildRemediationInstructions,
  build_approval_record,
  build_compact_review_context,
  build_human_request,
  compute_evidence_hash,
  empty_collaboration_summary,
  evaluate_local_checks,
  orchestrateRun,
  resolve_collaboration_policy,
  transitionRunState,
  update_collaboration_summary,
  type NextAction
} from "@acp/orchestrator";
import {
  ApprovalStore,
  HumanRequestStore,
  type RunProjection,
  type RunProjectionStore,
  type AdapterRunRecordStore
} from "@acp/persistence";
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
    case "await_approval":
      return "awaiting_approval";
    case "await_human":
      return "awaiting_human";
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
    case "await_approval":
      return "approval_requested";
    case "await_human":
      return "human_input_requested";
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
  const approvalStore = new ApprovalStore(redis);
  const humanRequestStore = new HumanRequestStore(redis);

  if (
    existing?.run.state === "awaiting_approval" ||
    existing?.run.state === "awaiting_human"
  ) {
    log.info("run is waiting for human attention; skipping worker execution", {
      state: existing.run.state,
      waiting: existing.run.waiting
    });
    return { runId, status: "waiting_for_human", decision: existing.nextAction };
  }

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
    risk_tier: task.risk_tier,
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
      task,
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
  const collaboration_policy = resolve_collaboration_policy(policy);
  const prior_projection = await runProjectionStore.findByRunId(runId);
  const prior_collaboration: CollaborationSummary =
    prior_projection?.collaboration_summary ?? empty_collaboration_summary();
  const evidence_hash = compute_evidence_hash(evidenceBundle);
  const cycle = run.currentAttempt;
  const cycle_reason =
    run.currentAttempt > 0
      ? ("remediation" as const)
      : prior_projection?.run.metadata?.human_response
        ? ("human_resume" as const)
        : ("initial" as const);

  const local_check = evaluate_local_checks(evidenceBundle);
  let reviewDecision: ReviewDecision;
  let skipped_reviewer = false;

  if (collaboration_policy.skip_reviewer_on_local_failures && !local_check.passed) {
    skipped_reviewer = true;
    reviewDecision = {
      verdict: "request_changes",
      severity: "medium",
      confidence: "high",
      summary: "Local deterministic checks failed before reviewer invocation.",
      reasons: local_check.failures,
      blockingIssues: local_check.failures,
      nonBlockingIssues: [],
      recommendedActions: local_check.failures.map((failure) => `Fix: ${failure}`),
      findings: local_check.failures.map((failure, index) => ({
        id: `local-${index + 1}`,
        classification: "blocker" as const,
        summary: failure,
        evidence_refs: evidenceBundle.references,
        resolved: false
      })),
      needsRemediation: true,
      shouldEscalate: false,
      evidenceReferences: evidenceBundle.references,
      createdAt: new Date().toISOString()
    };
    log.info("skipping reviewer due to local check failures", {
      failureCount: local_check.failures.length
    });
  } else {
    const reviewer = createReviewerFromIntegration(integration.perplexity);
    const compact_context = collaboration_policy.compact_review_context
      ? build_compact_review_context({
          task,
          evidence: evidenceBundle,
          policy,
          collaboration: prior_collaboration
        })
      : undefined;

    const reviewRequest: ReviewRequest = {
      id: `review-${runId}-a${run.currentAttempt}`,
      taskId,
      runId,
      policyProfile: task.policyProfile,
      reviewerProfile: task.reviewerProfile,
      evidenceBundleId: evidenceBundle.id,
      summary: `Review evidence for task ${task.objective} (attempt ${run.currentAttempt})`,
      compact_context,
      collaboration_cycle: cycle,
      createdAt: now
    };

    reviewDecision = await runReview(reviewer, reviewRequest, evidenceBundle, policy, {
      attempt: run.currentAttempt,
      task
    });
  }

  const decision = orchestrateRun(
    task,
    run,
    evidenceBundle,
    reviewDecision,
    policy,
    prior_collaboration
  );

  const collaboration_summary = update_collaboration_summary({
    previous: prior_collaboration,
    cycle,
    reason: skipped_reviewer
      ? "local_check_failed"
      : decision.non_progress
        ? "non_progress_escalation"
        : decision.nextAction === "remediate"
          ? "reviewer_request_changes"
          : cycle_reason,
    evidence: evidenceBundle,
    evidence_hash,
    decision: reviewDecision,
    local_check,
    task
  });

  log.info("orchestrator decision resolved", {
    nextAction: decision.nextAction,
    rawNextAction: decision.rawNextAction,
    risk_tier: decision.risk_tier,
    autonomy_reason: decision.autonomy_reason,
    attempt: run.currentAttempt
  });

  const projectedState = projectRunState(decision.nextAction);
  const workerSummary = `Adapter ${adapterManifest.id} attempt ${run.currentAttempt} → ${decision.nextAction}.`;

  let waiting: Run["waiting"];
  let attention_ref: string | undefined;

  if (decision.nextAction === "await_approval") {
    const approval = build_approval_record({
      task,
      run_id: runId,
      risk_tier: decision.risk_tier,
      evidence_bundle: evidenceBundle,
      review_decision: reviewDecision,
      reason: decision.autonomy_reason,
      correlation_id: runId
    });
    await approvalStore.save(approval);
    waiting = {
      kind: "approval",
      ref_id: approval.id,
      reason: decision.autonomy_reason
    };
    attention_ref = approval.id;
  }

  if (decision.nextAction === "await_human") {
    const human_request = build_human_request({
      task,
      run_id: runId,
      risk_tier: decision.risk_tier,
      review_decision: reviewDecision,
      reason: decision.autonomy_reason,
      correlation_id: runId
    });
    await humanRequestStore.save(human_request);
    waiting = {
      kind: "human",
      ref_id: human_request.id,
      reason: decision.autonomy_reason
    };
    attention_ref = human_request.id;
  }

  const projectedRun: Run = {
    ...run,
    state: projectedState,
    risk_tier: decision.risk_tier,
    phase:
      decision.nextAction === "await_approval"
        ? "awaiting_approval"
        : decision.nextAction === "await_human"
          ? "awaiting_human"
          : decision.nextAction === "remediate"
            ? "remediation"
            : decision.nextAction === "complete"
              ? "completed"
              : "orchestration",
    actor:
      decision.nextAction === "await_approval" || decision.nextAction === "await_human"
        ? "human"
        : skipped_reviewer
          ? "local_checks"
          : "reviewer",
    cycle,
    waiting,
    updatedAt: new Date().toISOString(),
    metadata: {
      ...run.metadata,
      evidence_hash,
      cycle_reason: collaboration_summary.current_reason,
      findings: decision.findings,
      collaboration_summary,
      workerOutcome: {
        nextAction: decision.nextAction,
        rawNextAction: decision.rawNextAction,
        projectedState,
        workerSummary,
        evidenceBundleId: evidenceBundle.id,
        evidenceLevel: evidenceBundle.level,
        adapterRunId: adapterSubmissionResult.adapterRunId,
        reviewVerdict: reviewDecision.verdict,
        reviewerMode: skipped_reviewer ? "local-checks" : "reviewer",
        githubMode: integration.github.mode,
        cursorMode: integration.cursor.mode,
        attempt: run.currentAttempt,
        risk_tier: decision.risk_tier,
        autonomy_reason: decision.autonomy_reason,
        attention_ref,
        non_progress: decision.non_progress,
        identical_blocking_streak: decision.identical_blocking_streak,
        skipped_reviewer
      }
    }
  };

  const event_time = new Date().toISOString();
  const extra_events: Event[] = [
    {
      id: `event-${runId}-cycle-${cycle}`,
      runId,
      taskId,
      type: "collaboration_cycle_started",
      occurredAt: event_time,
      source: "worker",
      payload: {
        cycle,
        reason: collaboration_summary.current_reason,
        evidence_hash
      }
    }
  ];

  if (skipped_reviewer) {
    extra_events.push({
      id: `event-${runId}-local-checks-${cycle}`,
      runId,
      taskId,
      type: "local_checks_failed",
      occurredAt: event_time,
      source: "worker",
      payload: { failures: local_check.failures }
    });
  }

  if (decision.non_progress) {
    extra_events.push({
      id: `event-${runId}-non-progress-${cycle}`,
      runId,
      taskId,
      type: "non_progress_detected",
      occurredAt: event_time,
      source: "worker",
      payload: {
        fingerprint: decision.blocking_fingerprint,
        streak: decision.identical_blocking_streak
      }
    });
  }

  const syncedEvent: Event = {
    id: `event-${runId}-${decision.nextAction}-a${run.currentAttempt}`,
    runId,
    taskId,
    type: projectEventType(decision.nextAction),
    occurredAt: event_time,
    source: "worker",
    payload: {
      adapterRunId: adapterSubmissionResult.adapterRunId,
      evidenceBundleId: evidenceBundle.id,
      reviewVerdict: reviewDecision.verdict,
      nextAction: decision.nextAction,
      rawNextAction: decision.rawNextAction,
      attempt: run.currentAttempt,
      projectedState,
      workerSummary,
      risk_tier: decision.risk_tier,
      autonomy_reason: decision.autonomy_reason,
      attention_ref,
      findings: decision.findings,
      non_progress: decision.non_progress,
      skipped_reviewer
    }
  };

  const projectionBeforeFinalize = await runProjectionStore.findByRunId(runId);
  const priorEvents = projectionBeforeFinalize?.events ?? [];

  await runProjectionStore.save({
    run: projectedRun,
    task,
    adapterRunId: adapterSubmissionResult.adapterRunId,
    evidenceBundleId: evidenceBundle.id,
    evidenceLevel: evidenceBundle.level,
    nextAction: decision.nextAction,
    workerSummary,
    last_review_verdict: reviewDecision.verdict,
    collaboration_summary,
    events: [...priorEvents, ...extra_events, syncedEvent],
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
    status:
      decision.nextAction === "await_approval" || decision.nextAction === "await_human"
        ? "waiting_for_human"
        : "orchestration_complete",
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
