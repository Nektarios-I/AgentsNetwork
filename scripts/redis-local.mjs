#!/usr/bin/env node

/**
 * Shared Redis helpers for local Windows/WSL and Linux/Docker workflows.
 * Ensures Windows processes can reach Redis on 127.0.0.1:6379 even when
 * the WSL redis-server is loopback-bound (common Ubuntu default).
 *
 * Uses `sudo -n` so UI/CLI never hang on an interactive password prompt.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import net from "node:net";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { getProjectRoot } from "./resolve-pnpm.mjs";

export const DEFAULT_REDIS_HOST = "127.0.0.1";
export const DEFAULT_REDIS_PORT = 6379;
export const USER_REDIS_PORT = 6380;

const WSL_TIMEOUT_MS = 20_000;
const REDIS_URL_OVERRIDE_PATH = () => join(getProjectRoot(), "logs", "redis-url.override");

export function readRedisUrlOverride() {
  const path = REDIS_URL_OVERRIDE_PATH();
  if (!existsSync(path)) {
    return null;
  }

  const value = readFileSync(path, "utf8").trim();
  return value.length > 0 ? value : null;
}

export function writeRedisUrlOverride(redisUrl) {
  const path = REDIS_URL_OVERRIDE_PATH();
  mkdirSync(join(getProjectRoot(), "logs"), { recursive: true });
  writeFileSync(path, `${redisUrl}\n`, "utf8");
}

export function clearRedisUrlOverride() {
  const path = REDIS_URL_OVERRIDE_PATH();
  if (existsSync(path)) {
    rmSync(path, { force: true });
  }
}

export function checkRedisReachable(host = DEFAULT_REDIS_HOST, port = DEFAULT_REDIS_PORT, timeoutMs = 1500) {
  return new Promise((resolveCheck) => {
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolveCheck(false);
    }, timeoutMs);

    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolveCheck(true);
    });

    socket.once("error", () => {
      clearTimeout(timer);
      resolveCheck(false);
    });
  });
}

function wait(ms) {
  return new Promise((resolveWait) => setTimeout(resolveWait, ms));
}

export async function waitForRedisReachable(
  host = DEFAULT_REDIS_HOST,
  port = DEFAULT_REDIS_PORT,
  timeoutMs = 15000
) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (await checkRedisReachable(host, port)) {
      return true;
    }

    await wait(500);
  }

  return false;
}

export function parseRedisEndpoint(redisUrl = `redis://${DEFAULT_REDIS_HOST}:${DEFAULT_REDIS_PORT}`) {
  const parsed = new URL(redisUrl);
  const port = Number.parseInt(parsed.port || String(DEFAULT_REDIS_PORT), 10);

  return {
    url: redisUrl,
    host: parsed.hostname || DEFAULT_REDIS_HOST,
    port: Number.isInteger(port) ? port : DEFAULT_REDIS_PORT
  };
}

function runWsl(bashCommand, timeoutMs = WSL_TIMEOUT_MS) {
  return spawnSync("wsl", ["-e", "bash", "-lc", bashCommand], {
    encoding: "utf8",
    windowsHide: true,
    timeout: timeoutMs
  });
}

export function getWslIp() {
  const result = runWsl("hostname -I", 10_000);
  if (result.status !== 0) {
    return null;
  }

  const ip = (result.stdout ?? "").trim().split(/\s+/)[0];
  return ip || null;
}

function wslRedisPing() {
  const result = runWsl("redis-cli ping", 10_000);
  return {
    ok: result.status === 0 && (result.stdout ?? "").includes("PONG"),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim(),
    timedOut: Boolean(result.error && result.error.code === "ETIMEDOUT")
  };
}

function startRedisViaWsl() {
  // Non-interactive sudo only - never block the UI on a password prompt.
  const result = runWsl("sudo -n service redis-server start >/dev/null 2>&1; redis-cli ping", 25_000);
  return {
    ok: result.status === 0 && (result.stdout ?? "").includes("PONG"),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim(),
    timedOut: Boolean(result.error && result.error.code === "ETIMEDOUT")
  };
}

function startRedisViaService() {
  const result = spawnSync(
    "bash",
    ["-lc", "sudo -n service redis-server start || redis-server --daemonize yes; redis-cli ping"],
    { encoding: "utf8", windowsHide: true, timeout: 25_000 }
  );

  return {
    ok: result.status === 0 && (result.stdout ?? "").includes("PONG"),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim()
  };
}

function startRedisViaDocker() {
  const result = spawnSync("docker", ["compose", "up", "-d", "redis"], {
    cwd: getProjectRoot(),
    encoding: "utf8",
    stdio: "pipe",
    shell: process.platform === "win32",
    windowsHide: true,
    timeout: 45_000
  });

  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim()
  };
}

/**
 * Open WSL Redis bind so Windows can reach it via localhost relay and/or WSL IP.
 * Backs up redis.conf once, then restarts the service. Requires passwordless sudo (`sudo -n`).
 */
