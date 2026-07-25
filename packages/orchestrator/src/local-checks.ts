import type { EvidenceBundle } from "@acp/contracts";

export interface LocalCheckResult {
  passed: boolean;
  failures: string[];
  checked_at: string;
}

const FAILURE_PATTERNS = [
  /\b(error|failed|failure)\b/i,
  /\bTEST(S)? FAILED\b/i,
  /\bTypeError\b/,
  /\bSyntaxError\b/,
  /\bELIFECYCLE\b/,
  /\bnpm ERR!\b/i,
  /\bFAIL\b/
];

export function evaluate_local_checks(evidence: EvidenceBundle): LocalCheckResult {
  const failures: string[] = [];
  const checked_at = new Date().toISOString();

  if (evidence.level === "minimal") {
    failures.push("Evidence level is minimal; collect more evidence before reviewer call.");
  }

  if (evidence.completeness.missing.includes("diffs") && evidence.diffs.length === 0) {
    // missing diffs alone is common for async adapters; only fail if logs also show failure
  }

  for (const [index, log_line] of evidence.logs.entries()) {
    if (FAILURE_PATTERNS.some((pattern) => pattern.test(log_line))) {
      failures.push(`Deterministic failure signal in log[${index}]: ${truncate(log_line, 180)}`);
    }
  }

  for (const [index, result] of evidence.testResults.entries()) {
    if (FAILURE_PATTERNS.some((pattern) => pattern.test(result))) {
      failures.push(`Deterministic test failure in testResults[${index}]: ${truncate(result, 180)}`);
    }
  }

  return {
    passed: failures.length === 0,
    failures,
    checked_at
  };
}

function truncate(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  return `${value.slice(0, max)}…`;
}
