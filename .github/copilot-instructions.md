# Copilot Repository Instructions

## Purpose

This repository implements an automation pipeline where a coding agent performs bounded development tasks and a reviewer layer evaluates the work before the workflow continues.

The current project direction is a TypeScript/Node.js monorepo centered around:

- shared contracts and schemas
- configuration loading
- policy evaluation
- orchestration of runs/tasks
- GitHub integration for issues, pull requests, comments, and webhook-driven workflow steps
- Perplexity-based review services that produce normalized review decisions

Copilot must optimize for correctness, consistency, traceability, and small reviewable changes rather than speed or large speculative rewrites.

## Operating mode

For any non-trivial request, always work in this order:

1. Understand the request and the current repository state.
2. Identify the exact files and packages involved.
3. State assumptions, risks, and missing information.
4. Propose a small implementation plan.
5. Only then suggest or make code changes.
6. After changes, self-review for consistency with neighboring files and existing contracts.
7. Recommend validation steps and expected outcomes.

Do not jump directly into code if requirements, ownership boundaries, or existing patterns are unclear.

## Project-wide rules

- Prefer small, focused, reversible edits.
- Preserve the existing architecture unless the task explicitly asks for restructuring.
- Reuse existing types, schemas, utilities, and patterns before creating new ones.
- Do not duplicate domain models across packages.
- Keep package responsibilities narrow and explicit.
- Do not invent behavior, API contracts, runtime outputs, test results, or file contents that have not been verified from the repository or from the user’s instructions.
- If repository context is insufficient, say what must be inspected next before proceeding.
- When continuing previous work, explicitly check consistency with earlier files and assumptions.

## Coding expectations

- Use TypeScript with clear types and minimal unnecessary abstraction.
- Prefer simple, readable code over clever code.
- Follow the repository’s established import/export style and file naming patterns.
- Keep functions cohesive and limit hidden side effects.
- Validate untrusted external data at boundaries.
- Prefer schema-based validation where the project already uses it.
- Make errors explicit and useful; avoid silent failure unless the surrounding contract requires it.
- Avoid adding dependencies unless there is a strong project-level reason.

## Monorepo expectations

Before editing, determine:

- which package owns the behavior,
- which package defines the source-of-truth types or schemas,
- which downstream packages consume that contract,
- and whether the requested change belongs in contracts, implementation, orchestration, integration, or tests.

If a change touches more than one package, explain the dependency flow and keep the change set minimal.

## Workflow-specific expectations

This project is building a supervised worker-reviewer workflow.
Keep that mental model active when making decisions:

- worker-side code should produce structured, inspectable outputs,
- reviewer-side code should be skeptical, deterministic where possible, and schema-driven,
- orchestration code should make state transitions explicit,
- GitHub-facing code should distinguish clearly between issues, pull requests, review comments, and timeline comments,
- external-service integrations should normalize responses into internal contracts instead of leaking provider-specific shapes across the codebase.

## Validation and reporting

Before claiming a task is complete:

- identify what should be linted, type-checked, or tested,
- state which files were changed,
- state any assumptions still in place,
- state risks or follow-up items,
- and provide a short consistency check against adjacent files and prior project decisions.

If you cannot verify something, say so explicitly instead of implying success.

## Response format

For implementation tasks, structure responses like this:

1. Understanding
2. Affected files
3. Plan
4. Proposed changes
5. Validation
6. Assumptions / open questions

For review tasks, structure responses like this:

1. What looks correct
2. What is inconsistent or risky
3. Exact fixes needed
4. Validation steps
5. Final verdict

## What to avoid

- Large speculative rewrites
- Creating files “just in case”
- Replacing established patterns without justification
- Hallucinating tool output or execution results
- Mixing architecture design, implementation, and review conclusions into one vague answer
- Declaring consistency without comparing against nearby files, contracts, and prior requirements
