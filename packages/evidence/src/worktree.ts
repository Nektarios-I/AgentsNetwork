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

interface ReviewedChange {
  worktree: RunWorktree;
  /** The folder before the worker started. */
  baseline: string;
  /** The folder as it was reviewed. */
  snapshot: string;
}

/**
 * Puts the reviewed change on the run's branch as one commit: what differs between the two
 * snapshots, without files that may hold secrets. Output of the setup command and of the
 * tests stays out, and commits made by the worker itself are replaced.
 */
export async function commitReviewedChange(
  input: ReviewedChange & { message: string }
): Promise<{ commit: string; withheld: string[] }> {
  const result = await create_commit(input);
  await runGit(input.worktree.repository, ["update-ref", `refs/heads/${input.worktree.branch}`, result.commit]);
  return result;
}

/** Runs `use` in a throwaway copy of the change, so that nothing it does reaches the run. */
export async function withReviewCopy<T>(change: ReviewedChange, use: (folder: string) => Promise<T>): Promise<T> {
  const { repository, path } = change.worktree;
  const { commit } = await create_commit({ ...change, message: "Copy for a review" });
  const copy = `${path}-review`;
  await removeRunWorktree(repository, copy);
  await runGit(repository, ["worktree", "add", "--quiet", "--detach", copy, commit]);
  try {
    return await use(copy);
  } finally {
    await removeRunWorktree(repository, copy);
  }
}

/** Pushes the run's branch, but only if everything below its commit is on GitHub already. */
export async function pushRunBranch(input: {
  worktree: Pick<RunWorktree, "repository" | "branch" | "base_commit">;
  url: string;
  base_branch: string;
  /** Authorization header; it is passed in the environment, not on the command line. */
  authorization: string;
}): Promise<void> {
  const { repository, branch, base_commit } = input.worktree;
  const env = {
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: "credential.helper",
    GIT_CONFIG_VALUE_0: "",
    GIT_CONFIG_KEY_1: `http.${input.url}.extraHeader`,
    GIT_CONFIG_VALUE_1: `Authorization: ${input.authorization}`
  };
  const base_ref = `refs/acp/base/${branch}`;
  await runGit(
    repository,
    ["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", input.url, `+refs/heads/${input.base_branch}:${base_ref}`],
    env
  );
  try {
    await runGit(repository, ["merge-base", "--is-ancestor", base_commit, base_ref]).catch((error: unknown) => {
      throw new UnpublishedBaseError(input.base_branch, error);
    });
  } finally {
    await runGit(repository, ["update-ref", "-d", base_ref]);
  }
  await runGit(repository, ["push", "--quiet", input.url, `refs/heads/${branch}:refs/heads/${branch}`], env);
}

export class UnpublishedBaseError extends Error {
  constructor(base_branch: string, cause: unknown) {
    super(
      `The task started from commits that are not on GitHub in "${base_branch}". ` +
        "Pushing its branch would publish them too. Push them yourself first, then deliver again.",
      { cause }
    );
    this.name = "UnpublishedBaseError";
  }
}

/** Whether a remote of the local repository is this GitHub repository. */
export async function hasRemote(repository: string, owner: string, name: string): Promise<boolean> {
  const wanted = `${owner}/${name}`.toLowerCase();
  const remotes = await runGit(repository, ["remote", "-v"]);
  return remotes.split("\n").some((line) => {
    const url = (line.split(/\s+/)[1] ?? "").toLowerCase().replaceAll("\\", "/").replace(/\/$/, "").replace(/\.git$/, "");
    return url.endsWith(`/${wanted}`) || url.endsWith(`:${wanted}`);
  });
}

async function create_commit(input: ReviewedChange & { message: string }): Promise<{ commit: string; withheld: string[] }> {
  const { worktree, baseline, snapshot, message } = input;
  const { repository, base_commit } = worktree;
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
