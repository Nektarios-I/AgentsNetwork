# Review Policy

## Purpose

This document defines how worker outputs are reviewed, how reviewer decisions are normalized, and how the system decides whether to approve, request remediation, retry, fail, or escalate.

Review policy is a first-class system concern.
It is not optional and must not be bypassed by any adapter.

## Policy goals

- Prevent unsafe trust in worker outputs
- Keep review criteria explicit and consistent
- Separate review correctness from operational retry behavior
- Support stricter policies for higher-risk repositories or branches
- Make decisions explainable and auditable

## Review model

The review system evaluates a worker result using:

- task context
- execution metadata
- evidence bundle
- selected policy profile
- reviewer output
- normalized severity rules

The reviewer does not directly approve a run.
The reviewer returns a structured decision.
The policy engine then interprets that decision.

## Review stages

1. Evidence readiness check
2. Review request generation
3. Reviewer execution
4. Reviewer output parsing
5. Verdict normalization
6. Policy evaluation
7. Next action decision

## Required inputs for review

At minimum, a review request must include:

- task id
- run id
- adapter id
- target repository reference
- summary of worker objective
- summary of changed files or PR context
- evidence bundle references
- relevant test/check outcomes
- selected policy profile

If the minimum evidence is incomplete, the run must not enter review.

## Structured reviewer output

Reviewer output must be normalized into a strict structure.

Minimum fields:

- `verdict`
- `severity`
- `confidence`
- `summary`
- `reasons`
- `blockingIssues`
- `nonBlockingIssues`
- `recommendedActions`
- `needsRemediation`
- `shouldEscalate`

The reviewer may also return:

- evidence gaps
- uncertainty notes
- test recommendations
- scope concerns
- safety concerns

Raw natural language output alone is insufficient.

## Verdict values

Allowed verdicts:

- `approve`
- `approve_with_notes`
- `request_changes`
- `insufficient_evidence`
- `reject`
- `escalate`

## Severity levels

Allowed severity levels:

- `none`
- `low`
- `medium`
- `high`
- `critical`

Meaning:

- `none` — no meaningful issue detected
- `low` — cosmetic or non-blocking concern
- `medium` — important issue that may require remediation
- `high` — blocking issue that must be addressed
- `critical` — unsafe, invalid, or policy-forbidden condition

## Policy interpretation rules

### Approval

A run may be approved only if:

- verdict is `approve` or `approve_with_notes`
- no blocking issue remains
- no severity above the configured approval threshold remains unresolved
- evidence completeness is above the required minimum
- policy-specific restrictions do not forbid approval

### Remediation

A run must request remediation if:

- verdict is `request_changes`
- blocking issues are present
- severity exceeds the auto-approval threshold
- evidence is sufficient to identify changes but not sufficient for approval

### Insufficient evidence

A run must not be approved if the reviewer indicates insufficient evidence.

Possible next actions:

- collect more evidence
- ask the worker for clarifying changes
- rerun checks
- escalate if evidence cannot be recovered safely

### Rejection

A run must be rejected or failed if:

- the worker output is clearly invalid
- critical safety or policy violations are present
- the result fundamentally misses the task objective
- remediation would be misleading or unsafe without human intervention

### Escalation

A run must escalate if:

- reviewer confidence is too low under the active policy
- evidence is contradictory or malformed
- repeated remediation cycles do not converge
- a policy-defined human checkpoint is required
- the run enters a safety-sensitive or ambiguous state

## Confidence handling

Reviewer confidence should influence but not solely determine the next action.

Suggested use:

- high confidence + low severity may approve
- medium confidence + medium severity may request remediation
- low confidence + insufficient evidence may escalate or trigger evidence recovery

Confidence values should be normalized into:

- `low`
- `medium`
- `high`

## Policy dimensions

A policy profile may vary by:

- branch
- environment
- repository sensitivity
- adapter type
- evidence completeness requirement
- severity threshold
- retry budget
- remediation budget

## Phase-1 baseline rules

For the Copilot PR + Perplexity path:

- Every review requires a structured evidence bundle
- Approval requires passing checks or an explicit policy exception
- High or critical severity always blocks approval
- Insufficient evidence blocks approval
- Repeated non-converging remediation triggers escalation
- The reviewer recommendation is advisory until normalized and evaluated by policy

## Issue categories the reviewer should detect

The review process should be able to detect and classify:

- logic errors
- missing validation
- incomplete implementation
- broken or missing tests
- regressions against task intent
- policy violations
- evidence gaps
- suspicious confidence mismatch
- scope overreach
- unsafe assumptions

## Non-goals

The review policy is not:

- a replacement for human judgment in all cases
- a guarantee of code correctness
- a substitute for testing
- a substitute for repository branch protection

It is a controlled gate that improves reliability and traceability.

## Invariants

1. No approval without structured review
2. No review without minimum evidence
3. No bypass of policy engine by adapters
4. No silent downgrade of severity
5. No raw reviewer text used directly as a system action

## Evolution path

Later versions may support:

- multiple reviewers
- weighted reviewer voting
- human approval checkpoints
- risk-based evidence thresholds
- branch-specific review templates
