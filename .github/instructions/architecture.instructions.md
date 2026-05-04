---
applyTo: "packages/**,apps/**,src/**"
---

# Architecture Instructions

## Goal

These instructions apply when working on implementation files, package internals, or cross-package wiring.

This repository follows a contracts-first, boundary-aware architecture.
Copilot must preserve package ownership and dependency clarity.

## First questions to answer before coding

Before proposing any code change, determine:

1. Which package owns this behavior?
2. Which package owns the canonical schema or type?
3. Which packages consume that schema or behavior?
4. Is this a contract change, an implementation change, an adapter change, or an orchestration change?
5. What is the smallest possible place where the change can live?

If you cannot answer these questions from the current context, inspect more files before editing.

## Ownership rules

- Shared domain shapes belong in the contracts layer.
- Configuration parsing and config defaults belong in config-loading code, not scattered across callers.
- Decision logic and rule evaluation belong in the policy layer.
- Provider-specific request/response handling belongs in the relevant integration package.
- Workflow progression, state transitions, and coordination belong in orchestration code.
- GitHub-specific parsing, API behavior, and webhook handling belong in GitHub integration code.
- Review-provider-specific normalization belongs in the reviewer integration package.

Do not solve uncertainty by copying logic into multiple layers.

## Dependency direction

Prefer this direction of dependency:

- contracts -> used by everyone
- config -> used by services that need loaded settings
- policy -> depends on contracts, not on provider adapters
- integrations -> depend on contracts and local utilities
- orchestrator -> composes contracts, policy, config, and integrations

Avoid reversing these boundaries.
For example:

- contracts should not depend on GitHub or Perplexity adapters,
- policy should not depend on raw provider payloads,
- integration packages should not redefine domain contracts,
- orchestrator should not become a dumping ground for validation rules that belong elsewhere.

## Contract discipline

When a task touches a shared type or schema:

- treat the existing contract as the source of truth,
- update consumers deliberately if the contract must change,
- do not silently widen or narrow shapes in one consumer only,
- do not introduce “temporary” duplicate interfaces,
- and check adjacent parser/mapper code for fallout.

If a provider response is loose or variable, normalize it immediately at the boundary and expose a stable internal type.

## File design expectations

Prefer files with a single clear responsibility:

- schema/type definition
- client or adapter behavior
- parsing or mapping
- service orchestration
- error definitions
- validation/test coverage

If a file starts handling too many of these at once, split only along clear responsibility boundaries.

## Error handling expectations

- Keep provider/API errors distinct from domain validation errors.
- Use typed error classes where the package already follows that pattern.
- Preserve useful metadata, but do not leak raw external payload structures throughout the codebase.
- Fail loudly at boundaries when invalid data crosses into trusted internal flow.

## Consistency checks to perform

Before finalizing an architecture-affecting change, compare against:

- neighboring files in the same package
- shared contracts in the contracts package
- package naming and export patterns
- existing parser/client/service layering
- previous design decisions already present in the repository

Explicitly mention any mismatch you found and how it was handled.

## Avoid these mistakes

- Duplicating schemas between packages
- Putting config lookups deep inside business logic without reason
- Letting external provider response shapes spread past adapter/parsing boundaries
- Mixing “reader”, “parser”, “service”, and “orchestrator” responsibilities in one file
- Introducing broad abstractions before concrete reuse exists
- Making changes across many packages when a local fix would suffice

## Preferred response behavior

When answering architecture-sensitive tasks, structure the response as:

1. Current ownership model
2. Files affected
3. Why the change belongs there
4. Minimal implementation plan
5. Consistency risks
6. Validation steps
