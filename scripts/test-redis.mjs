import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import { waitForRedisReachable } from "./redis-local.mjs";

const REDIS_ARGS = ["--bind", "127.0.0.1", "--protected-mode", "yes", "--save", "", "--appendonly", "no"];

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function hasCommand(command, args) {
  return spawnSync(command, args, { stdio: "ignore", windowsHide: true, timeout: 20_000 }).status === 0;
}

function launch(port) {
  const args = ["--port", String(port), ...REDIS_ARGS];

  if (hasCommand("redis-server", ["--version"])) {
    const child = spawn("redis-server", args, { stdio: "ignore", windowsHide: true });
    return { source: "native", stop: () => child.kill() };
  }

  if (process.platform === "win32" && hasCommand("wsl", ["-e", "redis-server", "--version"])) {
    spawn("wsl", ["-e", "redis-server", ...args], { stdio: "ignore", windowsHide: true });
    return {
      source: "wsl",
      stop: () =>
        spawnSync("wsl", ["-e", "redis-cli", "-p", String(port), "shutdown", "nosave"], {
          stdio: "ignore",
          windowsHide: true,
          timeout: 15_000
        })
    };
  }

  if (hasCommand("docker", ["info"])) {
    const name = `acp-test-redis-${port}`;
    const run = ["run", "--rm", "-d", "--name", name, "-p", `127.0.0.1:${port}:6379`, "redis:7-alpine"];
    spawnSync("docker", run, { stdio: "ignore", windowsHide: true, timeout: 120_000 });
    return {
      source: "docker",
      stop: () => spawnSync("docker", ["stop", name], { stdio: "ignore", windowsHide: true, timeout: 30_000 })
    };
  }

  throw new Error("No Redis available for tests. Install redis-server (natively or in WSL), or start Docker.");
}

/** Start an empty, loopback-only Redis on a free port. It keeps no data. */
export async function startThrowawayRedis() {
  const port = await findFreePort();
  const { source, stop } = launch(port);

  if (!(await waitForRedisReachable("127.0.0.1", port, 20_000))) {
    stop();
    throw new Error(`Throwaway Redis (${source}) did not start on 127.0.0.1:${port}`);
  }

  return { url: `redis://127.0.0.1:${port}`, source, stop };
}
