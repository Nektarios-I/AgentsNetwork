# Testing Folder

This folder contains testing assets, plans, scenarios, reports, and generated outputs that support automated tests.

## Why this folder exists

The project needs a stable place for non-code testing assets that should not live inside executable test suites.

Examples:

- scenario definitions
- reusable fixtures too large or operational for `tests/fixtures`
- manual verification plans
- golden outputs
- benchmark notes
- generated reports

## Planned internal structure

- `unit/` — notes and fixtures for unit-level behavior
- `contract/` — adapter contract matrices and compatibility cases
- `integration/` — multi-component scenarios and infra-backed cases
- `e2e/` — full pipeline scenarios
- `smoke/` — minimal verification scenarios
- `performance/` — timing and throughput scenarios
- `fixtures/` — reusable inputs and expected outputs
- `reports/` — generated test reports
- `output/` — temporary local outputs ignored by git
- `tmp/` — ephemeral scratch data

## Rules

- Executable test code belongs under `tests/`.
- Long-lived scenario assets may live here.
- Generated outputs must stay under `testing/output` or `testing/reports`.
- No host-project test artifacts should be written outside this folder.

## Phase 1 testing stack

- Vitest for unit and most TypeScript integration tests
- Testcontainers for real-service integration tests
- Contract test harnesses for every adapter
- Smoke tests for local setup validation
