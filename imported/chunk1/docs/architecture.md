# Architecture

## Purpose

Agent Control Plane is a self-contained orchestration package for supervising AI coding agents across repositories.

It is designed to:

- delegate implementation work to a worker agent,
- collect evidence from that work,
- submit the evidence to a reviewer,
- enforce a review gate,
- decide the next action,
- and keep all state, logs, tests, and runtime artifacts inside package-owned boundaries.

The primary phase-1 worker path is:

- GitHub Copilot cloud agent as the worker
- Perplexity as the reviewer
- GitHub PR comments/checks as the remediation and approval channel

The system is intentionally designed so other workers can be added later:

- Aider
- Claude Code
- Gemini CLI
- Continue
- future unknown tools

## Architectural principles

1. Self-contained by default
   - The package owns its own runtime config, infra config, test assets, logs, and artifacts.
   - It must not assume the host project has Redis, tracing, local services, scripts, or package-manager settings already installed.

2. Host-project agnostic
   - The control plane must not contain business logic tied to one repository.
   - Repository-specific instructions must live in config and task inputs, not in core code.

3. Adapter-driven integration
   - All worker agents are integrated through adapters behind a shared SDK.
   - The core must not contain agent-specific branching logic except at adapter registration boundaries.

4. Review-gated execution
   - Worker output is not trusted automatically.
   - Evidence must be collected and reviewed before approval, continuation, or merge.

5. Durable and observable
   - The system must preserve run state clearly enough to recover from interruptions.
   - Every important transition should produce structured logs and traceable internal events.

6. Test-first extensibility
   - Any new adapter must pass contract tests before it is considered valid.
   - Test scenarios must be reusable and not depend on the developer machine's accidental setup.

## System context

The control plane sits between:

- the host repository,
- one or more worker agents,
- one or more reviewer agents,
- and external systems such as GitHub, Redis, and observability endpoints.

The control plane does not replace the host repository workflow.
Instead, it supervises the workflow and records the lifecycle around it.

## High-level component model

### 1. Apps layer

#### `apps/control-plane`

Provides:

- HTTP/API endpoints
- webhook intake
- run and task inspection
- operational control surfaces

#### `apps/worker`

Provides:

- asynchronous job processing
- orchestration execution
- evidence collection
- review execution
- synchronization of external events into internal state

### 2. Contracts layer

#### `packages/contracts`

Defines shared schemas and types for:

- tasks
- runs
- events
- evidence
- reviews
- policies
- agent metadata

This package is the source of truth for all inter-package payloads.

### 3. Orchestration layer

#### `packages/orchestrator`

Responsible for:

- task planning
- lifecycle transitions
- review gate enforcement
- next-action decision logic

This package defines the core state machine.

### 4. Adapter layer

#### `packages/adapter-sdk`

Defines the stable integration interface for worker agents.

#### `packages/adapter-*`

One package per worker agent.

Each adapter translates:

- generic task input
- generic execution context
- generic result output

into and out of the conventions of a specific worker tool.

### 5. Reviewer layer

#### `packages/reviewer-perplexity`

Builds review prompts, sends review requests, parses results, and normalizes verdicts into the shared review schema.

Other reviewers can be added later by following the same pattern.

### 6. Evidence layer

#### `packages/evidence`

Builds the evidence bundle used for review.

Evidence may include:

- code diffs
- changed files
- test summaries
- command logs
- screenshots
- PR metadata
- session metadata

### 7. Integration layer

#### `packages/github-integration`

Handles:

- issues
- PRs
- checks
- repository metadata
- webhooks

This package isolates GitHub API behavior from orchestration logic.

### 8. Policy layer

#### `packages/policy-engine`

Evaluates:

- approval thresholds
- escalation rules
- retry rules
- branch/risk restrictions
- policy-specific next-action constraints

### 9. Observability layer

#### `packages/observability`

Handles:

- structured logs
- metrics
- traces
- correlation ids
- log redaction rules

### 10. Persistence and config layer

#### `packages/persistence`

Stores:

- tasks
- runs
- events
- artifacts
- references to evidence

#### `packages/config-loader`

Loads and validates:

- environment variables
- YAML config files
- prompt templates
- policy configuration

## Main workflow

The baseline workflow is:

1. A task is created.
2. The orchestrator selects a worker adapter.
3. The worker adapter executes the task.
4. External progress events are captured and mapped into internal run events.
5. Evidence is collected.
6. The reviewer evaluates the evidence.
7. The policy engine and review gate determine the next action.
8. The orchestrator either:
   - approves the result,
   - requests remediation,
   - retries,
   - escalates,
   - or terminates the run.

## Primary phase-1 path: Copilot PR flow

In phase 1, the preferred worker flow is GitHub Copilot cloud agent.

Why:

- Copilot cloud agent runs independently in GitHub’s cloud environment.
- It can work in the background.
- It creates pull requests.
- It can iterate through PR comments.
- It exposes session logs, files modified, commands run, and tests run.

This makes it a strong match for a supervisor model where:

- the worker produces a PR,
- the control plane gathers evidence from the PR and session,
- the reviewer evaluates the evidence,
- and remediation is sent back through structured PR comments.

Important known limitations of this worker path:

- it can only work within the assigned repository,
- it opens exactly one PR per assigned task,
- it cannot modify a PR it did not create.

These limitations must be reflected in adapter design and policy logic.

## Extension paths

The architecture must support future worker modes without changing core orchestration semantics.

Examples:

- Aider: local git-editing adapter
- Claude Code: CLI-driven worker adapter
- Gemini CLI: CLI or CI-driven worker adapter
- Continue: IDE or agent-session adapter

The contract must stay the same even when the worker style changes:

- PR-based worker
- local editing worker
- CLI worker
- long-running remote worker

## Self-containment model

The package must own:

- its ports,
- its Docker services,
- its env variable namespace,
- its artifacts,
- its logs,
- its test outputs,
- its temporary files,
- its runtime data directories.

The package must avoid:

- writing state into arbitrary host-project folders,
- relying on host Redis or host package-manager config,
- leaking logs into the host project root,
- assuming the host project uses the same Node version or scripts.

The only intended interaction with the host repository is through:

- repository content reads,
- controlled writes through worker tools,
- GitHub issues/PRs/checks,
- and explicit task inputs.

## Non-goals

Phase 1 will not:

- implement all agent adapters,
- build a rich UI before core contracts stabilize,
- trust raw LLM output directly,
- embed host-project-specific rules inside the orchestration core,
- or optimize prematurely for distributed microservice deployment.

## Implementation order

1. Docs and contracts
2. Adapter SDK
3. Orchestrator
4. Config loader / observability / persistence
5. Reviewer
6. Copilot PR adapter
7. Control-plane app and worker app
8. Tests, CI, and remaining adapters
