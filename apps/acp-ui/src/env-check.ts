import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getRepoRoot } from "./repo-root.ts";

export interface EnvVarStatus {
  key: string;
  present: boolean;
  hasValue: boolean;
  category: "core" | "integration" | "optional";
}

const INTEGRATION_KEYS = new Set([
  "ACP_GITHUB_TOKEN",
  "ACP_GITHUB_WEBHOOK_SECRET",
  "ACP_PERPLEXITY_API_KEY",
  "ACP_CURSOR_API_KEY",
  "ACP_GITHUB_APP_ID"
]);

function parseEnvKeys(filePath: string): Map<string, string> {
  const values = new Map<string, string>();

  if (!existsSync(filePath)) {
    return values;
  }

  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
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
    values.set(key, rawValue.replace(/^['"]|['"]$/g, ""));
  }

  return values;
}

function categorizeKey(key: string): EnvVarStatus["category"] {
  if (INTEGRATION_KEYS.has(key) || key.includes("TOKEN") || key.includes("SECRET") || key.includes("API_KEY")) {
    return "integration";
  }

  if (key.startsWith("ACP_") || key === "NODE_ENV" || key === "PORT" || key === "REDIS_URL") {
    return "core";
  }

  return "optional";
}

export function checkEnvironment(): {
  envFileExists: boolean;
  exampleFileExists: boolean;
  variables: EnvVarStatus[];
} {
  const repoRoot = getRepoRoot();
  const envPath = join(repoRoot, ".env");
  const examplePath = join(repoRoot, ".env.example");
  const exampleKeys = parseEnvKeys(examplePath);
  const envValues = parseEnvKeys(envPath);

  const keys = exampleKeys.size > 0 ? [...exampleKeys.keys()] : [...envValues.keys()];

  const variables = keys.sort().map((key) => {
    const value = envValues.get(key) ?? "";
    return {
      key,
      present: envValues.has(key),
      hasValue: value.length > 0,
      category: categorizeKey(key)
    };
  });

  return {
    envFileExists: existsSync(envPath),
    exampleFileExists: existsSync(examplePath),
    variables
  };
}
