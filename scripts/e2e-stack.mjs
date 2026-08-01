import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import { getProjectRoot, resolvePnpmInvocation } from "./resolve-pnpm.mjs";
import {
  buildRuntimeEnv,
  formatSessionId,
  getLogsRoot,
  isProcessAlive,
  terminateProcess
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

function checkTcpPort(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer();

    server.once("error", () => {
      resolve(false);
    });

    server.once("listening", () => {
      server.close(() => resolve(true));
    });

    server.listen(port, host);
  });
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

async function ensureInfrastructure(httpPort) {
  process.env.ACP_HTTP_PORT = String(httpPort);
  process.env.ACP_HTTP_HOST = process.env.ACP_HTTP_HOST ?? "127.0.0.1";

  if (!(await checkRedisReachable())) {
    await runNodeScript("dev-up.mjs");
    return;
  }

  const result = spawnSync(process.execPath, [join(getProjectRoot(), "scripts", "diagnose-startup.mjs"), "--phase", "ready"], {
    cwd: getProjectRoot(),
    encoding: "utf8",
    env: process.env
  });

  if (result.status !== 0) {
    throw new Error(`startup diagnostics failed:\n${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  }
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

async function waitForHealth(url, timeoutMs = 45_000) {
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

async function waitForProcessStartup(processes, timeoutMs = 20_000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const alive = Object.values(processes).every((entry) => isProcessAlive(entry.pid));
    if (!alive) {
      return false;
    }

    if (Date.now() - startedAt >= 3000) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return Object.values(processes).every((entry) => isProcessAlive(entry.pid));
}

export async function startE2eStack(options = {}) {
  const httpHost = options.httpHost ?? "127.0.0.1";
  const requestedPort = options.httpPort ?? Number.parseInt(process.env.ACP_E2E_HTTP_PORT ?? "3099", 10);
  const defaultStubEnvOverrides = {
    // Keep e2e deterministic: never depend on real GitHub/perplexity/cursor credentials.
    ACP_GITHUB_TOKEN: "",
    ACP_GITHUB_APP_ID: "",
    ACP_GITHUB_APP_PRIVATE_KEY: "",
    ACP_GITHUB_APP_INSTALLATION_ID: "",
    ACP_PERPLEXITY_API_KEY: "",
    ACP_CURSOR_API_KEY: "",
    // In tests we want unsigned webhooks to be accepted unless the caller explicitly opts out.
    ACP_GITHUB_WEBHOOK_ALLOW_UNSIGNED: "true",
    ACP_GITHUB_WEBHOOK_SECRET: ""
  };
  const envOverrides = { ...defaultStubEnvOverrides, ...(options.envOverrides ?? {}) };

  if (!Number.isInteger(requestedPort) || requestedPort < 1) {
    throw new Error(`Invalid e2e HTTP port: ${requestedPort}`);
  }

  if (!(await checkTcpPort(httpHost, requestedPort))) {
    throw new Error(`E2E HTTP port ${httpHost}:${requestedPort} is not available`);
  }

  await ensureInfrastructure(requestedPort);

  const runtimeEnv = buildRuntimeEnv({
    ACP_HTTP_HOST: httpHost,
    ACP_HTTP_PORT: String(requestedPort),
    ACP_LOG_FORMAT: "json",
    NODE_ENV: "test",
    ...envOverrides
  });

  const sessionPath = join(getLogsRoot(), `e2e-${formatSessionId()}`);
  mkdirSync(sessionPath, { recursive: true });

  const processes = {
    "control-plane": startManagedApp("control-plane", "apps-control-plane", sessionPath, runtimeEnv),
    worker: startManagedApp("worker", "apps-worker", sessionPath, runtimeEnv)
  };

  const processesReady = await waitForProcessStartup(processes);
  if (!processesReady) {
    await stopE2eStack({ processes });
    throw new Error("E2E app processes exited during startup");
  }

  const baseUrl = `http://${httpHost}:${requestedPort}`;
  const healthy = await waitForHealth(`${baseUrl}/health`);

  if (!healthy) {
    await stopE2eStack({ processes });
    throw new Error(`E2E health check failed for ${baseUrl}/health`);
  }

  return {
    baseUrl,
    httpHost,
    httpPort: requestedPort,
    sessionPath,
    processes
  };
}

export async function stopE2eStack(stack) {
  if (!stack?.processes) {
    return;
  }

  for (const entry of Object.values(stack.processes)) {
    if (isProcessAlive(entry.pid)) {
      terminateProcess(entry.pid);
    }
  }
}
