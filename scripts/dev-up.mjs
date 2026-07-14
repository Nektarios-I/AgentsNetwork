#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import net from "node:net";
import { join } from "node:path";
import { getProjectRoot } from "./resolve-pnpm.mjs";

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

function checkRedisReachable(host = "127.0.0.1", port = 6379) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const timeout = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, 1500);

    socket.once("connect", () => {
      clearTimeout(timeout);
      socket.end();
      resolve(true);
    });

    socket.once("error", () => {
      clearTimeout(timeout);
      resolve(false);
    });
  });
}

async function tryStartRedis() {
  if (await checkRedisReachable()) {
    console.log("[dev-up] Redis already reachable on 127.0.0.1:6379");
    return;
  }

  console.log("[dev-up] Redis not reachable; attempting project-local startup helpers...");

  if (process.platform === "win32") {
    const wslResult = spawnSync(
      "wsl",
      ["-e", "bash", "-lc", "sudo service redis-server start && redis-cli ping"],
      { encoding: "utf8" }
    );

    if (wslResult.status === 0 && (wslResult.stdout ?? "").includes("PONG")) {
      console.log("[dev-up] started Redis via WSL (redis-server)");
    } else {
      console.log("[dev-up] WSL Redis start did not report PONG; trying Docker...");
    }
  }

  if (!(await checkRedisReachable())) {
    const dockerResult = spawnSync("docker", ["compose", "up", "-d", "redis"], {
      cwd: getProjectRoot(),
      encoding: "utf8",
      stdio: "inherit",
      shell: process.platform === "win32"
    });

    if (dockerResult.status === 0) {
      console.log("[dev-up] started Redis via docker compose");
    }
  }

  const ready = await waitForRedisReachable();
  if (!ready) {
    console.error("[dev-up] could not start Redis automatically.");
    console.error("[dev-up] on Windows with WSL: wsl -e bash -lc \"sudo service redis-server start\"");
    console.error("[dev-up] with Docker: docker compose up -d redis");
    process.exit(1);
  }

  console.log("[dev-up] Redis is reachable on 127.0.0.1:6379");
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForRedisReachable(host = "127.0.0.1", port = 6379, timeoutMs = 15000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (await checkRedisReachable(host, port)) {
      return true;
    }

    await wait(500);
  }

  return false;
}

async function main() {
  runNodeScript("diagnose-startup.mjs", ["--phase", "preflight"]);
  await tryStartRedis();
  runNodeScript("diagnose-startup.mjs", ["--phase", "ready"]);
  console.log("\n[dev-up] infrastructure ready.");
  console.log("[dev-up] start full stack: node scripts/dev.mjs");
  console.log("[dev-up] or start apps manually:");
  console.log("  node scripts/run-app.mjs control-plane");
  console.log("  node scripts/run-app.mjs worker");
}

void main();
