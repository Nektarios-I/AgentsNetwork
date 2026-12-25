import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isSensitivePath, redactSecrets } from "./redact.ts";

export const DEFAULT_MAX_DIFF_CHARS = 400_000;

export interface WorkspaceDiff {
  diff: string;
  changed_files: string[];
  truncated: boolean;
  /** The Git tree of the folder as the diff shows it. */
  snapshot: string;
}

/** The worker can edit repository settings, so nothing configured there may run. */
const SAFE_CONFIG = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "core.quotePath=false"];

export function runGit(cwd: string, args: string[], env: Record<string, string> = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      [...SAFE_CONFIG, ...args],
      { cwd, env: { ...process.env, ...env }, maxBuffer: 256 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => (error ? reject(new Error(stderr.trim() || error.message)) : resolve(stdout))
    );
  });
}

/**
 * Records the folder's current content, committed or not, as a Git tree. It uses
 * its own index file, so the user's staged changes and files are not touched.
 */
export async function captureWorkspaceSnapshot(root: string): Promise<string> {
  try {
    await runGit(root, ["rev-parse", "--git-dir"]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Workspace ${root} is not a usable Git repository, so changes could not be reviewed: ${reason}`, {
      cause: error
    });
  }

  const temporary = await mkdtemp(join(tmpdir(), "acp-index-"));
  const env = { GIT_INDEX_FILE: join(temporary, "index") };

  try {
    const hasCommit = await runGit(root, ["rev-parse", "--verify", "--quiet", "HEAD"]).then(
      () => true,
      () => false
    );
    if (hasCommit) {
      await runGit(root, ["read-tree", "HEAD"], env);
    }
    await runGit(root, ["add", "-A", "--", "."], env);
    return (await runGit(root, ["write-tree"], env)).trim();
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/** Everything that changed in the folder since the snapshot, redacted and limited in size. */
export async function collectWorkspaceDiff(
  root: string,
  snapshot: string,
  options: { max_chars?: number } = {}
): Promise<WorkspaceDiff> {
  const current = await captureWorkspaceSnapshot(root);
  const range = ["--relative", "--no-renames", "--no-ext-diff", "--no-textconv", snapshot, current];
  const names = await runGit(root, ["diff", "--name-only", "-z", ...range, "--", "."]);
  const changed_files = names.split("\0").filter(Boolean).sort();
  const withheld = changed_files.filter(isSensitivePath);

  const raw =
    changed_files.length > withheld.length
      ? await runGit(root, ["diff", ...range, "--", ".", ...withheld.map((path) => `:(exclude,literal)${path}`)])
      : "";
  const notes = withheld.map((path) => `[content withheld: ${path} may contain secrets]`);
  const full = [...notes, redactSecrets(raw)].join("\n").trim();
  const max_chars = options.max_chars ?? DEFAULT_MAX_DIFF_CHARS;

  return {
    diff:
      full.length > max_chars ? `${full.slice(0, max_chars)}\n[truncated: ${max_chars} of ${full.length} characters]` : full,
    changed_files,
    truncated: full.length > max_chars,
    snapshot: current
  };
}
