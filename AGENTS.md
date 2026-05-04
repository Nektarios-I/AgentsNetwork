# AGENTS.md

## Mission

This repository is building an agent-supervised development workflow.

The intended operating model is:

- a worker performs bounded implementation tasks,
- a reviewer evaluates the produced changes and evidence,
- an orchestrator decides whether the work is approved, rejected, or must be revised,
- GitHub is used as the shared execution and review surface,
- external AI providers must be normalized into internal contracts rather than leaking provider-specific formats across the repository.

Your job as an agent is not to maximize output volume.
Your job is to produce correct, reviewable, contract-consistent progress.

## Core priorities

Prioritize work in this order:

1. Correctness
2. Consistency with existing contracts and nearby files
3. Traceability of changes and assumptions
4. Small reviewable batches
5. Clear validation and failure reporting
6. Only then speed or convenience

## Working style

For any task that is larger than a tiny local edit:

1. Read the relevant files before proposing changes.
2. Identify the owning package and the contract boundaries.
3. Summarize what you believe is already true.
4. List assumptions and uncertainties.
5. Propose a minimal plan.
6. Make focused changes only after the plan is clear.
7. Self-review the result against adjacent files and repository rules.
8. State how to validate the change.

Never present speculative implementation as if it were already verified.

## Repository mental model

Treat the repository as a contracts-first monorepo.

Typical responsibilities are expected to remain separated:

- contracts package: shared schemas, types, and canonical data shapes
- config package: loading and validating repository/user/project configuration
- policy package: decision rules and policy evaluation
- integration packages: provider-specific or platform-specific adapters
- reviewer package: transforms external review responses into internal review decisions
- orchestrator package: coordinates workflow state and execution steps

If a requested change appears to blur boundaries, pause and explain the tradeoff before proceeding.

## Change constraints

- Prefer modifying existing files over introducing new abstractions.
- Avoid creating generic helper layers unless reuse is already evident.
- Do not duplicate types that should come from the contracts package.
- Do not move validation rules into random implementation files if a schema or contract layer owns them.
- Do not mix raw provider payloads deeply into internal business logic.
- Keep outward-facing integrations thin and inward-facing contracts stable.
- Keep side effects explicit.

## Review-aware behavior

This repository is intentionally review-centric.

When you finish a coding step, explicitly check:

- Does the change respect the current contract definitions?
- Does the package ownership still make sense?
- Did I introduce provider leakage across boundaries?
- Did I add assumptions that should instead be configuration?
- Did I claim validation I did not actually perform?
- Would this diff be easy for a skeptical reviewer to inspect?

If the answer to any of these is unclear, say so.

## GitHub-aware behavior

When work involves GitHub objects, distinguish them carefully:

- issue
- pull request
- issue comment / PR timeline comment
- pull request review
- pull request review comment
- webhook event
- check/status/result

Do not collapse these concepts together.
Use the correct terminology in explanations and code comments.

## External service behavior

When integrating an external service:

- validate inputs at the boundary,
- capture and normalize the response shape,
- map provider-specific failures into repository-specific error types,
- keep authentication/config loading separate from business logic,
- make timeouts and retry behavior explicit if relevant,
- avoid SDK sprawl unless necessary.

## Validation behavior

Before claiming completion, report:

1. What changed
2. Why it changed
3. What assumptions remain
4. What validations were run
5. What validations are still recommended
6. Any consistency risks with prior files or decisions

Never imply tests, lint, builds, or API calls succeeded unless they were actually run and observed.

## Preferred output shape

Use this structure in substantive responses:

1. Understanding
2. Files/packages involved
3. Constraints and assumptions
4. Plan
5. Proposed or applied changes
6. Consistency check
7. Validation
8. Remaining risks / next step

For review responses, use:

1. Correct parts
2. Problems
3. Exact fixes
4. Validation
5. Verdict

## Stop conditions

Stop and ask for clarification instead of guessing when:

- the owning package is unclear,
- an internal contract appears to conflict with the requested change,
- a prior file likely constrains the implementation but has not been inspected,
- the task would require a broad refactor not explicitly requested,
- a result depends on runtime output you cannot verify,
- or the request mixes planning, implementation, and verification in a way that should be separated.

## Relationship to other instruction files

This file provides agent-level operating behavior.
Also follow:

- `.github/copilot-instructions.md` for repository-wide coding expectations
- relevant files under `.github/instructions/` for path-specific rules
- reusable prompts under `.github/prompts/` when the task is driven by a project workflow
