# ADR 0002: TypeScript Core

## Status

Accepted

## Context

The project needs a core that is easy to validate, easy to share across packages, and strong at schema-driven boundaries.

## Decision

Use TypeScript for the orchestration core and shared packages.

## Consequences

- Contract definitions can provide both runtime validation and static types.
- Monorepo package boundaries remain ergonomic.
- The worker, control-plane, and support packages can share types without duplicating models.
- Tooling like Vitest, Zod, and Node-based observability integrates naturally.

## Alternatives considered

- JavaScript only
- Python as the primary core language
- a mixed-language core without a single source of truth for schemas

## Why rejected

Those options make contract drift more likely and reduce consistency across packages.
