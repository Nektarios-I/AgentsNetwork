# ADR 0004: Review Gate Policy

## Status

Accepted

## Context

Worker output cannot be trusted as automatically correct.

The system needs a skeptical review stage that can block unsafe or incomplete changes and can request remediation before completion.

## Decision

Enforce review as a first-class gate before approval or completion.

## Consequences

- Evidence collection becomes a required part of the workflow.
- Reviewer outputs must be normalized into structured decisions.
- Policy evaluation can separate approval, remediation, rejection, and escalation.
- The system becomes more auditable and safer to operate daily.

## Alternatives considered

- auto-accepting worker results after tests pass
- manual-only review without a machine policy gate
- optional review only for some task types

## Why rejected

Those options either weaken safety or make behavior inconsistent across repositories and task types.
