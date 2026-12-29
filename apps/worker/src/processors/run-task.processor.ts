import { existsSync } from "node:fs";
import type { Job } from "bullmq";
import type { Redis as RedisClient } from "ioredis";
import type { AdapterSubmissionResult, AdapterStatusResult } from "@acp/adapter-sdk";
import type {
  BudgetStatus,
  CollaborationSummary,
  Event,
  ExecutionContext,
  HumanAnswer,
  HumanRequestTopic,
  ReviewDecision,
  ReviewRequest,
  Run,
  Task,
  UsageAggregate
} from "@acp/contracts";
import { is_run_ended } from "@acp/contracts";
import { loadPolicy, resolveIntegrationConfiguration } from "@acp/config-loader";
import {
  apply_budget_action,
  buildRemediationInstructions,
  build_approval_record,
  build_human_request,
  build_review_context,
  build_usage_record,
  compute_evidence_hash,
  compute_task_submit_fingerprint,
  count_reviewer_calls,
  empty_collaboration_summary,
  evaluate_budget,
  evaluate_local_checks,
  format_human_answers,
  measure_context_chars,
  orchestrateRun,
  resolve_collaboration_policy,
  resolve_effective_budget_policy,
  update_collaboration_summary,
  type NextAction
} from "@acp/orchestrator";
import { parsePullRequestUrl } from "@acp/github-integration";
import {
  ApprovalStore,
  EvidenceStore,
  GitHubPullRequestIndex,
  HumanRequestStore,
  ProviderPauseStore,
  UsageStore,
  type RunProjection,
  type RunProjectionStore,
  type SpendReservation,
  type AdapterRunRecordStore
} from "@acp/persistence";
import { createRemediationQueue, createAdapterPollQueue, createRunTaskQueue, type RunTaskJobData } from "@acp/worker-queues";
import type { StructuredLogger } from "@acp/observability";
import { createConsoleLogger, getProcessMetrics, ACP_METRICS } from "@acp/observability";
import { resolveWorkerAdapter } from "../adapters/resolve-adapter.ts";
import { createReviewerFromIntegration, runReview } from "../integration/reviewer.ts";
import { ProviderPausedError, type ReviewOutcome } from "@acp/reviewer-perplexity";
import { isTerminalAdapterStatus, shouldDeferForAsyncAdapterCompletion } from "../integration/async-adapter.ts";
import {
  captureRunBaseline,
  collectRunEvidence,
  is_paid_worker,
  uses_plan,
  resolveRunWorkspace,
  type WorkspaceBaseline
} from "../integration/run-evidence.ts";
import type { RunWorktree } from "@acp/evidence";
import { RunEndedError, advance_run, stop_worker, watch_run_end } from "../integration/run-control.ts";
import { prepare_run_workspace } from "../integration/run-workspace.ts";
import {
  PlanLimitError,
  PostponedError,
  check_plan,
  note_postponed,
  pay_for_worker_call,
  reserve_spend,
  settle_review,
  settle_worker_call,
  type WorkerCall
} from "../integration/spend-guard.ts";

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
    case "await_checks":
      return "waiting_for_external_event";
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
    case "await_checks":
      return "run_waiting_for_external_event";
    case "escalate":
    default:
      return "run_escalated";
  }
}

