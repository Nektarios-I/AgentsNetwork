import type { Job } from "bullmq";
import type { Task, Run, EvidenceBundle, ReviewDecision, PolicyConfig } from "@acp/contracts";
import { orchestrateRun } from "@acp/orchestrator";
import { transitionRunState } from "@acp/orchestrator";
import type { RunTaskJobData } from "@acp/worker-queues";

export async function processRunTask(job: Job<RunTaskJobData>): Promise<{ runId: string; status: string; decision?: unknown }> {
  const { runId, taskId } = job.data;

  console.log(`[run-task-processor] Processing job for runId=${runId}, taskId=${taskId}`);

  // A1.2 queue payload is ids-only; the processor creates local placeholder
  // contracts so the orchestrator boundary is exercised without cross-app fetches.

  const task: Task = {
    id: taskId,
    objective: "A1.2 placeholder task",
    targetRepository: { owner: "test", name: "test-repo" },
    workerAdapterId: "copilot-pr",
    policyProfile: "default-review-policy",
    evidenceRequirements: [],
    constraints: [],
    metadata: {}
  };

  const now = new Date().toISOString();

  let run: Run = {
    id: runId,
    taskId,
    adapterId: "copilot-pr",
    state: "queued",
    currentAttempt: 0,
    createdAt: now,
    updatedAt: now,
    metadata: {}
  };

  // Transition: queued -> submitted
  run.state = transitionRunState(run.state, "submitted");
  run.updatedAt = new Date().toISOString();

  // Create placeholder evidence bundle (minimal)
  const evidenceBundle: EvidenceBundle = {
    id: `evidence-${runId}`,
    runId,
    taskId,
    adapterId: "copilot-pr",
    level: "minimal",
    metadata: {},
    diffs: [],
    logs: [],
    testResults: [],
    artifacts: [],
    references: [],
    collectedAt: now,
    completeness: { required: [], present: [], missing: [] }
  };

  // Create placeholder review decision
  const reviewDecision: ReviewDecision = {
    verdict: "insufficient_evidence",
    severity: "none",
    confidence: "low",
    summary: "Placeholder decision - real review not yet invoked",
    needsRemediation: false,
    shouldEscalate: false,
    reasons: ["A1.2 placeholder - evidence not collected yet"],
    blockingIssues: [],
    nonBlockingIssues: [],
    recommendedActions: [],
    evidenceReferences: []
  };

  // Create placeholder policy config
  const policy: PolicyConfig = {
    id: "placeholder-policy",
    review: {
      requireStructuredVerdict: true,
      minEvidenceLevel: "minimal",
      allowApproveWithNotes: true,
      autoApproveMaxSeverity: "none",
      blockOnSeverities: [],
      blockOnVerdicts: []
    },
    actions: {}
  };

  // Call orchestrator
  const decision = orchestrateRun(task, run, evidenceBundle, reviewDecision, policy);

  console.log(`[run-task-processor] Orchestrator decision:`, decision.nextAction);

  return {
    runId,
    status: "orchestration_complete",
    decision: decision.nextAction
  };
}

