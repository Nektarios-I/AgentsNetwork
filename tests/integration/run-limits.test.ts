import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveIntegrationConfiguration } from "../../packages/config-loader/src/index.ts";
import { captureWorkspaceSnapshot, commitReviewedChange, createRunWorktree } from "../../packages/evidence/src/index.ts";
import { SpendStore } from "../../packages/persistence/src/index.ts";

let folder: string | undefined;
afterEach(() => {
  if (folder) {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  folder = undefined;
});

describe("the commit of a run", () => {
  it("holds the reviewed change only", async () => {
    folder = mkdtempSync(join(tmpdir(), "acp-commit-test-"));
    const repository = join(folder, "repo");
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
    execFileSync("git", ["init", "-q", "-b", "main", repository]);
    writeFileSync(join(repository, "code.txt"), "old\n");
    writeFileSync(join(repository, ".env"), "KEY=committed\n");
    git("add", "-A");
    git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "first");

    const worktree = await createRunWorktree({ repository, path: join(folder, "run"), branch: "acp/run" });
    const put = (name: string, text: string) => writeFileSync(join(worktree.path, name), text);
    put("setup-output.txt", "from the setup command\n");
    const baseline = await captureWorkspaceSnapshot(worktree.path);
    put("code.txt", "new\n");
    put("added [1].txt", "a name with special characters\n");
    put(".env", "KEY=changed\n");
    // The worker commits too, although nobody asked it to.
    execFileSync("git", ["add", "-A"], { cwd: worktree.path });
    execFileSync("git", ["-c", "user.name=W", "-c", "user.email=w@example.com", "commit", "-qm", "mine"], { cwd: worktree.path });
    const snapshot = await captureWorkspaceSnapshot(worktree.path);
    put("test-output.txt", "from the tests\n");

    const { commit, withheld } = await commitReviewedChange({ worktree, baseline, snapshot, message: "Change" });
    expect(withheld).toEqual([".env"]);
    expect(git("rev-parse", "acp/run")).toBe(commit);
    expect(git("diff", "--name-only", "main", commit).split("\n").sort()).toEqual(["added [1].txt", "code.txt"]);
    expect(git("log", "--format=%s", `main..${commit}`)).toBe("Change");
    expect(git("status", "--porcelain")).toBe("");
  }, 30_000);
});

describe("limits", () => {
  it("refuses a daily limit it cannot read instead of ignoring it", () => {
    expect(resolveIntegrationConfiguration({}).limits.dailyUsd).toBe(5);
    expect(resolveIntegrationConfiguration({ ACP_DAILY_LIMIT_USD: "0" }).limits.dailyUsd).toBe(0);
    for (const value of ["5 dollars", "-1", "1,50"]) {
      expect(() => resolveIntegrationConfiguration({ ACP_DAILY_LIMIT_USD: value })).toThrow("ACP_DAILY_LIMIT_USD");
    }
  });

  it("starts at zero again on the next day", async () => {
    const values = new Map<string, string>();
    const store = new SpendStore({
      get: async (key) => values.get(key),
      set: async (key, value) => values.set(key, value)
    });
    const [today, tomorrow] = [new Date(2027, 0, 1, 23), new Date(2027, 0, 2, 1)];
    expect(await store.reserve(1, 1, today)).toBeDefined();
    expect(await store.reserve(0.01, 1, today)).toBeUndefined();
    expect(await store.reserve(1, 1, tomorrow)).toBeDefined();
  });
});
