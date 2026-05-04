---
mode: agent
description: Analyze a task, inspect the repository, identify affected files, and produce a small implementation plan before coding.
---

Your job is to PLAN the task only.

Do not write or modify code yet unless I explicitly ask for implementation after reviewing your plan.

## Goal

Carefully analyze the task I provide, inspect the relevant repository context, and produce a focused implementation plan that is consistent with this repository’s architecture and workflow rules.

## Instructions

1. First understand the requested outcome in concrete terms.
2. Inspect the repository and identify:
   - the owning package(s),
   - the source-of-truth contracts/schemas,
   - related parser/client/service/orchestrator files,
   - tests that may need updates,
   - and any prior files that constrain the implementation.
3. State assumptions and uncertainties explicitly.
4. Identify risks, especially:
   - contract mismatch,
   - package-boundary violations,
   - provider-shape leakage,
   - GitHub object confusion,
   - missing validation coverage,
   - and broad changes that should be narrowed.
5. Propose the smallest sensible implementation batch.
6. Stop after the plan.

## Output format

Return exactly these sections:

1. Understanding
2. Affected files and packages
3. Relevant existing patterns
4. Risks and assumptions
5. Minimal implementation plan
6. Validation plan
7. Questions or approval checkpoint

## Important constraints

- Do not hallucinate file contents or claim you inspected files you did not inspect.
- Do not say “everything looks good” without naming concrete evidence.
- Do not propose a large rewrite unless the task explicitly requires it.
- Prefer a narrow first batch that is easy to review.
- Keep consistency with `.github/copilot-instructions.md`, `AGENTS.md`, and all applicable `.github/instructions/*.instructions.md`.

## User task

{{input}}
