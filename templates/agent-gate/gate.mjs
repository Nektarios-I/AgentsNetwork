#!/usr/bin/env node
/**
 * agent-gate: fails a change that alters protected files, and runs the acceptance tests of the base commit
 * against the change. No dependencies. Usage:
 *
 *   node gate.mjs --repo <folder> --base <commit> [--head <commit>] [--check all|protected|tests]
 *
 * The configuration (.agent-gate/config.json) is always read from the base commit.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const CONFIG = ".agent-gate/config.json";

function fail(reason) {
  console.log(`agent-gate: failed: ${reason}`);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    repo: { type: "string", default: "." },
    base: { type: "string" },
    head: { type: "string", default: "HEAD" },
    check: { type: "string", default: "all" }
  }
});
if (!values.base) fail("give the base commit with --base");
if (!["all", "protected", "tests"].includes(values.check)) fail(`unknown check "${values.check}"`);
const repo = resolve(values.repo);

const git = (...args) => execFileSync("git", ["-C", repo, ...args], { maxBuffer: 1024 ** 3, stdio: ["ignore", "pipe", "pipe"] });
const paths = (...args) => git(...args).toString("utf8").split("\0").filter(Boolean);

let config;
try {
  config = JSON.parse(git("show", `${values.base}:${CONFIG}`).toString("utf8"));
} catch (error) {
  fail(`cannot read ${CONFIG} of the base commit ${values.base}: ${error.message.split("\n")[0]}`);
}
const { acceptanceDir, command, mustPrint, protected: listed = [] } = config;
if (typeof acceptanceDir !== "string" || !/^[\w.-]+(\/[\w.-]+)*$/.test(acceptanceDir) || acceptanceDir.split("/").includes("..")) {
  fail(`${CONFIG}: "acceptanceDir" must be a folder inside the repository`);
}
if (!Array.isArray(command) || command.length === 0 || !command.every((part) => typeof part === "string")) {
  fail(`${CONFIG}: "command" must be a list, such as ["node", "--test"]`);
}

/** `**` matches any depth, `*` matches inside one folder. */
const pattern = (glob) =>
  new RegExp(`^${glob.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*\*|\*/g, (star) => (star === "**" ? ".*" : "[^/]*"))}$`, "i");

if (values.check !== "tests") {
  // These are protected even if the configuration does not list them.
  const rules = [...listed, `${acceptanceDir}/**`, ".agent-gate/**", ".github/**"].map(pattern);
  let changed;
  try {
    // Work committed straight onto the base branch would otherwise be compared with itself.
    const commit_of = (name) => git("rev-parse", "--verify", `${name}^{commit}`).toString().trim();
    if (commit_of(values.base) === commit_of(values.head)) {
      fail("nothing to compare: the base is the commit under test. Work on a new branch, or give the starting commit");
    }
    changed = paths("diff", "--name-only", "--no-renames", "-z", `${values.base}...${values.head}`);
  } catch (error) {
    fail(`cannot compare with the base commit: ${error.message.split("\n")[0]}`);
  }
  const touched = changed.filter((file) => rules.some((rule) => rule.test(file)));
  if (touched.length > 0) fail(`the change alters protected files:\n  ${touched.join("\n  ")}`);
  console.log(`agent-gate: ${changed.length} changed files, none protected`);
}

if (values.check !== "protected") {
  const tests = paths("ls-tree", "-r", "--name-only", "-z", values.base, "--", `${acceptanceDir}/`);
  if (tests.length === 0) fail(`no acceptance tests in "${acceptanceDir}" of the base commit`);
  if (paths("status", "--porcelain", "-z", "--", acceptanceDir).length > 0) {
    fail(`"${acceptanceDir}" has uncommitted changes, which the gate would overwrite`);
  }
  // A link in the path could make the next step delete a folder elsewhere.
  let part = repo;
  for (const name of acceptanceDir.split("/")) {
    part = join(part, name);
    if (existsSync(part) && lstatSync(part).isSymbolicLink()) fail(`"${acceptanceDir}" goes through a link`);
  }
  rmSync(part, { recursive: true, force: true });
  for (const file of tests) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), git("cat-file", "blob", `${values.base}:${file}`));
  }
  const [program, ...args] = command;
  const { status, error, stdout, stderr } = spawnSync(program, args, { cwd: repo, encoding: "utf8", maxBuffer: 1024 ** 3 });
  const output = (stdout ?? "") + (stderr ?? "");
  process.stdout.write(output);
  if (status !== 0) fail(`the acceptance tests of the base commit did not pass (${error?.message ?? `exit code ${status}`})`);
  // Many test runners succeed when they find nothing to run.
  if (mustPrint && !new RegExp(mustPrint, "m").test(output)) fail(`the command succeeded but did not print /${mustPrint}/`);
}

console.log("agent-gate: passed");
