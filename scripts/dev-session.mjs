import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { getProjectRoot } from "./resolve-pnpm.mjs";

const SESSION_POINTER = "current.json";

export function getLogsRoot() {
  return join(getProjectRoot(), "logs");
}

export function getSessionPointerPath() {
  return join(getLogsRoot(), SESSION_POINTER);
}

export function formatSessionId(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join("");
}

export function readActiveSession() {
  const pointerPath = getSessionPointerPath();
  if (!existsSync(pointerPath)) {
    return null;
  }

  const pointer = JSON.parse(readFileSync(pointerPath, "utf8"));
  const sessionPath = join(getLogsRoot(), pointer.sessionDir);

  if (!existsSync(sessionPath)) {
    return null;
  }

  const session = JSON.parse(readFileSync(join(sessionPath, "session.json"), "utf8"));
  return { ...session, sessionPath };
}

export function writeActiveSession(session) {
  const logsRoot = getLogsRoot();
  mkdirSync(logsRoot, { recursive: true });

  const sessionDirName = `dev-${session.id}`;
  const sessionPath = join(logsRoot, sessionDirName);
  mkdirSync(sessionPath, { recursive: true });

  writeFileSync(join(sessionPath, "session.json"), `${JSON.stringify(session, null, 2)}\n`, "utf8");
  writeFileSync(
    getSessionPointerPath(),
    `${JSON.stringify({ sessionDir: sessionDirName, updatedAt: new Date().toISOString() }, null, 2)}\n`,
    "utf8"
  );

  return sessionPath;
}

export function clearActiveSession() {
  const pointerPath = getSessionPointerPath();
  if (existsSync(pointerPath)) {
    rmSync(pointerPath, { force: true });
  }
}

export function isProcessAlive(pid) {
  if (!pid || pid <= 0) {
    return false;
  }

  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM";
  }
}

export function terminateProcess(pid) {
  if (!pid || pid <= 0) {
    return;
  }

  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
      encoding: "utf8",
      windowsHide: true
    });
    return;
  }

  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // process already exited
    }
  }
}

export function loadProjectEnv() {
  const envPath = join(getProjectRoot(), ".env");
  if (!existsSync(envPath)) {
    return {};
  }

  const values = {};

  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const index = trimmed.indexOf("=");
    if (index === -1) {
      continue;
    }

    const key = trimmed.slice(0, index).trim();
    const rawValue = trimmed.slice(index + 1).trim();
    values[key] = rawValue.replace(/^['"]|['"]$/g, "");
  }

  return values;
}

function readRedisOverride() {
  const overridePath = join(getLogsRoot(), "redis-url.override");
  if (!existsSync(overridePath)) {
    return undefined;
  }

  return readFileSync(overridePath, "utf8").trim() || undefined;
}

/**
 * Precedence, highest first: explicit overrides, the shell environment, the
 * Redis recovery override, .env, built-in defaults. The shell must win over
 * .env so that an isolated test stack cannot reach the developer's Redis.
 */
export function buildRuntimeEnv(overrides = {}) {
  const env = { ...loadProjectEnv(), ...process.env };

  return {
    ...env,
    ACP_LOG_FORMAT: env.ACP_LOG_FORMAT ?? "pretty",
    NODE_ENV: env.NODE_ENV ?? "development",
    ACP_REDIS_URL:
      process.env.ACP_REDIS_URL ?? readRedisOverride() ?? env.ACP_REDIS_URL ?? "redis://127.0.0.1:6379",
    ACP_HTTP_HOST: env.ACP_HTTP_HOST ?? "127.0.0.1",
    ACP_HTTP_PORT: env.ACP_HTTP_PORT ?? "3000",
    ...overrides
  };
}

/** Undefined when the session is over; its record stays behind when the machine or the stack stops. */
export function sessionBaseUrl(session) {
  if (!session?.httpHost || !session.httpPort) {
    return undefined;
  }
  const control_plane = session.processes?.["control-plane"];
  return control_plane && !isProcessAlive(control_plane.pid) ? undefined : `http://${session.httpHost}:${session.httpPort}`;
}
