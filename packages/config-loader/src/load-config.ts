import { readFileSync } from "node:fs";
import { validatePolicyConfig } from "./config-validator.ts";

export interface LoadedAppConfig {
  raw: string;
  parsed: Record<string, unknown>;
}

function parseSimpleKeyValueDocument(raw: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, colonIndex).trim();
    const value = trimmed.slice(colonIndex + 1).trim().replace(/^"|"$/g, "");
    if (key) {
      result[key] = value;
    }
  }

  return result;
}

export function loadAppConfig(filePath: string): LoadedAppConfig {
  const raw = readFileSync(filePath, "utf8");
  return {
    raw,
    parsed: parseSimpleKeyValueDocument(raw)
  };
}

export function loadAndValidatePolicyConfig(filePath: string) {
  const raw = readFileSync(filePath, "utf8");
  const parsed = parseSimpleKeyValueDocument(raw);
  return validatePolicyConfig(parsed);
}