function buildExecutionContext(
  task: Task,
  runId: string,
  adapterId: string,
  human_answers?: HumanAnswer[],
  workspace_path?: string
): ExecutionContext {
  const answers = format_human_answers(human_answers);
  const rules = [
    task.acceptance_commands?.length &&
      `Your work is accepted only if these commands succeed. They are run for you afterwards:\n${task.acceptance_commands.join("\n")}`,
    task.protected_paths?.length && `Do not change these protected files or folders:\n${task.protected_paths.join("\n")}`
  ];
  const instructions = [task.instructions, ...rules, answers && `Answers from the user:\n${answers}`].filter(Boolean).join("\n\n");

  return {
    taskId: task.id,
    runId,
    adapterId,
    repository: task.targetRepository,
    workingDirectory: "/workspace",
    workspace_path,
    environment: {
      objective: task.objective,
      policyProfile: task.policyProfile,
      ...(instructions ? { instructions } : {}),
      // Read by stub adapters only, to rehearse a failing worker without a provider.
      ...(task.metadata.workerSimulation === "fail" ? { simulate_worker: "fail" } : {})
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

function hasReportedCompletion(projection: RunProjection | undefined): boolean {
  return Boolean((projection?.run.metadata?.adapterPoll as { completedAt?: string } | undefined)?.completedAt);
}

/** Why a delivered job has nothing to do. Jobs can be delivered twice or arrive late. */
function reason_to_skip(projection: RunProjection): string | undefined {
  const { state } = projection.run;
  if (state === "awaiting_approval" || state === "awaiting_human") {
    return "waiting_for_human";
  }
  if (is_run_ended(state)) {
    return "run_already_ended";
  }
  if (state === "remediation_requested") {
    return "waiting_for_fix";
  }
  if (
    state === "waiting_for_external_event" &&
    projection.nextAction !== "await_checks" &&
    !hasReportedCompletion(projection)
  ) {
    return "waiting_for_worker";
  }
  return undefined;
}

/** BullMQ delivers a failed job again until its attempts are used up. */
function will_be_retried({ attemptsMade, opts }: Job<RunTaskJobData>): boolean {
  return (attemptsMade ?? 0) + 1 < (opts?.attempts ?? 1);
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
  const usageStore = new UsageStore(redis);

  const skip = existing && reason_to_skip(existing);
  if (existing && skip) {
    log.info("nothing to do for this job", { reason: skip, state: existing.run.state });
    return { runId, status: skip, decision: existing.nextAction };
  }

  // Before any work is submitted: a missing or invalid policy must stop the run.
  const { policy, active: active_policy } = loadPolicy(task.policyProfile);
  log.info("policy active", { ...active_policy });
  const is_check_reevaluation = existing?.nextAction === "await_checks";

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
    isRerun: Boolean(existing?.adapterRunId)
  });

  const { adapter, manifest: adapterManifest } = await resolveWorkerAdapter(task.workerAdapterId, integration, {
    adapterRunRecordStore
  });
  const now = new Date().toISOString();

  const run = initializeRun(task, runId, existing, integrationModes);
  if (!existing) {
    await runProjectionStore.save({
      run,
      task,
      adapterRunId: "",
      evidenceBundleId: "",
      evidenceLevel: "minimal",
      active_policy,
      nextAction: "retry",
      workerSummary: "Run accepted by worker.",
      events: [],
      updatedAt: now
    });
  }

  // Only what this job sets is written back, so that events arriving meanwhile are kept.
  const own_metadata: Record<string, unknown> = {};
  const note = (values: Record<string, unknown>): void => {
    Object.assign(own_metadata, values);
    run.metadata = { ...run.metadata, ...values };
  };
  const save = async (
    changes: Partial<Omit<RunProjection, "run" | "events">> & { run?: Partial<Run>; events?: Event[] }
  ): Promise<RunProjection> => {
    const updated_at = new Date().toISOString();
    const { run: run_changes, events = [], ...rest } = changes;
    const saved = await advance_run(runProjectionStore, runId, (current) => ({
      ...current,
      ...rest,
      task,
      active_policy,
      run: {
        ...current.run,
        ...run_changes,
        updatedAt: updated_at,
        metadata: { ...current.run.metadata, integrationModes, ...own_metadata }
      },
      events: [...current.events, ...events],
      updatedAt: updated_at
    }));
    Object.assign(run, saved.run);
    return saved;
  };
  const fail = async (reason: string, payload: Record<string, unknown> = {}): Promise<void> => {
    await save({
      run: { state: "failed", phase: "failed", waiting: undefined },
      nextAction: "escalate",
      workerSummary: reason,
      events: [
        {
          id: `event-${runId}-worker-failed-a${run.currentAttempt}-${Date.now()}`,
          runId,
          taskId,
          type: "run_failed",
          occurredAt: new Date().toISOString(),
          source: "worker",
          payload: { message: reason, attempt: run.currentAttempt, ...payload }
        }
      ]
    });
    getProcessMetrics().incrementCounter(ACP_METRICS.runsFailed);
  };

  if (existing && !existing.adapterRunId && existing.run.metadata.submission_started_at) {
    await fail(
      "ACP stopped while it submitted the task, so the worker may or may not have started. " +
        "Check the workspace and the provider, then resume the run to submit it again."
    );
    return { runId, status: "submission_unknown" };
  }

  // The limit does not run while the run waits for someone, so each step sets it if it is missing.
  if (!run.metadata.deadline_at) {
    note({ deadline_at: new Date(Date.now() + integration.limits.runTimeMs).toISOString() });
  }

  const workspace = resolveRunWorkspace(adapterManifest.id, integration);
  const paid_worker = is_paid_worker(workspace);
  let worktree = run.metadata.workspace as RunWorktree | undefined;
  let workspace_baseline = run.metadata.workspace_baseline as WorkspaceBaseline | undefined;
  if (workspace.root && !existing?.adapterRunId && !(worktree && existsSync(worktree.path))) {
    worktree = await prepare_run_workspace(workspace.root, runId, task, integration);
    workspace_baseline = await captureRunBaseline({ ...workspace, root: worktree.path });
    // Saved before the work is submitted: without the baseline the change could not be told apart later.
    note({ workspace: worktree, workspace_baseline });
  }
  await save({});
  const budget_policy = resolve_effective_budget_policy(
    policy,
    task,
    (run.metadata.budget_grants as number | undefined) ?? 0
  );
  const { dailyUsd } = integration.limits;
  const workerCallUsd = uses_plan(adapterManifest.id) ? 0 : integration.limits.workerCallUsd;
  const plan_review = uses_plan(integration.reviewer.provider);
  const reviewCallUsd = plan_review ? 0 : integration.limits.reviewCallUsd;
  const paid_review = integration.reviewer.mode === "live";
  const worker_step = { requests: paid_worker ? 1 : 0, reviewer_calls: 0, cost_usd: paid_worker ? workerCallUsd : 0 };
  const review_step = { requests: 1, reviewer_calls: 1, cost_usd: paid_review ? reviewCallUsd : 0 };
  const measure_budget = async (
    pending?: typeof worker_step,
    context_chars?: number
  ): Promise<{ usage: UsageAggregate; status: BudgetStatus }> => {
    const usage = await usageStore.aggregateByRunId(runId, taskId);
    const reviewer_call_count = count_reviewer_calls(await usageStore.listByRunId(runId));
    return {
      usage,
      status: evaluate_budget({ policy: budget_policy, aggregate: usage, reviewer_call_count, context_chars, pending })
    };
  };
  /** Before any work was submitted. */
  const ask_first = async (topic: HumanRequestTopic, summary: string, reason: string, event: Event): Promise<void> => {
    const human_request = build_human_request({
      task,
      run_id: runId,
      risk_tier: task.risk_tier ?? "medium",
      topic,
      review_decision: {
        verdict: "escalate",
        severity: "medium",
        confidence: "high",
        summary,
        reasons: [reason],
        blockingIssues: [],
        nonBlockingIssues: [],
        recommendedActions: [],
        findings: [],
        needsRemediation: false,
        shouldEscalate: true,
        evidenceReferences: []
      },
      reason,
      correlation_id: runId
    });
    await humanRequestStore.save(human_request);
    note({ deadline_at: undefined });
    await save({
      run: {
        state: "awaiting_human",
        phase: "awaiting_human",
        actor: "human",
        waiting: { kind: "human", ref_id: human_request.id, reason: human_request.context_summary }
      },
      nextAction: "await_human",
      workerSummary: summary,
      events: [event]
    });
  };

  let adapterSubmissionResult: AdapterSubmissionResult;

  if (existing?.adapterRunId) {
    // Work that was already submitted is never submitted again.
    const previous = existing.run.metadata.adapterSubmissionResult as
      | (Record<string, unknown> & { externalIds?: Record<string, string> })
      | undefined;
    adapterSubmissionResult = {
      adapterRunId: existing.adapterRunId,
      state: "running",
      externalIds: previous?.externalIds,
      metadata: previous,
      isSynchronous: false
    };
  } else {
    if (
      budget_policy.enabled &&
      budget_policy.dedupe_identical_task_submits &&
      run.currentAttempt === 0 &&
      !run.metadata.duplicate_of_run_id
    ) {
      const fingerprint = compute_task_submit_fingerprint(task);
      const claim = await usageStore.claimSubmitFingerprint(fingerprint, runId);
      if (!claim.claimed && claim.existing_run_id && claim.existing_run_id !== runId) {
        const { existing_run_id } = claim;
        const other = (await runProjectionStore.findByRunId(existing_run_id))?.run.state;
        if (other && (other === "completed" || !is_run_ended(other))) {
          log.info("duplicate task submit fingerprint detected", { fingerprint, existing_run_id });
          note({ duplicate_of_run_id: existing_run_id, submit_fingerprint: fingerprint });
          await ask_first(
            "duplicate",
            `The same task was already submitted as run ${existing_run_id} (${other}). Run it again?`,
            `Duplicate submit of run ${existing_run_id}`,
            {
              id: `event-${runId}-duplicate-submit`,
              runId,
              taskId,
              type: "duplicate_submit_detected",
              occurredAt: new Date().toISOString(),
              source: "worker",
              payload: { fingerprint, existing_run_id }
            }
          );
          return { runId, status: "waiting_for_human", decision: "await_human" };
        }
        // The earlier run ended without a result, so trying again is not a duplicate.
        await usageStore.replaceSubmitFingerprint(fingerprint, runId);
      }
    }

    if (paid_worker) {
      const { status: budget_status } = await measure_budget(worker_step);
      if (budget_status.state === "exhausted") {
        const reason = budget_status.pause_reason ?? "The budget does not allow this task to start.";
        const next = apply_budget_action("retry", budget_status, budget_policy);
        const event: Event = {
          id: `event-${runId}-budget-exhausted-start-${Date.now()}`,
          runId,
          taskId,
          type: "budget_exhausted",
          occurredAt: new Date().toISOString(),
          source: "worker",
          payload: { ...budget_status }
        };
        if (next === "await_human") {
          await ask_first("budget", reason, "The run's budget does not allow the worker to start.", event);
          return { runId, status: "waiting_for_human", decision: next };
        }
        await save({
          run: { state: projectRunState(next), phase: "orchestration", actor: "budget-gate" },
          nextAction: next,
          budget_status,
          workerSummary: reason,
          events: [event]
        });
        return { runId, status: "budget_exhausted", decision: next };
      }
      note({ worker_call: await pay_for_worker_call(redis, integration, run, run.currentAttempt) });
    }

    // Saved before the work is submitted: without the time a repeated job could submit it again.
    note({ submission_started_at: now });
    await save({ run: { state: "submitted" }, nextAction: "retry", workerSummary: "Submitting the task to the worker." });
    const submission = await adapter.submitTask(
      buildExecutionContext(task, runId, adapterManifest.id, existing?.human_answers, worktree?.path)
    );
    adapterSubmissionResult = submission;
    note({
      adapterSubmissionResult: {
        adapterRunId: submission.adapterRunId,
        state: submission.state,
        externalIds: submission.externalIds,
        initiatedAt: submission.metadata?.initiatedAt,
        isSynchronous: submission.isSynchronous
      }
    });

    // The id is kept even when the run was cancelled meanwhile: the work must then be stopped.
    const recorded = await runProjectionStore.update(runId, (current) => ({
      ...current,
      adapterRunId: submission.adapterRunId,
      run: {
        ...current.run,
        state: is_run_ended(current.run.state) ? current.run.state : "running",
        metadata: { ...current.run.metadata, ...own_metadata }
      }
    }));
    if (recorded && is_run_ended(recorded.run.state)) {
      await stop_worker(runProjectionStore, adapter, runId);
      throw new RunEndedError(runId);
    }
  }

  // A result that was already reported is final; asking again could return an older state.
  const reported = hasReportedCompletion(existing)
    ? (existing?.run.metadata.adapterStatusResult as AdapterStatusResult | undefined)
    : undefined;
  const adapterStatusResult = reported ?? (await adapter.getStatus(adapterSubmissionResult.adapterRunId));
  const worker_call = run.metadata.worker_call as WorkerCall | undefined;
  if (worker_call && !worker_call.settled && isTerminalAdapterStatus(adapterStatusResult.state)) {
    const submitted_usage = adapterSubmissionResult.usage;
    await settle_worker_call(
      redis,
      worker_call,
      adapterStatusResult.usage ?? (submitted_usage?.source === "provider_reported" ? submitted_usage : undefined)
    );
    note({ worker_call: { ...worker_call, settled: true } });
  }
  note({ adapterStatusResult });
  await save({});
  const adapterReferences = await adapter.collectReferences(adapterSubmissionResult.adapterRunId);
  note({ adapterReferences });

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

  const pull_request_index = new GitHubPullRequestIndex(redis);
  for (const reference of adapterReferences) {
    const pull_request = parsePullRequestUrl(reference);
    if (pull_request) {
      await pull_request_index.link(pull_request, runId);
    }
  }

  if (
    shouldDeferForAsyncAdapterCompletion({
      adapterId: adapterManifest.id,
      integration,
      status: adapterStatusResult,
      isRerun: is_check_reevaluation || hasReportedCompletion(existing)
    })
  ) {
    await save({
      run: { state: "waiting_for_external_event" },
      nextAction: "retry",
      workerSummary: `Waiting for ${adapterManifest.id} to finish (${adapterStatusResult.state}).`,
      events: [
        {
          id: `event-${runId}-waiting-for-adapter-${run.currentAttempt}`,
          runId,
          taskId,
          type: "run_waiting_for_external_event",
          occurredAt: new Date().toISOString(),
          source: "worker",
          payload: {
            adapterRunId: adapterSubmissionResult.adapterRunId,
            adapterId: adapterManifest.id,
            adapterState: adapterStatusResult.state
          }
        }
      ]
    });

    // No job id: BullMQ would silently drop the job of a resumed run that reuses one.
    await createAdapterPollQueue(redis).add(
      "adapter-poll",
      {
        runId,
        taskId,
        task,
        adapterRunId: adapterSubmissionResult.adapterRunId,
        adapterId: adapterManifest.id,
        pollAttempt: 1
      },
      { delay: Number.parseInt(process.env.ACP_ADAPTER_POLL_INTERVAL_MS ?? "5000", 10) }
    );

    log.info("async adapter completion deferred to adapter-poll queue", {
      adapterRunId: adapterSubmissionResult.adapterRunId,
      adapterState: adapterStatusResult.state
    });

    getProcessMetrics().incrementCounter(ACP_METRICS.adapterPollScheduled);

    return { runId, status: "adapter_poll_scheduled" };
  }

  if (adapterStatusResult.state === "failed" || adapterStatusResult.state === "cancelled") {
    // Nothing to test or review, and no paid review for work that did not succeed.
    const reason = adapterStatusResult.summary ?? `The worker reported "${adapterStatusResult.state}".`;
    await fail(`Worker ${adapterManifest.id} did not succeed: ${reason}`, {
      adapterState: adapterStatusResult.state
    });
    log.warn("worker did not succeed; run failed", { adapterState: adapterStatusResult.state });
    return { runId, status: "worker_failed" };
  }

  await save({
    run: { state: "collecting_evidence", waiting: undefined },
    workerSummary: "Collecting the change and running the tests."
  });

  const evidenceStore = new EvidenceStore(redis);
  const reviewed_evidence =
    is_check_reevaluation && existing ? await evidenceStore.findById(existing.evidenceBundleId) : undefined;
  const run_end = watch_run_end(runProjectionStore, runId);
  const { evidence: evidenceBundle, reviewed_snapshot } = reviewed_evidence
    ? { evidence: reviewed_evidence, reviewed_snapshot: undefined }
    : await collectRunEvidence({
      run,
      task,
      adapter_id: adapterManifest.id,
      workspace,
      baseline: workspace_baseline,
      integration,
      submission: adapterSubmissionResult,
      status: adapterStatusResult,
      references: adapterReferences,
      signal: run_end.signal
    }).finally(run_end.stop);
  run_end.stop();

  if (reviewed_snapshot) {
    note({ reviewed_snapshot });
  }
  note({
    evidenceBundle: {
      id: evidenceBundle.id,
      level: evidenceBundle.level,
      referenceCount: evidenceBundle.references.length,
      attempt: run.currentAttempt
    }
  });
  // Also the point where a run that was cancelled during the tests stops, before a paid review.
  await save({ run: { state: "review_in_progress" }, workerSummary: "Reviewing the change." });

  const collaboration_policy = resolve_collaboration_policy(policy);
  const prior_collaboration: CollaborationSummary =
    existing?.collaboration_summary ?? empty_collaboration_summary();
  const evidence_hash = compute_evidence_hash(evidenceBundle);
  const cycle = run.currentAttempt;
  const cycle_reason =
    run.currentAttempt > 0
      ? ("remediation" as const)
      : existing?.human_answers?.length
        ? ("human_resume" as const)
        : ("initial" as const);

  const local_check = evaluate_local_checks(evidenceBundle);
  let reviewDecision: ReviewDecision;
  let skipped_reviewer = false;
  let budget_blocked_reviewer = false;
  let budget_blocked_fix = false;

  const pre_review_budget = (
    await measure_budget(
      review_step,
      measure_context_chars([...evidenceBundle.logs, ...evidenceBundle.diffs, ...evidenceBundle.testResults])
    )
  ).status;

  if (is_check_reevaluation && existing?.last_review?.evidence_hash === evidence_hash) {
    reviewDecision = existing.last_review.decision;
    log.info("reusing the stored review; only the GitHub checks changed");
  } else if (collaboration_policy.skip_reviewer_on_local_failures && !local_check.passed) {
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
  } else if (pre_review_budget.state === "exhausted") {
    budget_blocked_reviewer = true;
    skipped_reviewer = true;
    reviewDecision = {
      verdict: "escalate",
      severity: "high",
      confidence: "high",
      summary: pre_review_budget.pause_reason ?? "Budget exhausted before reviewer call.",
      reasons: pre_review_budget.reasons,
      blockingIssues: pre_review_budget.reasons,
      nonBlockingIssues: [],
      recommendedActions: ["Raise budget", "Cancel run", "Continue with reduced scope"],
      findings: pre_review_budget.reasons.map((reason, index) => ({
        id: `budget-${index + 1}`,
        classification: "question_for_human" as const,
        summary: reason,
        evidence_refs: [],
        resolved: false
      })),
      needsRemediation: false,
      shouldEscalate: true,
      evidenceReferences: evidenceBundle.references,
      createdAt: new Date().toISOString()
    };
    log.info("skipping reviewer due to budget exhaustion", {
      active_limit: pre_review_budget.active_limit
    });
  } else {
    const reviewer = createReviewerFromIntegration(
      integration,
      worktree && workspace_baseline && reviewed_snapshot
        ? { worktree, baseline: workspace_baseline.snapshot, snapshot: reviewed_snapshot }
        : undefined
    );
    const { text: compact_context, diff_truncated } = build_review_context({
      task,
      evidence: evidenceBundle,
      policy,
      collaboration: prior_collaboration
    });
    evidenceBundle.review_truncated = diff_truncated;

    const reviewRequest: ReviewRequest = {
      id: `review-${runId}-a${run.currentAttempt}`,
      taskId,
      runId,
      policyProfile: task.policyProfile,
      reviewerProfile: task.reviewerProfile,
      evidenceBundleId: evidenceBundle.id,
      summary: `Review evidence for task ${task.objective} (attempt ${run.currentAttempt})`,
      objective: task.objective,
      instructions: task.instructions,
      human_answers: format_human_answers(existing?.human_answers),
      compact_context,
      collaboration_cycle: cycle,
      createdAt: now
    };

    const review_started = Date.now();
    const reservations: SpendReservation[] = [];
    const record_review = async (outcome?: ReviewOutcome): Promise<void> => {
      const request_count = outcome?.request_count ?? (reservations.length || (outcome ? 1 : 0));
      const reported = outcome?.usage;
      const estimate = paid_review ? reviewCallUsd * request_count : undefined;
      // After a timeout the reported cost does not cover every request.
      const cost_known = reported?.cost_usd !== undefined && !outcome?.temporary;
      const cost_usd = cost_known ? reported.cost_usd : estimate && Math.max(estimate, reported?.cost_usd ?? 0);
      await settle_review(redis, reservations, cost_usd ?? 0);
      if (request_count === 0) {
        return;
      }
      await usageStore.save(
        build_usage_record({
          provider: integration.reviewer.provider,
          tool: "reviewer",
          task_id: taskId,
          run_id: runId,
          attempt: run.currentAttempt,
          cycle,
          duration_ms: Date.now() - review_started,
          request_count,
          snippet: {
            ...(reported ?? {
              source: "unavailable" as const,
              estimation_confidence: "none" as const,
              notes: "Reviewer did not return usage."
            }),
            model: reported?.model ?? integration.reviewer.model,
            ...(paid_review && !cost_known
              ? {
                  source: "locally_estimated" as const,
                  estimation_confidence: "low" as const,
                  cost_usd,
                  notes: plan_review
                    ? "Covered by the provider's plan."
                    : "Estimate set by ACP_REVIEW_CALL_ESTIMATE_USD."
                }
              : {})
          }
        })
      );
    };
    let review_outcome: ReviewOutcome;
    try {
      review_outcome = await runReview(reviewer, reviewRequest, evidenceBundle, policy, {
        attempt: run.currentAttempt,
        task,
        missing: integration.reviewer.missing,
        before_request: async () => {
          if (plan_review) {
            await check_plan(redis, integration.reviewer.provider);
          }
          reservations.push(await reserve_spend(redis, reviewCallUsd, plan_review ? -1 : dailyUsd));
        }
      });
    } catch (error) {
      await record_review();
      if (error instanceof ProviderPausedError) {
        await new ProviderPauseStore(redis).pause(integration.reviewer.provider, error.until);
        throw new PlanLimitError(integration.reviewer.provider, error.until, error.message);
      }
      throw error;
    }
    await record_review(review_outcome);
    if (review_outcome.temporary && will_be_retried(job)) {
      throw new Error(review_outcome.decision.summary);
    }
    reviewDecision = review_outcome.decision;
  }

  if (adapterSubmissionResult.usage && !run.metadata.worker_call) {
    const { source } = adapterSubmissionResult.usage;
    await usageStore.save(
      build_usage_record({
        provider: adapterManifest.id,
        tool: "adapter",
        task_id: taskId,
        run_id: runId,
        attempt: run.currentAttempt,
        cycle,
        snippet: {
          ...adapterSubmissionResult.usage,
          estimation_confidence: source === "provider_reported" ? "high" : source === "locally_estimated" ? "low" : "none"
        }
      })
    );
  }
  const measured = await measure_budget();
  const usage_summary = measured.usage;
  let budget_status = budget_blocked_reviewer ? pre_review_budget : measured.status;

  await evidenceStore.save(evidenceBundle);

  // Events, such as GitHub checks, may have arrived during the review.
  await save({});

  let decision = orchestrateRun(
    task,
    run,
    evidenceBundle,
    reviewDecision,
    policy,
    prior_collaboration,
    evidence_hash
  );

  // A fix is only requested when the budget also covers its review.
  if (!budget_blocked_reviewer && (decision.nextAction === "remediate" || decision.nextAction === "retry")) {
    const { status } = await measure_budget({
      requests: worker_step.requests + review_step.requests,
      reviewer_calls: 1,
      cost_usd: worker_step.cost_usd + review_step.cost_usd
    });
    budget_status = status.state === "exhausted" ? status : budget_status;
    budget_blocked_fix = status.state === "exhausted";
  }
  const budget_gated = budget_blocked_reviewer || budget_blocked_fix;
  if (budget_gated) {
    decision = {
      ...decision,
      nextAction: apply_budget_action("retry", budget_status, budget_policy),
      autonomy_reason: budget_status.pause_reason ?? "Budget gate paused the run for human attention."
    };
  }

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
    // M6 reliability: optional expiry deadlines for waiting approvals.
    // Disabled by default to avoid behavior changes unless explicitly configured.
    const approvalExpiresMsRaw =
      process.env.ACP_APPROVAL_EXPIRES_MS ?? process.env.ACP_HUMAN_WAIT_MS ?? "";
    const approvalExpiresMs = Number.parseInt(approvalExpiresMsRaw, 10);
    const expires_at =
      Number.isFinite(approvalExpiresMs) && approvalExpiresMs > 0
        ? new Date(Date.now() + approvalExpiresMs).toISOString()
        : undefined;

    const approval = build_approval_record({
      task,
      run_id: runId,
      risk_tier: decision.risk_tier,
      evidence_bundle: evidenceBundle,
      review_decision: reviewDecision,
      reason: decision.autonomy_reason,
      correlation_id: runId,
      expires_at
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
    // M6 reliability: optional deadline for waiting human requests.
    // Disabled by default to avoid behavior changes unless explicitly configured.
    const humanDeadlineMsRaw =
      process.env.ACP_HUMAN_REQUEST_DEADLINE_MS ?? process.env.ACP_HUMAN_WAIT_MS ?? "";
    const humanDeadlineMs = Number.parseInt(humanDeadlineMsRaw, 10);
    const deadline =
      Number.isFinite(humanDeadlineMs) && humanDeadlineMs > 0
        ? new Date(Date.now() + humanDeadlineMs).toISOString()
        : undefined;
    const human_request = build_human_request({
      task,
      run_id: runId,
      risk_tier: decision.risk_tier,
      review_decision: reviewDecision,
      reason: decision.autonomy_reason,
      correlation_id: runId,
      deadline,
      topic: budget_gated ? "budget" : "review",
      continue_effect: budget_blocked_fix ? "revise" : "continue"
    });
    // Continuing past a budget is asked each time; any other question only once.
    if (
      human_request.topic !== "budget" &&
      existing?.human_answers?.some(({ fingerprint }) => fingerprint === human_request.fingerprint)
    ) {
      await fail(
        `Stopped: the same question came up again although it was already answered: ${reviewDecision.summary}`
      );
      return { runId, status: "question_repeated" };
    }
    await humanRequestStore.save(human_request);
    waiting = {
      kind: "human",
      ref_id: human_request.id,
      reason: decision.autonomy_reason
    };
    attention_ref = human_request.id;
  }

  if (decision.nextAction === "await_checks") {
    waiting = { kind: "checks", ref_id: "github-checks", reason: decision.autonomy_reason };
  }

  const run_changes: Partial<Run> = {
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
              : decision.nextAction === "await_checks"
                ? "awaiting_checks"
                : "orchestration",
    actor:
      decision.nextAction === "await_approval" || decision.nextAction === "await_human"
        ? "human"
        : budget_gated
          ? "budget-gate"
          : skipped_reviewer
            ? "local_checks"
            : "reviewer",
    cycle,
    waiting
  };
  note({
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
      reviewerMode: budget_blocked_reviewer
        ? "budget-gate"
        : skipped_reviewer
          ? "local-checks"
          : "reviewer",
      githubMode: integration.github.mode,
      cursorMode: integration.cursor.mode,
      attempt: run.currentAttempt,
      risk_tier: decision.risk_tier,
      autonomy_reason: decision.autonomy_reason,
      attention_ref,
      non_progress: decision.non_progress,
      identical_blocking_streak: decision.identical_blocking_streak,
      skipped_reviewer,
      budget_blocked_reviewer,
      budget_state: budget_status.state
    }
  });

  if (decision.nextAction !== "remediate") {
    note({ deadline_at: undefined });
  }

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

  if (skipped_reviewer && !budget_blocked_reviewer) {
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

  if (usage_summary.request_count > 0) {
    extra_events.push({
      id: `event-${runId}-usage-${cycle}`,
      runId,
      taskId,
      type: "usage_recorded",
      occurredAt: event_time,
      source: "worker",
      payload: {
        request_count: usage_summary.request_count,
        total_tokens: usage_summary.total_tokens,
        cost_usd: usage_summary.cost_usd,
        has_unavailable: usage_summary.has_unavailable,
        has_estimated: usage_summary.has_estimated
      }
    });
  }

  if (budget_status.enabled && budget_status.state === "warning") {
    extra_events.push({
      id: `event-${runId}-budget-warning-${cycle}`,
      runId,
      taskId,
      type: "budget_warning",
      occurredAt: event_time,
      source: "worker",
      payload: {
        reasons: budget_status.reasons,
        limits: budget_status.limits,
        usage: budget_status.usage
      }
    });
  }

  if (budget_status.enabled && budget_status.state === "exhausted") {
    extra_events.push({
      id: `event-${runId}-budget-exhausted-${cycle}`,
      runId,
      taskId,
      type: "budget_exhausted",
      occurredAt: event_time,
      source: "worker",
      payload: {
        pause_reason: budget_status.pause_reason,
        active_limit: budget_status.active_limit,
        reasons: budget_status.reasons,
        limits: budget_status.limits,
        usage: budget_status.usage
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
      skipped_reviewer,
      budget_blocked_reviewer,
      budget_state: budget_status.state
    }
  };

  await save({
    run: run_changes,
    adapterRunId: adapterSubmissionResult.adapterRunId,
    evidenceBundleId: evidenceBundle.id,
    evidenceLevel: evidenceBundle.level,
    nextAction: decision.nextAction,
    workerSummary,
    last_review_verdict: reviewDecision.verdict,
    last_review: { decision: reviewDecision, evidence_hash },
    collaboration_summary,
    usage_summary,
    budget_status,
    events: [...extra_events, syncedEvent]
  });

  if (decision.nextAction === "remediate") {
    const remediationQueue = createRemediationQueue(redis);
    const instructions = buildRemediationInstructions(reviewDecision, existing?.human_answers);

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
    if (error instanceof RunEndedError) {
      log.info("run ended while this job worked on it; its result was dropped");
      return { runId, status: "run_ended" };
    }

    if (error instanceof PostponedError) {
      await note_postponed(runProjectionStore, runId, error);
      await createRunTaskQueue(redis).add("run-task", job.data, { delay: error.delay_ms });
      log.warn("run postponed", { reason: error.message });
      return { runId, status: error.phase };
    }

    const message = error instanceof Error ? error.message : String(error);
    if (will_be_retried(job) && (await runProjectionStore.findByRunId(runId))?.adapterRunId) {
      // The work exists, so only the steps after it are repeated.
      log.warn("run-task failed; it will be tried again", { error: message });
      throw error;
    }

    const failedAt = new Date().toISOString();
    log.error("run-task processing failed", { error: message });

    const failed = (current: RunProjection | undefined): RunProjection => ({
      ...current,
      task,
      run: {
        ...(current?.run ?? {
          id: runId,
          taskId,
          adapterId: task.workerAdapterId,
          currentAttempt: 0,
          createdAt: failedAt
        }),
        state: "failed",
        updatedAt: failedAt,
        metadata: {
          ...current?.run.metadata,
          workerFailure: { message, at: failedAt, component: "run-task-processor" }
        }
      },
      adapterRunId: current?.adapterRunId ?? "",
      evidenceBundleId: current?.evidenceBundleId ?? "",
      evidenceLevel: current?.evidenceLevel ?? "minimal",
      nextAction: "escalate",
      workerSummary: `Run failed: ${message}`,
      events: [
        ...(current?.events ?? []),
        {
          id: `event-${runId}-failed-${Date.now()}`,
          runId,
          taskId,
          type: "run_failed",
          occurredAt: failedAt,
          source: "worker",
          payload: { message }
        }
      ],
      updatedAt: failedAt
    });

    if (await runProjectionStore.findByRunId(runId)) {
      await runProjectionStore.update(runId, (current) =>
        is_run_ended(current.run.state) ? undefined : failed(current)
      );
    } else {
      await runProjectionStore.save(failed(undefined));
    }

    getProcessMetrics().incrementCounter(ACP_METRICS.runsFailed);

    throw error;
  }
}
