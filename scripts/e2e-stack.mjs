import { spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import { getProjectRoot, resolvePnpmInvocation } from "./resolve-pnpm.mjs";
import {
  formatSessionId,
  getLogsRoot,
  isProcessAlive,
  terminateProcess
} from "./dev-session.mjs";
import { checkRedisReachable, parseRedisEndpoint } from "./redis-local.mjs";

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

/**
 * The E2E stack never falls back to the developer's own Redis: queue names are
 * shared, so another stack's worker could take the test jobs.
 */
export function resolveE2eRedisUrl(env = process.env) {
  const redisUrl = env.ACP_E2E_REDIS_URL?.trim();
  if (!redisUrl) {
    throw new Error("ACP_E2E_REDIS_URL is not set. Run E2E with `pnpm test:e2e`, which starts a throwaway Redis.");
  }

  // Test files run in parallel, so each Vitest worker gets its own Redis database.
  const url = new URL(redisUrl);
  if (url.pathname.length <= 1 && env.VITEST_POOL_ID) {
    url.pathname = `/${Number.parseInt(env.VITEST_POOL_ID, 10) % 16}`;
  }

  return url.toString();
}

async function ensureInfrastructure(redisUrl) {
  const { host, port } = parseRedisEndpoint(redisUrl);
  if (!(await checkRedisReachable(host, port))) {
    throw new Error(`E2E Redis is not reachable on ${host}:${port}`);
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

  const redisUrl = options.redisUrl ?? resolveE2eRedisUrl();
  await ensureInfrastructure(redisUrl);

  // Never read .env here, and drop inherited ACP_* values: live keys, webhook
  // secrets or a developer Redis must not reach a test stack.
  const inheritedEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("ACP_")));
  const runtimeEnv = {
    ...inheritedEnv,
    ACP_REDIS_URL: redisUrl,
    ACP_HTTP_HOST: httpHost,
    ACP_HTTP_PORT: String(requestedPort),
    ACP_LOG_FORMAT: "json",
    NODE_ENV: "test",
    ...envOverrides
  };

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
