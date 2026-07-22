#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { clearActiveSession, isProcessAlive, readActiveSession, terminateProcess } from "./dev-session.mjs";
import { getProjectRoot } from "./resolve-pnpm.mjs";

const stopInfra = process.argv.includes("--infra");

function stopDockerRedis() {
  const result = spawnSync("docker", ["compose", "down"], {
    cwd: getProjectRoot(),
    encoding: "utf8",
    stdio: "inherit",
    shell: process.platform === "win32"
  });

  if (result.status === 0) {
    console.log("[dev-down] stopped Docker Compose services");
  }
}

function main() {
  const session = readActiveSession();

  if (!session) {
    console.log("[dev-down] no active dev session found");
  } else {
    console.log(`[dev-down] stopping session ${session.id}`);

    for (const [name, entry] of Object.entries(session.processes)) {
      if (!isProcessAlive(entry.pid)) {
        console.log(`[dev-down] ${name} already stopped (pid ${entry.pid})`);
        continue;
      }

      terminateProcess(entry.pid);
      console.log(`[dev-down] stopped ${name} (pid ${entry.pid})`);
    }
  }

  clearActiveSession();

  if (stopInfra) {
    stopDockerRedis();
    console.log("[dev-down] note: WSL redis-server is left running by default");
  } else {
    console.log("[dev-down] Redis left running (pass --infra to stop Docker Compose services)");
  }

  console.log("[dev-down] cleanup complete");
}

main();
