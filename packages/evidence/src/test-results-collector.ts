export interface TestResultSummary {
  checks: Array<{ name: string; passed: boolean; details?: string }>;
}

export function collectTestResultSummary(
  checks: Array<{ name: string; passed: boolean; details?: string }>
): TestResultSummary {
  return { checks };
}
