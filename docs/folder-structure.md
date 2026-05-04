# Folder Structure

## Purpose

This repository is organized as a self-contained orchestration control plane.

The layout is designed so the core contracts stay stable while worker adapters, reviewers, and infrastructure can evolve independently.

## Structure principles

- Keep shared contracts in one place.
- Keep adapter-specific code behind narrow interfaces.
- Keep config declarative and repository-local.
- Keep logs, test outputs, and runtime artifacts inside package-owned folders.
- Avoid naming collisions with the host project.
- Make the main Copilot PR path first-class, but keep the adapter boundary open for future tools.

## Top-level responsibilities

### Root files

- `README.md` — project entry point and setup summary.
- `package.json` — workspace scripts and shared tooling.
- `pnpm-workspace.yaml` — workspace package boundaries.
- `turbo.json` — task pipeline and cache rules.
- `tsconfig.base.json` — shared TypeScript defaults.
- `.npmrc` — pnpm and package-manager behavior pinned for repeatable installs.
- `.dockerignore` — keeps Docker builds small and avoids leaking local runtime state.
- `.env.example` — documented environment variable contract.
- `docker-compose.yml` — optional local infrastructure profiles.

### Documentation

- `docs/architecture.md` — system boundaries and data flow.
- `docs/folder-structure.md` — this file; explains ownership and responsibilities.
- `docs/agent-contract.md` — adapter contract and capability model.
- `docs/orchestration-lifecycle.md` — run lifecycle and allowed transitions.
- `docs/review-policy.md` — review gates and escalation rules.
- `docs/evidence-model.md` — required evidence before review.
- `docs/testing-strategy.md` — testing layers and validation expectations.
- `docs/security-secrets.md` — secret handling and credential safety.
- `docs/onboarding-copilot.md` — implementation guidance for Copilot.
- `docs/prompting-guidelines.md` — standard prompts for worker and reviewer agents.
- `docs/adr/` — architectural decision records.

### Configuration

- `config/app.config.yaml` — repository-local runtime settings.
- `config/policies/` — review and retry policy profiles.
- `config/agents/` — adapter-specific runtime configuration.
- `config/prompts/` — reusable prompt templates.

### Runtime applications

- `apps/control-plane/` — HTTP API, webhooks, and orchestration entrypoint.
- `apps/worker/` — queue consumers and background job processors.

### Shared packages

- `packages/contracts/` — canonical schemas and types.
- `packages/orchestrator/` — lifecycle and state transitions.
- `packages/adapter-sdk/` — common adapter interface and capability model.
- `packages/adapter-*` — one adapter package per agent/tool.
- `packages/reviewer-perplexity/` — reviewer integration and verdict normalization.
- `packages/github-integration/` — GitHub API wrappers and webhook verification.
- `packages/evidence/` — evidence collection and packaging.
- `packages/policy-engine/` — policy evaluation and escalation rules.
- `packages/observability/` — logging, tracing, and metrics helpers.
- `packages/config-loader/` — layered config loading and validation.
- `packages/persistence/` — storage adapters for runs, tasks, events, and artifacts.
- `packages/testkit/` — reusable test fixtures and adapter contract harnesses.

### Operational folders

- `scripts/` — local developer helpers and smoke commands.
- `tests/` — repository-level fixtures and integration/e2e coverage.
- `testing/` — internal test organization for unit, contract, integration, e2e, fixtures, reports, and output.
- `logging/` — package-owned runtime logs, redaction support, and archived run output.

## Testing folder design

`testing/` is separated from `tests/` so the repository can distinguish executable test suites from reusable artifacts and local run outputs.

Recommended layout:

- `testing/unit/` — pure logic tests with no external services.
- `testing/contract/` — adapter contract harnesses and shared behavior tests.
- `testing/integration/` — tests that use Redis, GitHub fixtures, or other real supporting services.
- `testing/e2e/` — vertical slice tests for the full workflow.
- `testing/fixtures/` — shared input data and sample payloads.
- `testing/reports/` — generated reports that may be inspected after runs.
- `testing/output/` — disposable local output for ad hoc runs.

## Logging folder design

`logging/` keeps operational output inside a package-owned tree so local runs do not spill into the host repository.

Recommended layout:

- `logging/runs/` — per-run structured logs.
- `logging/archive/` — retained historical logs and snapshots.
- `logging/redaction/` — redaction rules and schemas.
- `logging/schemas/` — log event contracts if needed later.

## Copilot implementation order

1. Contracts and lifecycle docs first.
2. Shared SDK and orchestrator next.
3. Config loader, evidence, policy, observability, and persistence.
4. GitHub integration and reviewer.
5. Copilot PR adapter.
6. Additional adapters such as Aider, Claude Code, Gemini CLI, and Continue.
7. Control-plane, worker, scripts, and tests.

## Self-containment rule

If a file or directory would force this repository to depend on host-project conventions, it belongs in a package-owned config or should be rejected.
