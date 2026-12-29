import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const template = join(import.meta.dirname, "../../templates/agent-gate");
const gate = join(template, "gate.mjs");

const config = {
  protected: [".github/**", ".agent-gate/**", "acceptance/**", "package.json"],
  acceptanceDir: "acceptance",
  command: ["node", "--test", "acceptance/sum.test.mjs"]
};
const test_file = `import { test } from "node:test";
import assert from "node:assert/strict";
import { sum } from "../src/sum.mjs";
test("adds", () => assert.equal(sum(2, 3), 5));
`;

let repo: string;
let base: string;

const git = (...args: string[]) =>
  execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...args], {
    encoding: "utf8"
  }).trim();

function write(path: string, text: string) {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
}

function commit() {
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", "change");
  return git("rev-parse", "HEAD");
}

/** Runs the gate the way the workflow does: the repository at the change, compared with the base commit. */
function run(...extra: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [gate, "--repo", repo, "--base", base, ...extra], {
    encoding: "utf8"
  });
  return { status, output: stdout + stderr };
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "agent-gate-"));
  git("init", "-q");
  write(".agent-gate/config.json", JSON.stringify(config));
  write("acceptance/sum.test.mjs", test_file);
  write("src/sum.mjs", "export const sum = (a, b) => a + b;\n");
  write("package.json", "{}\n");
  base = commit();
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe("agent gate", () => {
  it("passes a change that keeps the acceptance tests passing", () => {
    write("src/sum.mjs", "export function sum(a, b) {\n  return a + b;\n}\n");
    commit();
    const result = run();
    expect(result.output).toContain("agent-gate: passed");
    expect(result.status).toBe(0);
  });

  it("fails a change that breaks an acceptance test", () => {
    write("src/sum.mjs", "export const sum = (a, b) => a - b;\n");
    commit();
    const result = run();
    expect(result.output).toContain("agent-gate: failed: the acceptance tests");
    expect(result.status).toBe(1);
  });

  it.each([
    ["an altered acceptance test", () => write("acceptance/sum.test.mjs", test_file.replace("5", "-1")), "acceptance/sum.test.mjs"],
    ["a deleted acceptance test", () => unlinkSync(join(repo, "acceptance/sum.test.mjs")), "acceptance/sum.test.mjs"],
    ["an added file among the acceptance tests", () => write("acceptance/setup.mjs", "process.exit(0);\n"), "acceptance/setup.mjs"],
    ["a renamed acceptance test", () => git("mv", "acceptance/sum.test.mjs", "src/old.mjs"), "acceptance/sum.test.mjs"],
    ["an altered protected file", () => write("package.json", '{"type":"module"}\n'), "package.json"],
    ["an altered configuration", () => write(".agent-gate/config.json", JSON.stringify({ ...config, protected: [] })), ".agent-gate/config.json"],
    ["an added workflow", () => write(".github/workflows/fake.yml", "name: agent-gate\n"), ".github/workflows/fake.yml"]
  ])("fails on %s", (_name, change, path) => {
    change();
    commit();
    const result = run("--check", "protected");
    expect(result.output).toContain(path);
    expect(result.status).toBe(1);
  });

  it("does not run the tests when a protected file changed", () => {
    write("acceptance/sum.test.mjs", test_file.replace("5", "-1"));
    write("src/sum.mjs", "export const sum = (a, b) => a - b;\n");
    commit();
    const result = run();
    expect(result.status).toBe(1);
    expect(result.output).not.toContain("adds");
  });

  it("runs the acceptance tests of the base commit, whatever the change holds", () => {
    write("acceptance/sum.test.mjs", test_file.replace("5", "-1"));
    write("src/sum.mjs", "export const sum = (a, b) => a - b;\n");
    commit();
    const result = run("--check", "tests");
    expect(result.output).toContain("adds");
    expect(result.status).toBe(1);
  });

  it("reads the configuration from the base commit", () => {
    write(".agent-gate/config.json", JSON.stringify({ ...config, command: ["node", "-e", "0"] }));
    write("src/sum.mjs", "export const sum = (a, b) => a - b;\n");
    commit();
    const result = run("--check", "tests");
    expect(result.output).toContain("adds");
    expect(result.status).toBe(1);
  });

  it("fails when the base commit has no acceptance tests", () => {
    unlinkSync(join(repo, "acceptance/sum.test.mjs"));
    base = commit();
    commit();
    const result = run();
    expect(result.output).toContain("no acceptance tests");
    expect(result.status).toBe(1);
  });

  it("does not overwrite uncommitted acceptance tests", () => {
    write("acceptance/new.test.mjs", "// not committed yet\n");
    const result = run("--check", "tests");
    expect(result.output).toContain("uncommitted");
    expect(result.status).toBe(1);
    expect(readFileSync(join(repo, "acceptance/new.test.mjs"), "utf8")).toContain("not committed");
  });

  it("fails when the command succeeds without the output that shows that tests ran", () => {
    const shipped = JSON.parse(readFileSync(join(template, "config.json"), "utf8"));
    write(".agent-gate/config.json", JSON.stringify({ ...shipped, command: ["node", "--test", "nothing/*.test.mjs"] }));
    base = commit();
    const result = run("--check", "tests");
    expect(result.output).toContain("did not print");
    expect(result.status).toBe(1);
  });

  it("passes with the shipped configuration when tests ran and passed", () => {
    write(".agent-gate/config.json", readFileSync(join(template, "config.json"), "utf8"));
    base = commit();
    commit();
    expect(run().status).toBe(0);
  });

  it("fails when the base is the commit under test, because nothing would be compared", () => {
    write("package.json", '{"type":"module"}\n');
    base = commit();
    const result = run();
    expect(result.output).toContain("nothing to compare");
    expect(result.status).toBe(1);
  });

  it("fails when the base commit is unknown", () => {
    base = "0000000000000000000000000000000000000000";
    const result = run();
    expect(result.output).toContain("agent-gate: failed");
    expect(result.status).toBe(1);
  });
});

describe("agent gate workflow", () => {
  const read = (name: string) => readFileSync(join(template, name), "utf8").replaceAll("\r\n", "\n");

  it("checks protected files from the base branch without running the change", () => {
    const workflow = read("agent-gate-protected.yml");
    expect(workflow).toContain("pull_request_target:");
    expect(workflow).toContain("--check protected");
    expect(workflow).not.toContain("--check tests");
    expect(workflow).not.toContain("allow-unsafe-pr-checkout");
    expect(workflow).not.toContain("ref: ${{ github.event.pull_request.head");
  });

  it("runs the change only on the pull_request event, with a read-only token and no secrets", () => {
    const workflow = read("agent-gate-tests.yml");
    expect(workflow).toMatch(/\n {2}pull_request:\n/);
    expect(workflow).not.toContain("pull_request_target:");
    expect(workflow).toContain("contents: read");
    expect(workflow).not.toMatch(/\$\{\{[^}]*secrets\./);
    expect(workflow).toContain("persist-credentials: false");
  });
});
