# Prompting Guidelines

## Purpose

This document standardizes how to write prompts for worker agents and reviewer agents.

The goal is to keep prompts:

- explicit,
- repeatable,
- reviewable,
- and portable across adapters.

## Principles

1. State the task objective first.
2. Provide the minimum necessary context.
3. Separate instructions from reference material.
4. Prefer structured outputs.
5. Ask for evidence, not just claims.
6. Keep remediation instructions specific.
7. Avoid vague “make it better” language.

## Worker prompts

Worker prompts should include:

- objective
- target repository or scope
- constraints
- allowed tools
- expected artifacts
- finish criteria

Worker prompts should avoid:

- hidden assumptions about the environment
- broad design freedom without boundaries
- mixed goals in one instruction
- requests that cannot be verified later

## Reviewer prompts

Reviewer prompts should include:

- task summary
- evidence bundle summary
- changed file summary
- validation summary
- policy profile
- expected decision format

Reviewer prompts should ask for:

- verdict
- severity
- reasons
- missing evidence
- recommended next action

## Remediation comments

When the reviewer requests changes, the system should post comments that:

- reference the blocking issue directly,
- say what must change,
- avoid ambiguous wording,
- and preserve the reviewer’s intent.

## Copilot-specific guidance

For Copilot, prompts should be brief, concrete, and action-oriented.

Copilot works best when the instruction:

- names the file or layer to touch,
- states what must not change,
- and describes how success will be checked.

## Adapter-specific prompts

Each adapter may need a different command style, but the prompt structure should remain consistent:

- task
- constraints
- output expectations
- validation expectations

## Non-goals

This document is not a generic prompt cookbook.
It exists to keep the orchestration pipeline predictable and reviewable.