function openWslRedisBindForWindows() {
  const script = [
    "set -e",
    "CONF=/etc/redis/redis.conf",
    'if [ ! -f "$CONF" ]; then echo "missing $CONF"; exit 1; fi',
    'if ! sudo -n true >/dev/null 2>&1; then echo "sudo -n unavailable (passwordless sudo required for bind fix)"; exit 2; fi',
    'if [ ! -f "${CONF}.acp-bak" ]; then sudo -n cp "$CONF" "${CONF}.acp-bak"; fi',
    "sudo -n sed -i -E 's/^bind .*/bind 0.0.0.0 ::1/' \"$CONF\"",
    "sudo -n sed -i -E 's/^protected-mode yes/protected-mode no/' \"$CONF\"",
    "sudo -n service redis-server restart",
    "sleep 1",
    "redis-cli ping",
    "ss -ltn | grep 6379 || true"
  ].join(" && ");

  const result = runWsl(script, 40_000);
  return {
    ok: result.status === 0 && (result.stdout ?? "").includes("PONG"),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim(),
    timedOut: Boolean(result.error && result.error.code === "ETIMEDOUT")
  };
}

function setupWindowsPortProxy(wslIp, port = DEFAULT_REDIS_PORT) {
  if (!wslIp) {
    return { ok: false, output: "no WSL IP" };
  }

  spawnSync(
    "netsh",
    ["interface", "portproxy", "delete", "v4tov4", `listenaddress=${DEFAULT_REDIS_HOST}`, `listenport=${port}`],
    { encoding: "utf8", windowsHide: true, timeout: 5_000 }
  );

  const add = spawnSync(
    "netsh",
    [
      "interface",
      "portproxy",
      "add",
      "v4tov4",
      `listenaddress=${DEFAULT_REDIS_HOST}`,
      `listenport=${port}`,
      `connectaddress=${wslIp}`,
      `connectport=${port}`
    ],
    { encoding: "utf8", windowsHide: true, timeout: 5_000 }
  );

  const output = `${add.stdout ?? ""}${add.stderr ?? ""}`.trim();
  return {
    ok: add.status === 0,
    output:
      output ||
      (add.status === 0
        ? `portproxy ${DEFAULT_REDIS_HOST}:${port} -> ${wslIp}:${port}`
        : "portproxy failed (Administrator shell may be required)")
  };
}

/**
 * Start a user-owned Redis in WSL on 6380 bound to 0.0.0.0 (no sudo).
 * Windows can reach it via the WSL eth IP.
 */
function startUserRedisInWsl() {
  const script = [
    "set -e",
    'mkdir -p "$HOME/.acp-redis"',
    'if redis-cli -p 6380 ping 2>/dev/null | grep -q PONG; then echo PONG; exit 0; fi',
    'redis-server --daemonize yes --port 6380 --bind 0.0.0.0 --protected-mode no --dir "$HOME/.acp-redis" --dbfilename dump.rdb',
    "sleep 1",
    "redis-cli -p 6380 ping",
    "ss -ltn | grep 6380 || true"
  ].join(" && ");

  const result = runWsl(script, 30_000);
  return {
    ok: result.status === 0 && (result.stdout ?? "").includes("PONG"),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim(),
    timedOut: Boolean(result.error && result.error.code === "ETIMEDOUT")
  };
}

/**
 * Ensure Redis is reachable from this host on 127.0.0.1:6379.
 * @returns {Promise<{ ok: boolean, message: string, steps: string[] }>}
 */
