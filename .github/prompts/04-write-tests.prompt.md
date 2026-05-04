---
mode: agent
description: Design and add focused tests for a recent change, covering both success and failure paths.
---

Your job is to write or update tests for the change described below.

Focus on meaningful coverage, not volume.

## Instructions

1. Identify the behavior under test.
2. Determine the correct test level:
   - unit,
   - parser/schema test,
   - integration-style test with mocked boundaries,
   - or orchestrator/state-transition test.
3. Add or update the smallest set of tests that gives strong confidence in the changed behavior.
4. Cover both happy path and failure/edge cases where relevant.
5. Avoid brittle tests that only mirror implementation details.
6. If a test cannot be written cleanly because the code structure blocks it, say so explicitly and explain the design issue.

## Minimum areas to consider

Where applicable, cover:

- valid representative input
- missing/invalid input
- malformed provider/API response
- error mapping behavior
- defaulting/hydration behavior
- state transition behavior
- issue vs pull request / comment vs review distinctions
- unsupported case handling

## Output format

Return exactly these sections:

1. Behavior under test
2. Test strategy
3. Files to add or change
4. Proposed tests
5. Validation commands
6. Remaining uncertainty

## Important constraints

- Do not claim tests passed unless they were actually run.
- Prefer focused tests near the changed code.
- Do not add giant end-to-end tests when a narrower test is better.
- Keep alignment with `.github/instructions/testing.instructions.md`.

## Change to test

{{input}}
