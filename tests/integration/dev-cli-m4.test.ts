import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const cliPath = resolve(process.cwd(), "scripts", "dev-cli.mjs");

function runCli(args: string[]) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: process.cwd(),
    encoding: "utf8"
  });
}

describe("M4 dev-cli completion", () => {
  it("prints help and exits 0", () => {
    const result = runCli(["--help"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("policy inspect");
    expect(result.stdout).toContain("run usage report <runId>");
  });

  it("supports policy inspect JSON output", () => {
    const result = runCli(["policy", "inspect", "default-review-policy", "--json"]);
    expect(result.status).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      policyProfile: string;
      content: string;
    };
    expect(parsed.policyProfile).toBe("default-review-policy");
    expect(parsed.content).toContain("default-review-policy");
  });

  it("supports policy inspect human-readable output", () => {
    const result = runCli(["policy", "inspect", "default-review-policy", "--no-json"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("default-review-policy");
  });

  it("returns non-zero when policy profile is missing", () => {
    const result = runCli(["policy", "inspect"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("policy inspect requires a policy profile id");
  });

  it("returns non-zero for run usage report without run id", () => {
    const result = runCli(["run", "usage", "report"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("run usage report requires a runId");
  });
});
