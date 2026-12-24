#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { getProjectRoot, runPnpm } from "./resolve-pnpm.mjs";

function runNodeScript(scriptName, args = []) {
  const scriptPath = join(getProjectRoot(), "scripts", scriptName);
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: getProjectRoot(),
    encoding: "utf8",
    stdio: "inherit"
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function ensureProjectEnvFile() {
  const envPath = join(getProjectRoot(), ".env");
  const examplePath = join(getProjectRoot(), ".env.example");

  if (!existsSync(envPath) && existsSync(examplePath)) {
    copyFileSync(examplePath, envPath);
    console.log("[bootstrap] created .env from .env.example");
  }
}

function runStep(label, args) {
  console.log(`\n[bootstrap] ${label}`);
  const result = runPnpm(args, { inherit: true });

  if (result.status !== 0) {
    console.error(`[bootstrap] failed: ${label}`);
    process.exit(result.status ?? 1);
  }
}

console.log("[bootstrap] Agent Control Plane — self-contained workspace setup");
console.log(`[bootstrap] project root: ${getProjectRoot()}`);
console.log(`[bootstrap] node: ${process.version}`);

ensureProjectEnvFile();
runStep("install workspace dependencies", ["install", "--frozen-lockfile"]);
runStep("verify smoke script", ["-w", "run", "smoke"]);
runStep("lint", ["-w", "run", "lint"]);
runStep("typecheck all packages", ["-w", "run", "typecheck"]);
runStep("run unit/integration tests", ["test"]);
runNodeScript("diagnose-startup.mjs", ["--phase", "preflight"]);

console.log("\n[bootstrap] workspace bootstrap complete.");
console.log("[bootstrap] next: node scripts/dev-up.mjs");
