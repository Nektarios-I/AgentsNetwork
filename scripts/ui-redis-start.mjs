#!/usr/bin/env node

/**
 * Start Redis for local dev (Windows WSL path). Used by acp-ui Stack screen.
 * Does not start control-plane or worker. See dev-up.mjs for full infra bootstrap.
 */

import { spawnSync } from "node:child_process";
import net from "node:net";

function checkRedisReachable(host = "127.0.0.1", port = 6379, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, timeoutMs);

    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolve(true);
    });

    socket.once("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForRedis(host = "127.0.0.1", port = 6379, timeoutMs = 15000) {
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
  if (await checkRedisReachable()) {
    console.log(JSON.stringify({ ok: true, message: "Redis already reachable on 127.0.0.1:6379" }));
    return;
  }

  if (process.platform === "win32") {
    const wslResult = spawnSync(
      "wsl",
      ["-e", "bash", "-lc", "sudo service redis-server start && redis-cli ping"],
      { encoding: "utf8" }
    );

    if (wslResult.status === 0 && (wslResult.stdout ?? "").includes("PONG")) {
      console.error("[ui-redis-start] started Redis via WSL");
    } else {
      console.error("[ui-redis-start] WSL Redis start did not report PONG");
      console.error((wslResult.stderr ?? wslResult.stdout ?? "").trim());
    }
  } else {
    const serviceResult = spawnSync("bash", ["-lc", "sudo service redis-server start || redis-server --daemonize yes"], {
      encoding: "utf8"
    });

    if (serviceResult.status !== 0) {
      console.error("[ui-redis-start] could not start redis-server");
      console.error((serviceResult.stderr ?? serviceResult.stdout ?? "").trim());
    }
  }

  const ready = await waitForRedis();
  if (!ready) {
    console.error("[ui-redis-start] Redis not reachable after start attempt");
    console.error("[ui-redis-start] Windows: wsl -e bash -lc \"sudo service redis-server start\"");
    process.exit(1);
  }

  console.log(JSON.stringify({ ok: true, message: "Redis reachable on 127.0.0.1:6379" }));
}

void main().catch((error) => {
  console.error(`[ui-redis-start] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
