import type { AdapterStatusResult, AdapterSubmissionResult } from "@acp/adapter-sdk";
import type { ResolvedIntegrationConfiguration } from "@acp/config-loader";
import type { CheckResult, EvidenceBundle, EvidenceCollection, Run, Task, WorkerState } from "@acp/contracts";
import {
  buildAdapterEvidenceBundle,
  captureWorkspaceSnapshot,
  collectWorkspaceDiff,
  redactSecrets,
  runCheckCommand,
  type CollectedChange
} from "@acp/evidence";

const SCAFFOLD_CONFIG_KEYS = {
  aider: "aider",
  "claude-code": "claudeCode",
  "gemini-cli": "geminiCli",
  continue: "continue"
} as const;

export interface RunWorkspace {
  collection: EvidenceCollection;
  /** Set when the worker edits a folder on this machine. */
  root?: string;
}

export interface WorkspaceBaseline {
  root: string;
  snapshot: string;
}

/** Stub adapters cost nothing. */
export function is_paid_worker(workspace: RunWorkspace): boolean {
  return workspace.collection !== "simulated";
}

/** Workers and reviewers that a subscription covers. They use up a plan, not money. */
export function uses_plan(provider: string): boolean {
  return provider === "claude-code";
}

/** Where a worker's change can be read from. */
export function resolveRunWorkspace(adapter_id: string, integration: ResolvedIntegrationConfiguration): RunWorkspace {
  if (adapter_id === "cursor-agent") {
    const { mode, runtime, workspaceRoot } = integration.cursor;
    if (mode === "stub") {
      return { collection: "simulated" };
    }
    if (runtime === "cloud") {
      return { collection: "none" };
    }
    if (!workspaceRoot) {
      throw new Error("Set ACP_CURSOR_WORKSPACE to the Git repository the worker may change.");
    }
    return { collection: "workspace", root: workspaceRoot };
  }

  if (adapter_id in SCAFFOLD_CONFIG_KEYS) {
    const config = integration.scaffold[SCAFFOLD_CONFIG_KEYS[adapter_id as keyof typeof SCAFFOLD_CONFIG_KEYS]];
    if (config.mode === "stub") {
      return { collection: "simulated" };
    }
    if (!config.workspaceRoot) {
      throw new Error("Set ACP_WORKSPACE_ROOT to the Git repository the worker may change.");
    }
    return { collection: "workspace", root: config.workspaceRoot };
  }

  return { collection: integration.github.mode === "stub" ? "simulated" : "none" };
}

/** Taken before the worker starts, so that the diff holds the worker's changes only. */
export async function captureRunBaseline(workspace: RunWorkspace): Promise<WorkspaceBaseline | undefined> {
  return workspace.root
    ? { root: workspace.root, snapshot: await captureWorkspaceSnapshot(workspace.root) }
    : undefined;
}

function toWorkerState(state: AdapterStatusResult["state"]): WorkerState {
  return state === "completed" || state === "failed" || state === "cancelled" ? state : "running";
}

/** Stub mode has no worker, so it shows what evidence looks like and says that it is made up. */
function simulateChange(task: Task, attempt: number): CollectedChange {
  const fails = task.metadata.testSimulation === "fail" || (task.metadata.testSimulation === "fail-once" && attempt === 0);

  return {
    collection: "simulated",
    changed_files: ["SIMULATED.md"],
    diff: [
      "diff --git a/SIMULATED.md b/SIMULATED.md",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/SIMULATED.md",
      `@@ -0,0 +1,${attempt + 1} @@`,
      "+Simulated by stub mode. No file was changed.",
      ...Array.from({ length: attempt }, (_, index) => `+Simulated fix ${index + 1}.`)
    ].join("\n"),
    diff_truncated: false,
    checks: [
      {
        name: "tests",
        command: "(simulated tests)",
        status: fails ? "failed" : "passed",
        exit_code: fails ? 1 : 0,
        duration_ms: 0,
        output: fails ? "Simulated by stub mode: 1 test failed." : "Simulated by stub mode: no test was run.",
        truncated: false
      }
    ]
  };
}

/** The commands are the user's, but they may run files that the worker could weaken. */
function check_protected_paths(task: Task, changed_files: string[]): CheckResult[] {
  if (!task.protected_paths?.length) {
    return [];
  }

  // Without case, because some file systems ignore it.
  const clean = (path: string): string => path.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "").toLowerCase();
  const protected_paths = task.protected_paths.map(clean);
  const touched = changed_files.filter((file) =>
    protected_paths.some((path) => clean(file) === path || clean(file).startsWith(`${path}/`))
  );
  return [
    {
      name: "protected files",
      command: "(ACP: protected files are unchanged)",
      status: touched.length > 0 ? "failed" : "passed",
      duration_ms: 0,
      output: touched.length > 0 ? `These protected files must not change. Restore them: ${touched.join(", ")}` : "",
      truncated: false
    }
  ];
}

async function collectChange(
  workspace: RunWorkspace,
  baseline: WorkspaceBaseline | undefined,
  integration: ResolvedIntegrationConfiguration,
  task: Task,
  attempt: number,
  signal?: AbortSignal
): Promise<CollectedChange & { snapshot?: string }> {
  if (workspace.collection === "simulated") {
    return simulateChange(task, attempt);
  }

  if (workspace.collection === "none") {
    return { collection: "none" };
  }

  if (!baseline) {
    throw new Error("The workspace state from before this run is missing, so its changes cannot be reviewed.");
  }

  // The diff comes first, because running tests can create files.
  const change = await collectWorkspaceDiff(baseline.root, baseline.snapshot);
  const checks: CheckResult[] = check_protected_paths(task, change.changed_files);
  const commands = [
    ...(integration.checks.command ? [{ name: "tests", command: integration.checks.command }] : []),
    ...(task.acceptance_commands ?? []).map((command, index) => ({ name: `acceptance ${index + 1}`, command }))
  ];
  for (const { name, command } of commands) {
    if (!signal?.aborted) {
      checks.push(
        await runCheckCommand({ name, command, cwd: baseline.root, timeout_ms: integration.checks.timeoutMs, signal })
      );
    }
  }

  return {
    collection: "workspace",
    diff: change.diff,
    changed_files: change.changed_files,
    diff_truncated: change.truncated,
    checks,
    snapshot: change.snapshot
  };
}

export async function collectRunEvidence(input: {
  run: Run;
  task: Task;
  adapter_id: string;
  workspace: RunWorkspace;
  baseline?: WorkspaceBaseline;
  integration: ResolvedIntegrationConfiguration;
  submission: AdapterSubmissionResult;
  status: AdapterStatusResult;
  references: string[];
  /** Stops the tests. */
  signal?: AbortSignal;
}): Promise<{ evidence: EvidenceBundle; reviewed_snapshot?: string }> {
  const { run, task, status } = input;
  const { snapshot, ...change } = await collectChange(
    input.workspace,
    input.baseline,
    input.integration,
    task,
    run.currentAttempt,
    input.signal
  );

  const evidence = buildAdapterEvidenceBundle({
    id: `evidence-${run.id}-a${run.currentAttempt}`,
    runId: run.id,
    taskId: task.id,
    adapterId: input.adapter_id,
    repository: task.targetRepository,
    collectedAt: new Date().toISOString(),
    submissionResult: input.submission,
    statusResult: { ...status, summary: status.summary ? redactSecrets(status.summary) : undefined },
    adapterReferences: input.references,
    workerState: toWorkerState(status.state),
    change
  });
  return { evidence, reviewed_snapshot: snapshot };
}
