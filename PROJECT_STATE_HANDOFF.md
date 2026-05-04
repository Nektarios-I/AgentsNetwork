# Project State Handoff

Generated: 2026-05-04

## 1) Purpose Of This File

This document is a full handoff snapshot for any LLM or developer joining the project.

It describes:

- what has been implemented,
- what is scaffolded but still placeholder-level,
- what overlaps or duplicates exist,
- what the `imported/` folder is,
- and the most effective next implementation sequence.

This is the authoritative status summary as of the generation date above.

## 2) Current Repository Shape

Top-level project folders/files include:

- `.github/`
- `apps/`
- `config/`
- `docs/`
- `imported/`
- `logging/`
- `packages/`
- `scripts/`
- `testing/`
- `tests/`
- root config/build files (`package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, etc.)

Primary app folders:

- `apps/control-plane/`
- `apps/worker/`

Primary package folders:

- `packages/contracts/`
- `packages/orchestrator/`
- `packages/adapter-sdk/`
- `packages/adapter-copilot-pr/`
- `packages/adapter-aider/`
- `packages/adapter-claude-code/`
- `packages/adapter-gemini-cli/`
- `packages/adapter-continue/`
- `packages/reviewer-perplexity/`
- `packages/policy-engine/`
- `packages/evidence/`
- `packages/github-integration/`
- `packages/config-loader/`
- `packages/observability/`
- `packages/persistence/`
- `packages/testkit/`

## 3) What Is Implemented And Usable Now

### 3.1 Architecture, policy, and guidance docs

Implemented and present under `docs/`:

- architecture and boundaries
- agent contract
- orchestration lifecycle
- review policy
- evidence model
- security/secrets
- testing strategy
- self-containment
- deployment
- prompting guidelines
- ADRs (`docs/adr/0001..0004`)

### 3.2 Config layer

Implemented and present under `config/`:

- `app.config.yaml`
- policy profiles
- agent profiles
- reviewer/worker prompt templates

### 3.3 Shared package scaffolds

Implemented package structure and exports exist for all planned package categories.

Core contracts are materially implemented:

- task/run/evidence/review/agent/policy/event schemas in `packages/contracts/src/*.schema.ts`

Core orchestration logic exists at scaffold level:

- lifecycle transitions and state-machine helpers
- task planning skeleton
- review gate and next-action resolver skeleton

### 3.4 Apps

Control-plane app has route structure and dependency container scaffolding.
Worker app has queue and processor structure for run/review/sync lanes.

### 3.5 GitHub/workflow wiring

Implemented workflow files under `.github/workflows/`:

- CI
- PR review workflow skeleton
- agent-runner workflow skeleton
- reusable agent task workflow

Issue template exists for agent task intake.

### 3.6 Scripts and test structure

`scripts/` now exists with basic dev-up/down/seed/run/smoke files.

`tests/` now exists with integration/e2e placeholders and fixtures directories.

`packages/testkit/` exists with fake adapter and contract harness scaffolding.

### 3.7 Diagnostics state

Language diagnostics check is currently clean (no workspace problems reported by tooling at snapshot time).

## 4) What Is Placeholder / Needs Refinement

The project is scaffold-complete but not feature-complete.

The following are intentionally placeholder-level and need real implementation:

1. Adapter runtime behavior

- non-copilot adapters currently return scaffold statuses and static summaries
- command execution and result normalization are not production-grade

2. Reviewer integration depth

- reviewer package has prompt/parse/normalize skeletons
- robust provider response handling, retries, timeout/error mapping, and schema hardening still needed

3. Worker processors

- processors currently acknowledge jobs and return minimal synthetic payloads
- must be wired to real orchestrator + evidence + policy flow

4. Tests

- tests are currently placeholder stubs (minimal true-return functions)
- real unit/integration/e2e test behavior still needs to be written

5. Workflows

- review/agent workflows are thin orchestration placeholders
- they need actual command wiring into app/worker entrypoints

6. Config loader strictness

- config loading is present but currently simplified
- full YAML parsing and strict config schema validation should be hardened

7. Runtime concerns not yet hardened

- idempotency for webhook/event handling
- persistence strategy beyond in-memory scaffolds
- retry/backoff behavior integrated with actual execution paths
- observability consistency (replace ad hoc console logging with shared logger)

## 5) Duplicate / Overlap Analysis

There are intentional overlaps between root files and staged import files.

Computed overlap snapshot:

- Overlapping paths between `imported/` and root: 31
- Identical overlaps: 13
- Divergent overlaps: 18

### 5.1 Why overlaps exist

`imported/` was used as a safety staging area to ingest chunked source material without overwriting live root files.

After staging, root files were actively edited and evolved.

Therefore overlap is expected and does not mean accidental corruption.

### 5.2 Identical overlaps (examples)

Identical staged/live pairs include:

- `imported/chunk2/config/app.config.yaml` == `config/app.config.yaml`
- `imported/chunk2/config/policies/default-review-policy.yaml` == `config/policies/default-review-policy.yaml`
- `imported/chunk2/config/policies/strict-review-policy.yaml` == `config/policies/strict-review-policy.yaml`
- `imported/chunk2/docs/review-policy.md` == `docs/review-policy.md`
- `imported/chunk2/docs/security-secrets.md` == `docs/security-secrets.md`
- `imported/chunk2/docs/testing-strategy.md` == `docs/testing-strategy.md`

### 5.3 Divergent overlaps (examples)

Divergent staged/live pairs include:

- `imported/chunk1/package.json` != `package.json`
- `imported/chunk1/README.md` != `README.md`
- `imported/chunk1/turbo.json` != `turbo.json`
- `imported/chunk1/tsconfig.base.json` != `tsconfig.base.json`
- `imported/chunk1/docs/architecture.md` != `docs/architecture.md`
- `imported/chunk2/docs/orchestration-lifecycle.md` != `docs/orchestration-lifecycle.md`

## 6) What `imported/` Contains

### `imported/chunk1/`

Contains staged snapshot versions of:

- root bootstrap files
- early docs files
- early logging/testing readmes

### `imported/chunk2/`

Contains staged versions of:

- docs (review/evidence/security/etc.)
- app config and policy files

### `imported/chunk3/`, `chunk4/`, `chunk5/`, `chunk6/`

Contain placeholder `README.md` and `manifest.json` files only.
These chunks were prepared as staging placeholders and do not hold substantial applied content.

## 7) Merge / Move / Leave Decisions

Recommended policy now:

1. Do not bulk-move content from `imported/` into root.
2. Do not bulk-merge `imported/chunk1` into root.
3. Keep root as the canonical active implementation surface.
4. Treat `imported/` as historical/staging archive.

When to merge from `imported/`:

- only if a specific file in `imported/` is intentionally preferred over root after targeted review.

When to delete/cleanup `imported/`:

- after first full end-to-end vertical slice is running and validated,
- remove placeholder chunks first (`chunk3..chunk6`),
- optionally archive `chunk1`/`chunk2` externally before removal.

## 8) What Is "Finished" vs "Scaffolded"

### Finished enough for baseline scaffold phase

- Monorepo structure and package boundaries are established.
- Core directories and major files exist.
- Contracts package has material schemas.
- App and worker structural lanes exist.
- Config/docs/workflow scaffolding exists.

### Not finished (needs implementation depth)

- Real task execution orchestration in worker processors
- Real adapter execution semantics
- Real reviewer API behavior hardening
- Real persistence backend and migrations
- Real executable tests replacing placeholders
- Workflow runtime wiring and checks posting behavior

## 9) Best Next Actions (Priority Order)

### Priority 1: Make one vertical slice truly runnable

Implement the minimal path:

- task intake (`apps/control-plane` route)
- queue enqueue (`apps/worker` queues)
- run processor -> orchestrator invocation
- evidence bundle creation
- policy evaluation
- output persisted and retrievable

Keep scope to one adapter first: `copilot-pr`.

### Priority 2: Replace placeholder tests with real tests

Implement first real tests in this order:

1. contracts schema tests
2. lifecycle transition tests
3. policy engine behavior tests
4. one integration test for control-plane -> worker queue path

### Priority 3: Harden reviewer + GitHub boundary behavior

Add:

- explicit error mapping and timeout behavior
- webhook idempotency and strict signature handling
- structured review response parsing fallback strategy

### Priority 4: Runtime operability

Add PowerShell equivalents for local scripts where needed.
Unify app/worker logging through shared observability package.

## 10) Immediate Actionable Checklist

1. Declare root canonical in `README.md` and mention `imported/` is archive/staging.
2. Keep `imported/` untouched for now.
3. Implement first real worker run processor path.
4. Replace placeholder integration tests with executable ones.
5. Run full validation loop:
   - install
   - typecheck
   - smoke
   - integration tests
6. After first successful vertical slice, clean placeholder chunks in `imported/`.

## 11) Practical Answer To "Should I Move/Merge Now?"

Short answer: no bulk move, no bulk merge.

Best action:

- leave `imported/` untouched now,
- continue implementation only in root,
- cherry-pick from `imported/` only when a specific file is intentionally needed,
- remove/archive `imported/` later after first end-to-end run is stable.
