# Testing

This folder is the package-owned home for test organization, reusable fixtures, and disposable output.

It is intentionally separate from `tests/` so the repository can keep executable specs distinct from generated artifacts and shared run data.

## Recommended implementation

- Use Vitest for unit and most package-level tests.
- Use contract tests for adapter conformance.
- Use Testcontainers for integration tests that need real services.
- Keep fixtures small, versioned, and deterministic.
- Keep generated output out of the executable test tree.

## Suggested layout

- `testing/unit/` — pure logic, schema, and utility tests.
- `testing/contract/` — adapter SDK contract verification.
- `testing/integration/` — tests using Redis, GitHub fixtures, or other real services.
- `testing/e2e/` — full workflow tests from task intake to review outcome.
- `testing/fixtures/` — reusable input data, payloads, and sample artifacts.
- `testing/reports/` — generated summaries and test reports.
- `testing/output/` — temporary local output that should not be committed.

## Operating rules

- Tests should not depend on host-project tooling.
- Tests should not write outside this folder or other package-owned paths.
- Fast tests should remain fast enough for daily use.
- Integration tests should be disposable and reproducible.
