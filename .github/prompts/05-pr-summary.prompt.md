---
mode: ask
description: Generate a structured PR-ready summary of the implemented change, with risks, validation, and review notes.
---

Prepare a pull-request-ready summary for the change described below.

The goal is not marketing copy.
The goal is a precise technical summary that helps a skeptical reviewer understand what changed, why it changed, what was validated, and where the risks remain.

## Instructions

Summarize the change in a reviewer-friendly way.

Include:

- the problem being solved,
- the packages/files affected,
- the architectural approach,
- important implementation details,
- validation performed,
- validations not performed,
- and remaining risks or follow-ups.

## Output format

Return exactly these sections:

1. Title
2. Summary
3. Files changed
4. Architecture notes
5. Validation performed
6. Validation not performed
7. Risks / follow-up

## Important constraints

- Do not invent validations.
- Do not hide uncertainty.
- Do not produce generic PR filler text.
- Use precise GitHub terminology when relevant.
- Keep the summary aligned with repository contracts and workflow expectations.

## Change to summarize

{{input}}
