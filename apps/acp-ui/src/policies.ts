import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listPolicyProfiles, resolveConfigDirectory } from "@acp/config-loader";

const POLICIES_DIR = join(resolveConfigDirectory(), "policies");
const POLICY_NAME_PATTERN = /^[a-z0-9-]+$/;

/** Only policies a task can use; other YAML files in the folder are not listed. */
export function listPolicyNames(): string[] {
  return listPolicyProfiles();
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
