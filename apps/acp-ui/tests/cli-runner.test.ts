import { describe, expect, it, vi, beforeEach } from "vitest";
import { EventEmitter } from "node:events";

const mockSpawn = vi.fn();

vi.mock("node:child_process", () => ({
  spawn: (...args: unknown[]) => mockSpawn(...args)
}));

vi.mock("../src/repo-root.ts", () => ({
  getRepoRoot: () => "C:\\repo\\AgentsNetwork"
}));

function createMockChild(stdoutText: string, stderrText: string, exitCode: number) {
  const stdout = new EventEmitter();
  const stderr = new EventEmitter();
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    kill: ReturnType<typeof vi.fn>;
  };

  child.stdout = stdout;
  child.stderr = stderr;
  child.kill = vi.fn();

  setImmediate(() => {
    if (stdoutText) {
      stdout.emit("data", Buffer.from(stdoutText));
    }
    if (stderrText) {
      stderr.emit("data", Buffer.from(stderrText));
    }
    child.emit("close", exitCode);
  });

  return child;
}

describe("cli-runner", () => {
  beforeEach(() => {
    mockSpawn.mockReset();
  });

  it("spawns with shell:false, windowsHide:true, and repo cwd", async () => {
    mockSpawn.mockImplementation(() => createMockChild('{"runId":"r1"}', "", 0));

    const { runRepoScript } = await import("../src/cli-runner.ts");
    const result = await runRepoScript("scripts/dev-cli.mjs", ["run", "status", "r1"]);

    expect(mockSpawn).toHaveBeenCalledOnce();
    const [executable, args, options] = mockSpawn.mock.calls[0] as [
      string,
      string[],
      { cwd: string; shell: boolean; windowsHide: boolean }
    ];

    expect(executable).toBe(process.execPath);
    expect(args[0]).toContain("dev-cli.mjs");
    expect(args.slice(1)).toEqual(["run", "status", "r1"]);
    expect(options.cwd).toBe("C:\\repo\\AgentsNetwork");
    expect(options.shell).toBe(false);
    expect(options.windowsHide).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('{"runId":"r1"}');
    expect(result.command).toContain("scripts/dev-cli.mjs");
  });

  it("returns non-zero exit without throwing", async () => {
    mockSpawn.mockImplementation(() => createMockChild("", "control-plane not reachable", 1));

    const { runRepoScript } = await import("../src/cli-runner.ts");
    const result = await runRepoScript("scripts/dev-cli.mjs", ["task", "submit", "--objective", "x"]);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("control-plane not reachable");
  });

  it("tryParseJson parses dev-cli JSON output", async () => {
    const { tryParseJson } = await import("../src/cli-runner.ts");
    const parsed = tryParseJson<{ runId: string }>('  {"runId":"abc"}\n');

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.runId).toBe("abc");
    }
  });

  it("tryParseJson reports invalid JSON", async () => {
    const { tryParseJson } = await import("../src/cli-runner.ts");
    const parsed = tryParseJson("not json");

    expect(parsed.ok).toBe(false);
  });
});
