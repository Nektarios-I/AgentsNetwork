#!/usr/bin/env node

import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { getProjectRoot } from "./resolve-pnpm.mjs";
import { ensureRedisReachable, redisEnsureHint } from "./redis-local.mjs";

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

async function main() {
  runNodeScript("diagnose-startup.mjs", ["--phase", "preflight"]);

  const result = await ensureRedisReachable({
    log: (message) => console.log(message)
  });

  if (!result.ok) {
    console.error(`[dev-up] could not start Redis automatically.`);
    for (const hint of redisEnsureHint()) {
      console.error(`[dev-up] ${hint}`);
    }
    process.exit(1);
  }

  console.log(`[dev-up] ${result.message}`);

  runNodeScript("diagnose-startup.mjs", ["--phase", "ready"]);
  console.log("\n[dev-up] infrastructure ready.");
  console.log("[dev-up] start full stack: node scripts/dev.mjs");
  console.log("[dev-up] or start apps manually:");
  console.log("  node scripts/run-app.mjs control-plane");
  console.log("  node scripts/run-app.mjs worker");
}

void main();
