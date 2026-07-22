#!/usr/bin/env node

import { spawn } from "node:child_process";
import { mkdirSync, openSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getProjectRoot, resolvePnpmInvocation } from "./resolve-pnpm.mjs";
import {
  buildRuntimeEnv,
  formatSessionId,
  getLogsRoot,
  isProcessAlive,
  readActiveSession,
  terminateProcess,
  writeActiveSession
} from "./dev-session.mjs";

function runNodeScript(scriptName, args = []) {
  const scriptPath = join(getProjectRoot(), "scripts", scriptName);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: getProjectRoot(),
      stdio: "inherit",
      env: process.env
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${scriptName} exited with code ${code ?? 1}`));
    });
  });
}

function startManagedApp(name, filter, sessionPath, runtimeEnv) {
  const logPath = join(sessionPath, `${name}.log`);
  const logFd = openSync(logPath, "a");
  const { command, prefixArgs } = resolvePnpmInvocation();

  const child = spawn(command, [...prefixArgs, "-F", filter, "run", "dev"], {
    cwd: getProjectRoot(),
    env: runtimeEnv,
    detached: true,
    stdio: ["ignore", logFd, logFd],
    windowsHide: true
  });

  child.unref();

  return {
    name,
    pid: child.pid,
    log: logPath
  };
}

async function waitForHealth(url, timeoutMs = 45000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return true;
      }
    } catch {
      // retry until timeout
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return false;
}

async function stopExistingSession() {
  const existing = readActiveSession();
  if (!existing) {
    return;
  }

  const alive = Object.values(existing.processes).some((entry) => isProcessAlive(entry.pid));
  if (!alive) {
    return;
  }

  console.log("[dev] stopping previous dev session before starting a new one...");
  await runNodeScript("dev-down.mjs");
}

async function shutdownManagedProcesses(session) {
  for (const entry of Object.values(session.processes)) {
    if (isProcessAlive(entry.pid)) {
      terminateProcess(entry.pid);
    }
  }
}

async function waitForProcessStartup(session, timeoutMs = 20000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const alive = Object.values(session.processes).every((entry) => isProcessAlive(entry.pid));
    if (!alive) {
      return false;
    }

    if (Date.now() - startedAt >= 3000) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return Object.values(session.processes).every((entry) => isProcessAlive(entry.pid));
}

function printRecentLogTails(session, lineCount = 20) {
  for (const [name, entry] of Object.entries(session.processes)) {
    console.error(`--- ${name} log tail ---`);
    if (!entry.log) {
      continue;
    }

    try {
      const content = readFileSync(entry.log, "utf8");
      const lines = content.split(/\r?\n/).filter((line) => line.length > 0);
      for (const line of lines.slice(-lineCount)) {
        console.error(line);
      }
    } catch {
      console.error(`(unable to read ${entry.log})`);
    }
  }
}

async function main() {
  await stopExistingSession();
  await runNodeScript("dev-up.mjs");

  const runtimeEnv = buildRuntimeEnv();
  const httpHost = runtimeEnv.ACP_HTTP_HOST;
  const httpPort = runtimeEnv.ACP_HTTP_PORT;
  const sessionId = formatSessionId();

  const session = {
    id: sessionId,
    startedAt: new Date().toISOString(),
    httpHost,
    httpPort,
    redisUrl: runtimeEnv.ACP_REDIS_URL,
    processes: {}
  };

  const sessionPath = join(getLogsRoot(), `dev-${sessionId}`);
  mkdirSync(sessionPath, { recursive: true });

  session.processes["control-plane"] = startManagedApp(
    "control-plane",
    "apps-control-plane",
    sessionPath,
    runtimeEnv
  );
  session.processes.worker = startManagedApp("worker", "apps-worker", sessionPath, runtimeEnv);

  writeActiveSession(session);

  const processesReady = await waitForProcessStartup(session);
  if (!processesReady) {
    console.error("[dev] one or more app processes exited during startup");
    printRecentLogTails(session);
    await shutdownManagedProcesses(session);
    await runNodeScript("dev-down.mjs").catch(() => undefined);
    process.exit(1);
  }

  const healthUrl = `http://${httpHost}:${httpPort}/health`;
  const healthy = await waitForHealth(healthUrl);

  console.log("\n[dev] Agent Control Plane dev stack started");
  console.log(`[dev] session: ${sessionPath}`);
  console.log(`[dev] health: ${healthUrl} ${healthy ? "(ok)" : "(not ready yet)"}`);
  console.log(`[dev] control-plane pid: ${session.processes["control-plane"].pid}`);
  console.log(`[dev] worker pid: ${session.processes.worker.pid}`);
  console.log(`[dev] logs: node scripts/logs.mjs`);
  console.log(`[dev] stop: node scripts/dev-down.mjs`);
  console.log("[dev] press Ctrl+C to stop all services\n");

  if (!healthy) {
    console.warn("[dev] health check timed out; inspect logs with: node scripts/logs.mjs --follow");
  }

  const activeSession = readActiveSession();

  const handleShutdown = async (signal) => {
    console.log(`\n[dev] received ${signal}; shutting down dev stack...`);
    if (activeSession) {
      await shutdownManagedProcesses(activeSession);
    }
    await runNodeScript("dev-down.mjs").catch(() => undefined);
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void handleShutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void handleShutdown("SIGTERM");
  });

  await new Promise(() => {
    // keep orchestrator alive until interrupted
  });
}

void main().catch((error) => {
  console.error(`[dev] failed to start dev stack: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
