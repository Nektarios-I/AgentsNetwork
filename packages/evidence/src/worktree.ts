import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isSensitivePath } from "./redact.ts";
import { runGit } from "./workspace-diff.ts";

/** A run's own folder and branch in the user's repository. */
export interface RunWorktree {
  repository: string;
  path: string;
  branch: string;
  base_commit: string;
}

/**
 * Creates the folder and branch from a commit, so uncommitted work of the user is
 * neither used nor touched. Path and branch must belong to this run only: what an
 * interrupted attempt left there is replaced.
 */
export async function createRunWorktree(input: {
  repository: string;
  path: string;
  branch: string;
  base_ref?: string;
}): Promise<RunWorktree> {
  const { repository, path, branch } = input;
  const base_ref = input.base_ref ?? "HEAD";
  let base_commit: string;
  try {
    base_commit = (
      await runGit(repository, ["rev-parse", "--verify", "--end-of-options", `${base_ref}^{commit}`])
    ).trim();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Workspace ${repository} is not a usable Git repository with the commit "${base_ref}", so changes could not be reviewed: ${reason}`,
      { cause: error }
    );
  }

  await removeRunWorktree(repository, path);
  await mkdir(dirname(path), { recursive: true });
  await runGit(repository, ["worktree", "add", "--quiet", "-B", branch, path, base_commit]);
  return { repository, path, branch, base_commit };
}

/**
 * Puts the reviewed change on the run's branch as one commit: what differs between the two
 * snapshots, without files that may hold secrets. Output of the setup command and of the
 * tests stays out, and commits made by the worker itself are replaced.
 */
export async function commitReviewedChange(input: {
  worktree: RunWorktree;
  /** The folder before the worker started. */
  baseline: string;
  /** The folder as it was reviewed. */
  snapshot: string;
  message: string;
}): Promise<{ commit: string; withheld: string[] }> {
  const { worktree, baseline, snapshot, message } = input;
  const { repository, branch, base_commit } = worktree;
  const names = async (from: string): Promise<string[]> =>
    (await runGit(repository, ["diff", "--name-only", "--no-renames", "-z", from, snapshot])).split("\0").filter(Boolean);

  const changed = new Set(await names(baseline));
  const withheld = [...changed].filter(isSensitivePath).sort();
  const left_out = (await names(base_commit)).filter((name) => !changed.has(name) || isSensitivePath(name));

  const temporary = await mkdtemp(join(tmpdir(), "acp-commit-"));
  try {
    const env = { GIT_INDEX_FILE: join(temporary, "index"), GIT_LITERAL_PATHSPECS: "1" };
    await runGit(repository, ["read-tree", snapshot], env);
    if (left_out.length > 0) {
      const list = join(temporary, "paths");
      await writeFile(list, left_out.join("\0"));
      await runGit(repository, ["reset", "--quiet", `--pathspec-from-file=${list}`, "--pathspec-file-nul", base_commit], env);
    }
    const tree = (await runGit(repository, ["write-tree"], env)).trim();
    const base_tree = (await runGit(repository, ["rev-parse", `${base_commit}^{tree}`])).trim();
    const commit =
      tree === base_tree
        ? base_commit
        : (
            await runGit(repository, [
              "-c", "user.name=Agent Control Plane",
              "-c", "user.email=acp@localhost",
              "commit-tree", "--no-gpg-sign", tree, "-p", base_commit, "-m", message
            ])
          ).trim();
    await runGit(repository, ["update-ref", `refs/heads/${branch}`, commit]);
    return { commit, withheld };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/** Removes the folder. The branch and its commits stay. */
export async function removeRunWorktree(repository: string, path: string): Promise<void> {
  await rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await runGit(repository, ["worktree", "prune"]);
}
