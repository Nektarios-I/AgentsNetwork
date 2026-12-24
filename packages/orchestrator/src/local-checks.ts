import type { EvidenceBundle } from "@acp/contracts";

export interface LocalCheckResult {
  passed: boolean;
  failures: string[];
  checked_at: string;
}

const MAX_FAILURE_OUTPUT_CHARS = 2_000;

/** Judges recorded results only. Words such as "error" in logs or output prove nothing. */
export function evaluate_local_checks(evidence: EvidenceBundle): LocalCheckResult {
  const failures: string[] = [];

  if (evidence.level === "minimal") {
    failures.push("Evidence level is minimal; collect more evidence before reviewer call.");
  }

  for (const check of evidence.checks ?? []) {
    if (check.status === "passed") {
      continue;
    }

    const result = check.status === "timed_out" ? "timed out" : `failed with exit code ${check.exit_code ?? "unknown"}`;
    const output = check.output.slice(-MAX_FAILURE_OUTPUT_CHARS);
    failures.push(`Local check "${check.command}" ${result}.${output ? `\nEnd of its output:\n${output}` : ""}`);
  }

  return { passed: failures.length === 0, failures, checked_at: new Date().toISOString() };
}
