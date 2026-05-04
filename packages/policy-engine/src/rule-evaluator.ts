export interface RuleEvaluation {
  passed: boolean;
  reason?: string;
}

export function evaluateBooleanRule(condition: boolean, failureReason: string): RuleEvaluation {
  return condition ? { passed: true } : { passed: false, reason: failureReason };
}
