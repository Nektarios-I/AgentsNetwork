#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import net from "node:net";
import { resolvePnpmInvocation, runPnpm } from "./resolve-pnpm.mjs";

function parseRuntimeEnvironment(env) {
  const redisUrl = env.ACP_REDIS_URL ?? env.REDIS_URL ?? "redis://127.0.0.1:6379";
  const httpHost = env.ACP_HTTP_HOST ?? env.HOST ?? "127.0.0.1";
  const httpPortText = env.ACP_HTTP_PORT ?? env.PORT ?? "3000";
  const httpPort = Number.parseInt(httpPortText, 10);

  if (!Number.isInteger(httpPort) || httpPort < 1 || httpPort > 65535) {
    throw new Error(`Invalid HTTP port "${httpPortText}". Expected a TCP port between 1 and 65535.`);
  }

  let redisHost = "localhost";
  let redisPort = 6379;

  try {
    const parsedRedisUrl = new URL(redisUrl);
    redisHost = parsedRedisUrl.hostname;
    redisPort = Number.parseInt(parsedRedisUrl.port || "6379", 10);
  } catch {
    throw new Error(`Invalid Redis URL "${redisUrl}". Expected a redis:// URL.`);
  }

  if (!Number.isInteger(redisPort) || redisPort < 1 || redisPort > 65535) {
    throw new Error(`Invalid Redis port in URL "${redisUrl}". Expected a TCP port between 1 and 65535.`);
  }

  return {
    redisUrl,
    httpHost,
    httpPort,
    redisHost,
    redisPort
  };
}

function checkCommand(command, args = []) {
  const shellCommand = [command, ...args].join(" ");
  const result = process.platform === "win32"
    ? spawnSync("cmd", ["/d", "/s", "/c", shellCommand], { encoding: "utf8", windowsHide: true })
    : spawnSync(command, args, { encoding: "utf8", windowsHide: true });

  if (result.error) {
    return {
      ok: false,
      output: result.error.message
    };
  }

  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim()
  };
}

function checkProjectPnpm() {
  const invocation = resolvePnpmInvocation();
  const result = runPnpm(["-v"]);

  if (result.status !== 0) {
    return {
      ok: false,
      output: `${invocation.source} pnpm unavailable: ${(result.stderr ?? result.stdout ?? "").trim()}`
    };
  }

  return {
    ok: true,
    output: `${invocation.source} pnpm ${(result.stdout ?? "").trim()}`
  };
}

function checkWslAvailability() {
  if (process.platform !== "win32") {
    return { ok: true, output: "not required on this platform" };
  }

  const result = checkCommand("wsl", ["-e", "bash", "-lc", "echo wsl-ok"]);
  return {
    ok: result.ok,
    output: result.ok ? "WSL available" : result.output
  };
}

function checkTcpPort(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer();

    server.once("error", (error) => {
      resolve({ ok: false, output: error instanceof Error ? error.message : String(error) });
    });

    server.once("listening", () => {
      server.close(() => {
        resolve({ ok: true, output: `${host}:${port} is available` });
      });
    });

    server.listen(port, host);
  });
}

function checkTcpReachability(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const timeout = setTimeout(() => {
      socket.destroy();
      resolve({ ok: false, output: `timeout connecting to ${host}:${port}` });
    }, 1500);

    socket.once("connect", () => {
      clearTimeout(timeout);
      socket.end();
      resolve({ ok: true, output: `${host}:${port} is reachable` });
    });

    socket.once("error", (error) => {
      clearTimeout(timeout);
      resolve({ ok: false, output: error instanceof Error ? error.message : String(error) });
    });
  });
}

function parsePhase(argv) {
  const explicitPhase = argv.find((value) => value.startsWith("--phase="));

  if (explicitPhase) {
    return explicitPhase.slice("--phase=".length) || "ready";
  }

  const phaseIndex = argv.indexOf("--phase");
  if (phaseIndex !== -1) {
    return argv[phaseIndex + 1] ?? "ready";
  }

  return "ready";
}

async function main() {
  const phase = parsePhase(process.argv.slice(2));
  const runtime = parseRuntimeEnvironment(process.env);

  const preflightChecks = [
    ["node", { ok: Number.parseInt(process.versions.node.split(".")[0], 10) >= 18, output: `node ${process.versions.node}` }, "Node.js", true],
    ["project-pnpm", checkProjectPnpm(), "Project-local pnpm", true],
    ["http-port", await checkTcpPort(runtime.httpHost, runtime.httpPort), "HTTP port availability", true],
    ["wsl", checkWslAvailability(), "WSL availability (Windows helper)", false],
    ["global-pnpm", checkCommand("pnpm", ["-v"]), "Global pnpm CLI (optional)", false],
    ["docker-cli", checkCommand("docker", ["--version"]), "Docker CLI (optional)", false],
    ["docker-daemon", checkCommand("docker", ["info"]), "Docker daemon (optional)", false]
  ];

  const readyChecks = [
    ["redis-connectivity", await checkTcpReachability(runtime.redisHost, runtime.redisPort), "Redis connectivity", true]
  ];

  const selectedChecks = phase === "preflight" ? preflightChecks : [...preflightChecks, ...readyChecks];
  const failures = [];
  const warnings = [];

  console.log("Startup diagnosis");
  console.log(`- phase: ${phase}`);
  console.log(`- platform: ${process.platform}`);
  console.log(`- redisUrl: ${runtime.redisUrl}`);
  console.log(`- httpHost: ${runtime.httpHost}`);
  console.log(`- httpPort: ${runtime.httpPort}`);
  console.log(`- redisHost: ${runtime.redisHost}`);
  console.log(`- redisPort: ${runtime.redisPort}`);

  for (const [name, result, label, required] of selectedChecks) {
    const status = result.ok ? "ok" : required ? "fail" : "warn";
    console.log(`- ${status}: ${label} -> ${result.output}`);

    if (!result.ok) {
      if (required) {
        failures.push(name);
      } else {
        warnings.push(name);
      }
    }
  }

  if (failures.length > 0) {
    console.log("\nSuggested commands:");
    console.log("- node scripts/bootstrap.mjs");
    console.log("- node scripts/dev-up.mjs");
    if (process.platform === "win32") {
      console.log("- node scripts/ui-redis-start.mjs");
      console.log("- wsl -e bash -lc \"sudo service redis-server start\"");
    } else {
      console.log("- docker compose up -d redis");
      console.log("- sudo service redis-server start");
    }
    console.log("- node scripts/run-app.mjs control-plane");
    console.log("- node scripts/run-app.mjs worker");
    process.exit(1);
  }

  if (warnings.length > 0) {
    console.log(`\nOptional checks reported warnings: ${warnings.join(", ")}`);
  }

  console.log("\nStartup checks passed.");
}

void main();
