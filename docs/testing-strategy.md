# Testing Strategy

## Purpose

This document defines the testing strategy for the Agent Control Plane.

The testing model must support:

- self-contained execution
- deterministic core logic testing
- contract enforcement for adapters
- integration testing with real supporting services
- fast local iteration without hidden machine assumptions

## Testing goals

- Validate core orchestration correctness
- Prevent adapter contract drift
- Keep worker integrations replaceable
- Verify self-containment requirements
- Verify observability and evidence handling
- Separate fast tests from environment-heavy tests

## Testing stack

### Unit and most package-level tests

Use Vitest.

Reasons:

- fast startup
- strong TypeScript support
- modern developer ergonomics
- suitable for monorepo package testing

### Integration tests with real services

Use Testcontainers where appropriate.

Reasons:

- avoids reliance on host-installed infrastructure
- supports disposable real-service environments
- keeps integration tests reproducible

### Contract tests

Use a shared contract test harness in `packages/testkit`.

Reasons:

- all adapters must obey the same behavioral contract
- adapter tests should be comparable
- future adapters must be validated consistently

## Test categories

### 1. Unit tests

Purpose:

- verify pure logic
- verify state transitions
- verify policy decisions
- verify normalization utilities
- verify config parsing

Characteristics:

- fast
- deterministic
- no external services
- no real network

Examples:

- lifecycle transition validation
- review verdict normalization
- evidence completeness classification
- policy rule evaluation

### 2. Contract tests

Purpose:

- verify every adapter implements the shared contract correctly

Characteristics:

- common harness
- reusable expectations
- may use fakes or controlled adapter test doubles
- should validate capability declaration, status normalization, and error classification

Examples:

- manifest schema compliance
- required method behavior
- unsupported capability handling
- cancellation semantics
- follow-up instruction semantics

### 3. Integration tests

Purpose:

- verify multiple packages work together with real dependencies

Characteristics:

- may use Redis or other infrastructure
- should run in isolated disposable environments
- should avoid dependence on external internet or production accounts by default

Examples:

- queue-to-worker-to-orchestrator flow
- evidence collection against fixture PR data
- persistence repository behavior against real backing service

### 4. End-to-end tests

Purpose:

- verify the phase-1 vertical slice

Characteristics:

- orchestrates task intake through review decision
- uses either fakes or heavily sandboxed adapters
- should prove that the main control path is wired correctly

Examples:

- create task -> fake adapter produces diff -> evidence collected -> review normalized -> remediation decision
- Copilot PR path simulation from fixtures

### 5. Smoke tests

Purpose:

- verify the local environment can boot and basic dependencies are healthy

Characteristics:

- fast
- minimal assertions
- helpful before CI or manual demos

Examples:

- config loads
- Redis reachable
- worker boot succeeds
- health endpoint responds

### 6. Self-containment tests

Purpose:

- verify that the package stays isolated from the host repository

Examples:

- path resolution remains inside package-owned directories
- unprefixed env vars are rejected
- logs are written only to package-owned locations
- test output remains namespaced

### 7. Performance and soak tests

Purpose:

- verify the system remains usable as daily tooling

Examples:

- queue throughput under repeated small tasks
- repeated remediation loop behavior
- log volume sanity
- persistence growth expectations

These are not phase-1 blockers but should be designed in early.

## CI vs local behavior

### Local development

Optimize for:

- speed
- quick feedback
- incremental execution
- optional reusable containers where acceptable

### CI

Optimize for:

- isolation
- reproducibility
- no hidden local state
- no dependence on reusable containers or cached running services

Reusable Testcontainers may be useful locally, but CI should avoid depending on reusable container behavior.

## Coverage expectations

Use Vitest coverage with the default V8 provider unless a specific package needs something else.

Coverage should emphasize:

- orchestrator
- policy engine
- config loader
- evidence normalization
- adapter SDK contract logic

Suggested minimum initial thresholds:

- lines: 80
- functions: 80
- branches: 75
- statements: 80

Critical packages may require higher thresholds later.

## Fixture strategy

Use fixtures for:

- GitHub webhook payloads
- PR summaries
- worker output samples
- reviewer output samples
- malformed output cases

Rules:

- fixtures must be minimal but realistic
- fixtures should be versioned with clear source context
- fixtures should not contain real secrets

## Test data ownership

Test data belongs in package-owned folders only.

Use:

- `tests/fixtures/` for executable test fixture inputs
- `testing/fixtures/` for larger scenario assets and reusable support data
- `testing/reports/` for generated reports
- `testing/output/` for local temporary outputs

## Failure analysis

When tests fail, logs and artifacts should be easy to inspect.

Recommended outputs:

- normalized event trail
- final run snapshot
- policy evaluation summary
- reviewer payload summary
- captured error classification

## Phase-1 required test focus

Before phase 1 is considered usable, test at least:

- lifecycle transition rules
- review policy decisions
- evidence completeness checks
- config validation
- Copilot PR adapter contract compliance
- Perplexity reviewer response normalization
- one vertical slice integration path

## Non-goals

The phase-1 testing strategy does not require:

- exhaustive UI testing
- live production account integration tests by default
- all future adapters implemented
- high-scale performance benchmarking before the core flow is stable
