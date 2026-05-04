---
mode: agent
description: Implement one approved batch of work with strict scope control, consistency checks, and validation notes.
---

Implement only the approved batch described below.

Do not expand scope unless a blocking issue makes the approved plan impossible. If that happens, stop and explain the blocker instead of improvising a larger rewrite.

## Instructions

1. Restate the approved scope in your own words.
2. Inspect the directly relevant files again before editing.
3. Apply the smallest set of changes needed.
4. Preserve package ownership and contract boundaries.
5. Reuse existing types, schemas, and patterns where possible.
6. Update or add tests when behavior changes.
7. Perform a self-review for consistency before presenting the result.

## Required self-checks

Before finishing, explicitly check:

- Is the owning package still correct?
- Did I reuse the canonical contract/schema instead of duplicating it?
- Did I accidentally leak provider-specific or GitHub-specific shapes into the wrong layer?
- Did I keep reader/client/parser/service/orchestrator boundaries coherent?
- Did I update tests or at least identify the exact missing tests?
- Did I avoid claiming validations I did not run?

## Output format

Return exactly these sections:

1. Scope implemented
2. Files changed
3. What changed in each file
4. Consistency check
5. Tests/validation
6. Remaining risks or follow-up

## Important constraints

- Stay within the approved batch.
- No speculative extra files.
- No placeholder code unless I explicitly requested scaffolding only.
- No invented runtime results.
- If context is missing, stop and ask rather than guessing.

## Approved batch

{{input}}
