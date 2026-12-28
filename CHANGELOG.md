# Changelog

All notable packaged releases of Agent Control Plane are recorded here.

## [0.3.0] — December 2026, final release

ACP is a completed experiment and is not actively maintained. See the [case study](docs/CASE_STUDY.md).

- Stabilisation: defects fixed test first, including a CI end-to-end job that passed without running any test ([record](docs/STABILISATION.md))
- Task queue, check-in summary and pull requests with evidence, tested with stand-ins
- Claude Code as worker and reviewer, proven in small live runs
- Ten-task comparison: ACP was not more correct than the agent alone
- `templates/agent-gate`: a reusable CI check

## [0.2.0] — 2026-07-20 (prepared; tag push is human-only)

First operational release candidate for the `a2-operational-foundation` line.

### Operator & control plane

- Task submit / run follow via CLI and HTTP API
- Stub/live switching for GitHub, Perplexity, Cursor, and scaffold CLIs
- Remediation loops with policy caps
- Run history, log tail with offset resume
- GitHub check aggregation, rollup summary, and `requiredGitHubChecks` allowlist
- GitHub + Cursor webhook ingest, dedup, replay, and configurable retention

### Deploy & observability

- Container images, Helm chart, Kubernetes manifests
- Prometheus metrics and optional OpenTelemetry tracing/metrics
- GHCR publish workflow on `v*` tags with cosign signing and Syft SBOM

### Ship gate (A22)

- Documentation brought current through A21
- Root version set to `0.2.0`
- Human checklist for remote, PR, and release tag

### Not in this release

- Multi-tenant auth
- Per-repo required-check overlays (use policy profiles today)
- GitHub App multi-installation webhook routing
- Guaranteed live-provider behavior without operator secrets

## [0.0.0] — prior

Pre-release local development (A1 and early scaffold era).
