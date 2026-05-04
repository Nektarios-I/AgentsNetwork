# ADR 0001: Monorepo Choice

## Status

Accepted

## Context

The project needs a stable contracts-first core with several independently evolving packages:

- orchestration
- adapter SDK
- worker adapters
- reviewer integration
- GitHub integration
- evidence collection
- policy evaluation
- observability
- config loading
- persistence

## Decision

Use a monorepo with pnpm workspaces and a task orchestrator such as Turborepo.

## Consequences

- Shared contracts stay versioned together.
- Adapter packages can evolve independently while still sharing internal types.
- Local development is simpler because the entire control plane is checked out in one place.
- Cross-package changes stay reviewable in one diff.
- The repository can keep docs, config, tests, and runtime code aligned.

## Alternatives considered

- separate repositories per package
- a single package with no package boundaries
- a multi-repo federation with manual versioning between pieces

## Why rejected

Those alternatives make shared contract changes harder to review and make adapter growth more fragile.
