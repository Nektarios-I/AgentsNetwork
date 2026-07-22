import { createConnection } from "node:net";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getRepoRoot } from "./repo-root.ts";

export interface DevSessionProcess {
  name?: string;
  pid: number;
  log?: string;
}

export interface DevSession {
  id: string;
  startedAt: string;
  httpHost: string;
  httpPort: string | number;
  redisUrl: string;
  sessionPath?: string;
  processes: Record<string, DevSessionProcess>;
}

interface DevSessionModule {
  readActiveSession: () => DevSession | null;
  isProcessAlive: (pid: number) => boolean;
  buildRuntimeEnv: (overrides?: Record<string, string>) => Record<string, string>;
}

let sessionModulePromise: Promise<DevSessionModule> | null = null;

async function loadDevSessionModule(): Promise<DevSessionModule> {
  if (!sessionModulePromise) {
    const repoRoot = getRepoRoot();
    const moduleUrl = pathToFileURL(join(repoRoot, "scripts/dev-session.mjs")).href;
    sessionModulePromise = import(moduleUrl) as Promise<DevSessionModule>;
  }

  return sessionModulePromise;
}

export async function readActiveSession(): Promise<DevSession | null> {
  const mod = await loadDevSessionModule();
  return mod.readActiveSession();
}

export async function isProcessAlive(pid: number): Promise<boolean> {
  const mod = await loadDevSessionModule();
  return mod.isProcessAlive(pid);
}

export async function buildRuntimeEnv(overrides: Record<string, string> = {}): Promise<Record<string, string>> {
  const mod = await loadDevSessionModule();
  return mod.buildRuntimeEnv(overrides);
}

export function checkRedisReachable(host = "127.0.0.1", port = 6379, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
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

export async function checkControlPlaneHealth(
  host: string,
  port: string | number,
  timeoutMs = 3000
): Promise<{ reachable: boolean; status: string | null }> {
  const url = `http://${host}:${port}/health`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!response.ok) {
      return { reachable: false, status: null };
    }

    const body = (await response.json()) as { status?: string };
    return { reachable: true, status: body.status ?? null };
  } catch {
    clearTimeout(timer);
    return { reachable: false, status: null };
  }
}
