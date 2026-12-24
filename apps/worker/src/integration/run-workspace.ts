import { basename, dirname, join, resolve } from "node:path";
import type { ResolvedIntegrationConfiguration } from "@acp/config-loader";
import type { Task } from "@acp/contracts";
import { createRunWorktree, runCheckCommand, type RunWorktree } from "@acp/evidence";

/** Outside the repository, so that its tools do not find the copies. */
function worktree_root(repository: string, configured?: string): string {
  return join(configured ?? join(dirname(repository), ".acp-worktrees"), basename(repository));
}

/** One folder and branch per run. It is prepared before anything is paid for. */
export async function prepare_run_workspace(
  repository_root: string,
  run_id: string,
  task: Task,
  { workspace, checks }: ResolvedIntegrationConfiguration
): Promise<RunWorktree> {
  const repository = resolve(repository_root);
  const worktree = await createRunWorktree({
    repository,
    path: join(worktree_root(repository, workspace.worktreeRoot), run_id),
    branch: `acp/${run_id}`,
    base_ref: task.targetRepository.ref
  });

  if (workspace.setupCommand) {
    const setup = await runCheckCommand({
      name: "setup",
      command: workspace.setupCommand,
      cwd: worktree.path,
      timeout_ms: checks.timeoutMs
    });
    if (setup.status !== "passed") {
      throw new Error(`ACP_SETUP_COMMAND did not succeed (${setup.status}): ${setup.output.slice(-1_000)}`);
    }
  }
  return worktree;
}