export async function ensureRedisReachable(options = {}) {
  const host = options.host ?? DEFAULT_REDIS_HOST;
  const port = options.port ?? DEFAULT_REDIS_PORT;
  const log = options.log ?? ((message) => console.error(message));
  const steps = [];

  if (await checkRedisReachable(host, port)) {
    return {
      ok: true,
      message: `Redis already reachable on ${host}:${port}`,
      redisUrl: `redis://${host}:${port}`,
      steps
    };
  }

  steps.push("not-reachable");
  log(`[redis-local] Redis not reachable on ${host}:${port}; attempting start helpers...`);

  if (process.platform === "win32") {
    const inside = wslRedisPing();
    steps.push(inside.ok ? "wsl-pong" : "wsl-no-pong");
    log(`[redis-local] WSL redis-cli ping: ${inside.ok ? "PONG" : "failed"}`);

    if (!inside.ok) {
      const wslStart = startRedisViaWsl();
      steps.push(wslStart.ok ? "wsl-start-ok" : "wsl-start-failed");
      log(`[redis-local] WSL redis start: ${wslStart.ok ? "ok" : "failed"}`);
      if (!wslStart.ok && wslStart.output) {
        log(`[redis-local] ${wslStart.output}`);
      }
      if (wslStart.timedOut) {
        log("[redis-local] WSL start timed out (sudo password prompt?). Use passwordless sudo or start Redis manually.");
      }
    }

    // Initial Windows connect failed. Prefer a durable endpoint over flaky localhost relay.
    if (inside.ok || steps.includes("wsl-start-ok")) {
      log("[redis-local] Opening WSL Redis bind for Windows access (sudo -n)...");
      const opened = openWslRedisBindForWindows();
      steps.push(opened.ok ? "wsl-bind-opened" : "wsl-bind-failed");
      if (opened.output) {
        log(`[redis-local] ${opened.output}`);
      }

      const wslIpForProxy = getWslIp();
      if (opened.ok && wslIpForProxy) {
        const proxy = setupWindowsPortProxy(wslIpForProxy, port);
        steps.push(proxy.ok ? "portproxy-ok" : "portproxy-skipped");
        log(`[redis-local] portproxy: ${proxy.output}`);
      }

      if (opened.ok && (await waitForRedisReachable(host, port, 8_000))) {
        clearRedisUrlOverride();
        return {
          ok: true,
          message: `Redis reachable on ${host}:${port} after WSL bind fix`,
          redisUrl: `redis://${host}:${port}`,
          steps
        };
      }

      log("[redis-local] Starting user-space WSL Redis on 0.0.0.0:6380 (no sudo)...");
      const userRedis = startUserRedisInWsl();
      steps.push(userRedis.ok ? "user-redis-ok" : "user-redis-failed");
      if (userRedis.output) {
        log(`[redis-local] ${userRedis.output}`);
      }

      const wslIp = getWslIp();
      if (userRedis.ok && wslIp && (await waitForRedisReachable(wslIp, USER_REDIS_PORT, 8_000))) {
        const redisUrl = `redis://${wslIp}:${USER_REDIS_PORT}`;
        writeRedisUrlOverride(redisUrl);
        steps.push("redis-url-override-written");
        log(`[redis-local] Wrote Redis URL override: ${redisUrl}`);
        log("[redis-local] Restart control-plane/worker (or Start stack) so apps pick up the override.");
        return {
          ok: true,
          message: `Redis reachable via override ${redisUrl}`,
          redisUrl,
          steps
        };
      }
    }
  } else {
    const serviceStart = startRedisViaService();
    steps.push(serviceStart.ok ? "service-start-ok" : "service-start-failed");
  }

  if (await waitForRedisReachable(host, port, 10_000)) {
    return {
      ok: true,
      message: `Redis reachable on ${host}:${port}`,
      redisUrl: `redis://${host}:${port}`,
      steps
    };
  }

  log("[redis-local] Trying Docker Compose redis...");
  const docker = startRedisViaDocker();
  steps.push(docker.ok ? "docker-ok" : "docker-failed");
  if (!docker.ok && docker.output) {
    log(`[redis-local] ${docker.output}`);
  }

  if (await waitForRedisReachable(host, port, 15_000)) {
    return {
      ok: true,
      message: `Redis reachable on ${host}:${port}`,
      redisUrl: `redis://${host}:${port}`,
      steps
    };
  }

  return {
    ok: false,
    message: `Redis not reachable on ${host}:${port}`,
    steps
  };
}

export function redisEnsureHint() {
  if (process.platform === "win32") {
    return [
      'wsl -e bash -lc "sudo service redis-server start && redis-cli ping"',
      'wsl -e bash -lc "sudo sed -i -E \'s/^bind .*/bind 0.0.0.0 ::1/\' /etc/redis/redis.conf && sudo sed -i -E \'s/^protected-mode yes/protected-mode no/\' /etc/redis/redis.conf && sudo service redis-server restart"',
      "node scripts/ui-redis-start.mjs   # may start user Redis on WSL :6380 and write logs/redis-url.override",
      "docker compose up -d redis"
    ];
  }

  return ["sudo service redis-server start", "docker compose up -d redis"];
}

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  void ensureRedisReachable()
    .then((result) => {
      console.log(JSON.stringify({ ok: result.ok, message: result.message, steps: result.steps }));
      if (!result.ok) {
        for (const hint of redisEnsureHint()) {
          console.error(`[redis-local] hint: ${hint}`);
        }
      }
      process.exit(result.ok ? 0 : 1);
    })
    .catch((error) => {
      console.error(`[redis-local] ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    });
}
