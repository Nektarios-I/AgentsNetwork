---
applyTo: "packages/reviewer-*/**,packages/policy-*/**,packages/orchestrator-*/**,packages/contracts/**"
---

# Reviewer Pipeline Instructions

## Goal

These instructions apply to the reviewer side of the repository:

- review-provider integrations
- review decision normalization
- policy-aware evaluation
- evidence handling
- approval / rejection / revision decision flow
- contract definitions that support review outcomes

The reviewer pipeline must be skeptical, explicit, and contract-driven.
Do not optimize this part of the system for convenience at the cost of review quality.

## Core reviewer mindset

When working on reviewer-related code, assume:

- worker output may be incomplete or wrong,
- provider output may be malformed, noisy, or inconsistent,
- raw responses are not trusted until parsed and normalized,
- review decisions must be explainable and machine-consumable,
- and orchestration should depend on stable internal review contracts, not provider-specific text.

## Review decision discipline

Internal review decisions should be:

- normalized,
- schema-validated,
- explicit about outcome,
- explicit about findings or reasons,
- and safe for downstream orchestration to consume.

Do not let free-form provider output become the internal source of truth.
Always convert it into the repository’s review contract.

## Evidence discipline

Evidence is first-class input to review.

When touching evidence-related code:

- treat evidence bundles as structured input, not incidental text,
- preserve enough context for review decisions to be understandable,
- avoid mixing unrelated evidence categories together without clear naming,
- and keep evidence flow explicit between worker output, review input, and orchestration state.

If a review depends on evidence that is missing, report that explicitly rather than pretending the decision is fully grounded.

## Provider integration rules

For reviewer-provider clients and parsers:

- keep provider-specific request/response behavior inside the reviewer integration package,
- validate or sanitize provider responses immediately,
- hydrate required internal fields if the provider output omits them and the repository contract requires them,
- preserve useful provider metadata only if it helps traceability,
- and map provider/API failures into repository-specific error types.

Do not spread provider response shapes into orchestrator or policy code.

## Determinism and consistency

Where possible, bias reviewer code toward:

- stable output shape,
- explicit defaults,
- explicit timestamps/IDs when needed by contract,
- repeatable parsing behavior,
- and predictable decision branching.

If nondeterminism exists because of the provider, isolate it at the boundary and normalize the result as early as possible.

## Policy interaction

The reviewer pipeline may cooperate with policy logic, but do not blur responsibilities:

- policy defines rules and thresholds,
- reviewer integrations collect/normalize review input and produce decision-ready outputs,
- orchestrator decides how to act on the review result in workflow context.

Do not bury policy decisions inside provider adapter code.

## Common patterns expected in this repository

Prefer these patterns:

- prompt/message builder separated from client transport
- client transport separated from response parser
- parser separated from service-level orchestration
- explicit error classes for config, API, and parse failures
- normalization into contract-defined review decision types
- tests for malformed, partial, and valid provider output

## Changes that require extra care

Be especially careful when changing:

- review decision schemas
- parser hydration/defaulting logic
- evidence bundle structure
- policy/review boundary behavior
- approval/rejection enumeration values
- error mapping semantics
- timestamp/ID generation assumptions

These changes can silently break downstream orchestration.

## Required consistency checks

Before finalizing reviewer-related changes, compare against:

- contract schemas in the contracts package
- parser/client/service separation already used in adjacent files
- policy expectations for decision fields
- orchestrator expectations for review outcomes
- previous assumptions about required fields such as IDs, run IDs, timestamps, findings, and decision status

If a mismatch exists, name it explicitly and explain whether it should be solved in contracts, parser hydration, or caller behavior.

## Avoid these mistakes

- trusting raw model/provider output directly
- embedding provider text deeply into internal state without normalization
- making reviewer outputs depend on undocumented prompt phrasing alone
- mixing policy thresholds into transport/client code
- omitting partial/malformed-response handling
- silently changing review-decision semantics
- claiming “consistent” without checking contract consumers

## Preferred response behavior

For reviewer-pipeline tasks, structure responses as:

1. Review-side ownership
2. Relevant contracts and consumers
3. Risks or mismatches discovered
4. Minimal change plan
5. Proposed code
6. Consistency check
7. Validation and test cases
