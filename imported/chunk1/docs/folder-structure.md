# Folder Structure

This document explains the repository layout and the reason each top-level area exists.

## Goals of the structure

- Keep the package independent of the host project.
- Keep the orchestration core stable while agent adapters evolve.
- Keep configuration declarative and easy to diff.
- Keep tests and logs self-contained and namespaced.
- Keep future adapters easy to add without modifying the core.

## Top-level folders

### `apps/`

Executable applications that start processes.

- `control-plane/` — HTTP/API entrypoint
- `worker/` — background execution and review processing

### `packages/`

Reusable libraries that contain the actual implementation.

Core packages:

- `contracts/`
- `orchestrator/`
- `adapter-sdk/`
- `config-loader/`
- `persistence/`
- `policy-engine/`
- `evidence/`
- `observability/`
- `reviewer-perplexity/`
- `github-integration/`

Agent-specific packages:

- `adapter-copilot-pr/`
- `adapter-aider/`
- `adapter-claude-code/`
- `adapter-gemini-cli/`
- `adapter-continue/`

### `config/`

Declarative runtime configuration, prompts, and policy files.

Nothing in this folder should contain hardcoded host-project assumptions.

### `docs/`

Human-readable architecture and operational knowledge.

These documents are also intended to be attached to coding agents as repository context.

### `testing/`

Testing strategy, reusable fixtures, scenario definitions, generated reports, and local test artifacts.

This folder is intentionally separate from `tests/`:

- `tests/` contains executable automated tests
- `testing/` contains testing assets, reports, plans, scenarios, and reusable support data

### `logging/`

Logging policy, schemas, example outputs, local sink folders, and archival rules.

This folder is intentionally separate from runtime code:

- runtime logging code lives in `packages/observability/`
- operational logging assets live in `logging/`

### `docker/`

Local infrastructure configuration owned by this package.

### `tests/`

Executable test suites.

### `scripts/`

Developer automation scripts for local setup, smoke testing, and helpers.

### `.acp/`

Runtime-owned local state for this package only.

Expected subfolders:

- `.acp/data/`
- `.acp/artifacts/`

This folder must remain package-owned and must not mix with host-project caches.

## Separation rules

1. Core orchestration logic must not import adapter-specific code directly.
2. Adapters must implement the shared adapter SDK.
3. Policies must stay declarative in `config/`.
4. Logs and test outputs must stay inside package-owned folders.
5. Host project code must never be used as a storage location for control-plane state.
