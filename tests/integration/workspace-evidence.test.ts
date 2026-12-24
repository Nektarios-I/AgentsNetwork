import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  captureWorkspaceSnapshot,
  collectWorkspaceDiff,
  redactSecrets,
  runCheckCommand
} from "../../packages/evidence/src/index.ts";

// Each case starts several Git processes, which is slow on a busy Windows machine.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let root: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const write = (name: string, text: string) => writeFileSync(join(root, name), text);
const node = (code: string) => `"${process.execPath}" -e "${code}"`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "acp-evidence-"));
  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  write("app.js", "one\n");
  git("add", "-A");
  git("commit", "-q", "-m", "first");
});

afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

describe("workspace diff (C4)", () => {
  it("contains edits, new files and commits made by the worker, and nothing older", async () => {
    write("mine.txt", "my own unfinished work\n");
    const before = await captureWorkspaceSnapshot(root);

    write("app.js", "two\n");
    git("commit", "-qam", "worker commit");
    write("new.js", "added\n");
    const result = await collectWorkspaceDiff(root, before);

    expect(result.changed_files).toEqual(["app.js", "new.js"]);
    expect(result.diff).toContain("+two");
    expect(result.diff).toContain("+added");
    expect(result.diff).not.toContain("unfinished");
  });

  it("leaves the user's index and files alone", async () => {
    write("app.js", "staged\n");
    git("add", "app.js");
    write("app.js", "unstaged\n");
    const status = git("status", "--porcelain");
    await captureWorkspaceSnapshot(root);
    expect(git("status", "--porcelain")).toBe(status);
  });

  it("withholds secret files, redacts keys and marks long diffs", async () => {
    const before = await captureWorkspaceSnapshot(root);
    write(".env", "PASSWORD=hunter2-hunter2\n");
    write("app.js", `const key = "ghp_${"a1B2".repeat(10)}";\n${"x".repeat(5000)}\n`);
    const result = await collectWorkspaceDiff(root, before, { max_chars: 1000 });

    expect(result.changed_files).toContain(".env");
    expect(result.diff).not.toContain("hunter2");
    expect(result.diff).not.toContain("a1B2a1B2");
    expect(result.truncated).toBe(true);
    expect(result.diff).toContain("truncated");
  });

  it("explains that a workspace must be a Git repository", async () => {
    const plain = mkdtempSync(join(tmpdir(), "acp-plain-"));
    await expect(captureWorkspaceSnapshot(plain)).rejects.toThrow(/Git repository/);
    rmSync(plain, { recursive: true, force: true });
  });
});

describe("check command", () => {
  it("records exit code and output", async () => {
    const ok = await runCheckCommand({ command: node("console.log('0 failed')"), cwd: root, timeout_ms: 20_000 });
    const bad = await runCheckCommand({ command: node("process.exit(3)"), cwd: root, timeout_ms: 20_000 });
    expect(ok).toMatchObject({ status: "passed", exit_code: 0, output: "0 failed" });
    expect(bad).toMatchObject({ status: "failed", exit_code: 3 });
  });

  it("stops a command that runs too long", async () => {
    const result = await runCheckCommand({ command: node("setInterval(()=>{},1000)"), cwd: root, timeout_ms: 700 });
    expect(result.status).toBe("timed_out");
  });

  it("does not hand ACP keys to the code under test", async () => {
    const env = { ...process.env, ACP_CURSOR_API_KEY: "live-key-value", GITHUB_TOKEN: "gh-value" };
    const command = node("console.log([process.env.ACP_CURSOR_API_KEY,process.env.GITHUB_TOKEN].join())");
    const result = await runCheckCommand({ command, cwd: root, timeout_ms: 20_000, env });
    expect(result.output).toBe(",");
  });
});

describe("redaction", () => {
  it("removes known key formats and configured values", () => {
    const text = [
      `token ghp_${"x".repeat(36)}`,
      "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
      'password: "correct-horse"',
      "https://user:pa55word@example.com/x",
      "value my-configured-secret here"
    ].join("\n");
    const result = redactSecrets(text, { ACP_CURSOR_API_KEY: "my-configured-secret" });
    for (const secret of ["x".repeat(36), "abc", "correct-horse", "pa55word", "my-configured-secret"]) {
      expect(result).not.toContain(secret);
    }
  });

  it("keeps ordinary code", () => {
    const code = "const token = getToken();\nif (password === undefined) return;";
    expect(redactSecrets(code, {})).toBe(code);
  });
});
