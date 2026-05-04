import type { AgentAdapter } from "@acp/adapter-sdk";

export interface ContractHarnessResult {
  passed: boolean;
  checks: string[];
}

export async function validateAdapterContract(adapter: AgentAdapter): Promise<ContractHarnessResult> {
  const checks: string[] = [];

  const manifest = adapter.manifest();
  if (manifest.id && manifest.name && manifest.mode) {
    checks.push("manifest");
  }

  const health = await adapter.healthCheck();
  if (typeof health.healthy === "boolean") {
    checks.push("healthCheck");
  }

  return {
    passed: checks.length === 2,
    checks
  };
}
