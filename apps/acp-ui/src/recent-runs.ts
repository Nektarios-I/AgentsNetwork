import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface RecentRun {
  runId: string;
  taskId: string;
  objective: string;
  adapter: string;
  policy: string;
  submittedAt: string;
}

const MAX_RUNS = 100;
const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(packageRoot, "data");
const dataPath = join(dataDir, "recent-runs.json");

function ensureDataDir(): void {
  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }
}

export function readRecentRuns(): RecentRun[] {
  ensureDataDir();

  if (!existsSync(dataPath)) {
    return [];
  }

  try {
    const parsed = JSON.parse(readFileSync(dataPath, "utf8")) as { runs?: RecentRun[] };
    return Array.isArray(parsed.runs) ? parsed.runs : [];
  } catch {
    return [];
  }
}

export function appendRecentRun(entry: RecentRun): RecentRun[] {
  ensureDataDir();

  const runs = [entry, ...readRecentRuns().filter((run) => run.runId !== entry.runId)].slice(0, MAX_RUNS);
  writeFileSync(dataPath, `${JSON.stringify({ runs }, null, 2)}\n`, "utf8");
  return runs;
}

export function clearRecentRuns(): void {
  ensureDataDir();
  writeFileSync(dataPath, `${JSON.stringify({ runs: [] }, null, 2)}\n`, "utf8");
}
