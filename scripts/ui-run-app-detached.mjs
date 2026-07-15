#!/usr/bin/env node

/**
 * Start a single app (control-plane or worker) detached into the active dev session.
 * Creates a session if none exists. Used by acp-ui Stack screen.
 *
 * Usage: node scripts/ui-run-app-detached.mjs <control-plane|worker>
 */

import { spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { getProjectRoot, resolvePnpmInvocation } from "./resolve-pnpm.mjs";
import {
  buildRuntimeEnv,
  formatSessionId,
  getLogsRoot,
  isProcessAlive,
  readActiveSession,
  writeActiveSession
} from "./dev-session.mjs";

const APP_ARG = process.argv[2];
const APP_FILTERS = {
  "control-plane": "apps-control-plane",
  worker: "apps-worker"
};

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

async function waitForProcessAlive(pid, timeoutMs = 5000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (isProcessAlive(pid)) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  return isProcessAlive(pid);
}

async function waitForHealth(url, timeoutMs = 30000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return true;
      }
    } catch {
      // retry
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return false;
}

async function main() {
  if (!APP_ARG || !Object.hasOwn(APP_FILTERS, APP_ARG)) {
    console.error("Usage: node scripts/ui-run-app-detached.mjs <control-plane|worker>");
    process.exit(1);
  }

  await runNodeScript("dev-up.mjs");

  const runtimeEnv = buildRuntimeEnv();
  const httpHost = runtimeEnv.ACP_HTTP_HOST;
  const httpPort = runtimeEnv.ACP_HTTP_PORT;
  let session = readActiveSession();

  if (!session) {
    const sessionId = formatSessionId();
    const sessionPath = join(getLogsRoot(), `dev-${sessionId}`);
    mkdirSync(sessionPath, { recursive: true });

    session = {
      id: sessionId,
      startedAt: new Date().toISOString(),
      httpHost,
      httpPort,
      redisUrl: runtimeEnv.ACP_REDIS_URL,
      processes: {}
    };
  }

  const sessionPath = session.sessionPath ?? join(getLogsRoot(), `dev-${session.id}`);
  mkdirSync(sessionPath, { recursive: true });

  const existing = session.processes[APP_ARG];
  if (existing && isProcessAlive(existing.pid)) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          message: `${APP_ARG} already running`,
          app: APP_ARG,
          pid: existing.pid,
          sessionId: session.id
        },
        null,
        2
      )
    );
    return;
  }

  session.processes[APP_ARG] = startManagedApp(APP_ARG, APP_FILTERS[APP_ARG], sessionPath, runtimeEnv);
  writeActiveSession(session);

  const alive = await waitForProcessAlive(session.processes[APP_ARG].pid);
  if (!alive) {
    console.error(`[ui-run-app-detached] ${APP_ARG} exited during startup`);
    process.exit(1);
  }

  let healthy = null;
  if (APP_ARG === "control-plane") {
    const healthUrl = `http://${httpHost}:${httpPort}/health`;
    healthy = await waitForHealth(healthUrl);
  }

  console.error(`[ui-run-app-detached] started ${APP_ARG} pid ${session.processes[APP_ARG].pid}`);

  console.log(
    JSON.stringify(
      {
        ok: true,
        app: APP_ARG,
        pid: session.processes[APP_ARG].pid,
        sessionId: session.id,
        log: session.processes[APP_ARG].log,
        healthOk: healthy
      },
      null,
      2
    )
  );
}

void main().catch((error) => {
  console.error(`[ui-run-app-detached] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
