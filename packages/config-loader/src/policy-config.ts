import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { PolicyConfigSchema, PolicyFileSchema, type ActivePolicy, type PolicyConfig } from "@acp/contracts";
import { parse as parseYaml } from "yaml";
import { resolveConfigDirectory } from "./config-directory.ts";

export type PolicyConfigErrorCode = "policy_directory_missing" | "policy_not_found" | "policy_invalid";

/** A run must never continue on a guessed policy, so every problem is an error. */
export class PolicyConfigError extends Error {
  readonly code: PolicyConfigErrorCode;
  readonly profileId: string;

  constructor(code: PolicyConfigErrorCode, profileId: string, message: string) {
    super(message);
    this.name = "PolicyConfigError";
    this.code = code;
    this.profileId = profileId;
  }
}

export interface LoadedPolicy {
  policy: PolicyConfig;
  active: ActivePolicy;
}

const PROFILE_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

function resolvePolicyDirectory(profileId: string, env: NodeJS.ProcessEnv): string {
  const directory = join(resolveConfigDirectory(env), "policies");
  if (!existsSync(directory)) {
    const hint = env.ACP_CONFIG_DIR?.trim()
      ? "Check ACP_CONFIG_DIR; it must point to a folder that contains policies/."
      : "Set ACP_CONFIG_DIR to the folder that contains policies/.";
    throw new PolicyConfigError("policy_directory_missing", profileId, `Policy folder not found: ${directory}. ${hint}`);
  }

  return directory;
}

function describeIssues(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  return issues.map((issue) => `${issue.path.map(String).join(".") || "(file)"}: ${issue.message}`).join("; ");
}

function readPolicyFile(profileId: string, filePath: string): LoadedPolicy {
  const raw = readFileSync(filePath, "utf8");
  let document: unknown;

  try {
    document = parseYaml(raw);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new PolicyConfigError("policy_invalid", profileId, `Policy "${profileId}" is not valid YAML: ${reason}`);
  }

  const file = PolicyFileSchema.safeParse(document);
  if (!file.success) {
    throw new PolicyConfigError(
      "policy_invalid",
      profileId,
      `Policy "${profileId}" is invalid: ${describeIssues(file.error.issues)}`
    );
  }

  const { policy: identity, ...settings } = file.data;
  if (identity.id !== profileId) {
    throw new PolicyConfigError(
      "policy_invalid",
      profileId,
      `Policy file ${basename(filePath)} declares id "${identity.id}"; it must match the file name.`
    );
  }

  return {
    policy: PolicyConfigSchema.parse({ ...identity, ...settings }),
    active: {
      id: identity.id,
      source: `policies/${basename(filePath)}`,
      digest: createHash("sha256").update(raw.replaceAll("\r\n", "\n")).digest("hex").slice(0, 12)
    }
  };
}

/** Names of the policies a task can use. Other YAML files in the folder are left out. */
export function listPolicyProfiles(env: NodeJS.ProcessEnv = process.env): string[] {
  const directory = resolvePolicyDirectory("(list)", env);

  return readdirSync(directory)
    .filter((name) => name.endsWith(".yaml"))
    .map((name) => name.slice(0, -".yaml".length))
    .filter((profileId) => {
      try {
        readPolicyFile(profileId, join(directory, `${profileId}.yaml`));
        return true;
      } catch {
        return false;
      }
    })
    .sort();
}

export function loadPolicy(profileId: string, env: NodeJS.ProcessEnv = process.env): LoadedPolicy {
  const directory = resolvePolicyDirectory(profileId, env);
  const filePath = join(directory, `${profileId}.yaml`);

  if (!PROFILE_ID_PATTERN.test(profileId) || !existsSync(filePath)) {
    throw new PolicyConfigError(
      "policy_not_found",
      profileId,
      `Policy "${profileId}" was not found. Available policies: ${listPolicyProfiles(env).join(", ") || "(none)"}.`
    );
  }

  return readPolicyFile(profileId, filePath);
}

export function resolvePolicyConfig(profileId: string, env: NodeJS.ProcessEnv = process.env): PolicyConfig {
  return loadPolicy(profileId, env).policy;
}
