---
applyTo: "**/*test*.ts,**/*spec*.ts,**/*.test.ts,**/*.spec.ts,packages/**,apps/**,src/**,package.json"
---

# Testing and Validation Instructions

## Goal

These instructions apply whenever work may affect behavior, contracts, parsing, integration logic, orchestration, or configuration.

In this repository, a task is not complete just because code was written.
A task is complete only when the expected validation path is clear and the claimed status matches what was actually verified.

## Default testing mindset

Always ask:

- What can break because of this change?
- Which layer owns the behavior being changed?
- Which success cases must hold?
- Which failure cases must hold?
- Which contract or schema assumptions could regress?
- What validation can be run now, and what remains theoretical?

Do not treat testing as separate from implementation.
Testing is part of the implementation contract.

## Required validation thinking

Before finishing a task, identify as applicable:

- unit tests that should exist or be updated,
- parser/normalizer edge cases,
- schema validation cases,
- integration behavior expectations,
- error-path expectations,
- type-check/lint/build commands,
- and any manual verification steps.

If you cannot run a validation step, say:

- what should be run,
- what you expect it to prove,
- and what risk remains unverified.

## Test design rules

Prefer tests that are:

- small,
- deterministic,
- easy to understand,
- directly tied to the changed behavior,
- and explicit about both happy path and failure path.

Add or update tests closest to the changed behavior.
Do not create broad end-to-end style tests if a focused unit or integration test is the correct level.

## What to test in this repository

When relevant, ensure coverage for:

- contract/schema parsing and validation
- hydration/defaulting behavior
- external response normalization
- invalid payload handling
- timeout/error mapping behavior
- orchestration decision transitions
- GitHub event/comment/review distinction logic
- configuration loading and missing/invalid config behavior
- consistency between parser output and internal contract expectations

## Parser and schema changes

If a parser, mapper, or schema-related file changes, test:

- valid minimal input
- valid representative input
- missing required fields
- malformed input
- extra/unknown input if relevant
- defaulting/hydration behavior
- mismatch between provider shape and internal contract

## Integration changes

If an external client or integration file changes, test:

- success path
- non-OK response path
- malformed response path
- timeout/cancellation behavior if applicable
- mapping into internal errors/contracts

Mock external boundaries cleanly.
Do not rely on live network behavior unless the task explicitly calls for it.

## Orchestration changes

If orchestration or workflow state logic changes, test:

- permitted transitions
- rejected transitions
- retry/revision behavior
- evidence propagation
- approval/rejection branching
- incomplete-state handling

## Reporting rules

When you finish a task, explicitly separate:

- validations run
- validations not run
- recommended next validations

Do not collapse these into one vague “tested” statement.

## Preferred completion checklist

Before saying a task is complete, provide:

1. Changed files
2. Behavior affected
3. Tests added/updated
4. Validations run
5. Validations not run
6. Residual risks
7. Whether the change is ready for review or still provisional

## Avoid these mistakes

- saying “looks good” without naming checks
- updating code but not adjacent tests
- testing only the happy path
- omitting invalid-input cases for parser/integration logic
- implying command success without execution
- writing tests that merely mirror implementation without checking outcomes
- adding overly brittle tests for behavior that should stay implementation-flexible

## Preferred response behavior

For testing-related tasks, structure responses as:

1. Behavior under test
2. Risk areas
3. Test plan
4. Proposed tests
5. Validation commands
6. Remaining uncertainty
