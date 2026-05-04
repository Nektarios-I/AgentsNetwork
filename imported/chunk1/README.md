# Agent Control Plane

A self-contained, plug-and-play orchestration package for supervising AI coding agents across repositories.

## Goals

- Keep the package independent from the host project.
- Support multiple worker agents through adapters.
- Enforce review gates before changes are accepted.
- Make runs reproducible, observable, and testable.
- Avoid collisions with the host repository's environment and tooling.

## Current primary path

The first implementation target is:

1. Copilot PR-based worker flow
2. Perplexity reviewer flow
3. GitHub PR comment remediation loop

Other agent adapters (Aider, Claude Code, Gemini CLI, Continue) are first-class extension targets, but they must conform to the same contracts and orchestration lifecycle.

## Principles

- Self-contained: package-owned config, scripts, infra, logs, and tests.
- Adapter-based: agent-specific behavior stays outside the core.
- Schema-first: contracts are validated at runtime and typed at compile time.
- Review-gated: no worker result is trusted without structured review.
- Observable: every run emits events, logs, and traceable state transitions.
- Testable: every adapter must pass contract tests before use.
- Low-collision: ports, containers, volumes, log folders, and temp folders are namespaced.

## Repository map

- `apps/` — executable entrypoints
- `packages/` — reusable implementation modules
- `config/` — declarative runtime config and prompts
- `docs/` — architecture, contracts, onboarding, and ADRs
- `testing/` — testing strategy, fixtures, scenarios, and reports
- `logging/` — logging conventions, schemas, examples, and local sinks
- `docker/` — local infrastructure config
- `tests/` — automated tests

## Local quickstart

```bash
pnpm install
docker compose --profile infra up -d
pnpm dev
```

## Implementation order

1. Root/bootstrap files
2. Contracts
3. Adapter SDK
4. Orchestrator
5. Config loader / observability / persistence
6. Reviewer
7. Copilot PR adapter
8. Control plane app and worker app
9. Tests and CI
10. Additional adapters

## Non-goals for phase 1

- Building all adapters at once
- Tight IDE-specific coupling
- Host-project-specific logic in the core
- Directly trusting raw LLM output without normalization
