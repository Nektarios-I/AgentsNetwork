import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getRepoRoot } from "./repo-root.ts";

const POLICIES_DIR = join(getRepoRoot(), "config", "policies");
const POLICY_NAME_PATTERN = /^[a-z0-9-]+$/;

export function listPolicyNames(): string[] {
  if (!existsSync(POLICIES_DIR)) {
    return [];
  }

  return readdirSync(POLICIES_DIR)
    .filter((name) => name.endsWith(".yaml"))
    .map((name) => name.replace(/\.yaml$/, ""))
    .filter((name) => POLICY_NAME_PATTERN.test(name))
    .sort();
}

export function readPolicyYaml(name: string): { ok: true; name: string; content: string } | { ok: false; error: string } {
  if (!POLICY_NAME_PATTERN.test(name)) {
    return { ok: false, error: "invalid policy name" };
  }

  const filePath = join(POLICIES_DIR, `${name}.yaml`);
  if (!existsSync(filePath)) {
    return { ok: false, error: "policy not found" };
  }

  return {
    ok: true,
    name,
    content: readFileSync(filePath, "utf8")
  };
}
