# Logging Folder

This folder contains logging policy, schemas, sample outputs, archival rules, and local sink directories for the control plane.

## Why this folder exists

The project needs a package-owned operational logging area that does not collide with host-project logs.

Runtime logging code belongs in `packages/observability/`.
Operational logging assets belong here.

## Planned internal structure

- `schemas/` — log event schemas and examples
- `policies/` — redaction, retention, and level policies
- `samples/` — representative JSON logs for development and tests
- `runs/` — local run logs (gitignored)
- `archive/` — exported or collector-forwarded local archives
- `tmp/` — transient logging buffers (gitignored)

## Logging rules

- Logs must be structured JSON by default.
- Every log entry should include service name, run id, and correlation id where available.
- Secrets and tokens must be redacted.
- Human-friendly pretty printing is a development concern, not the default storage format.
- Log files must remain package-owned and namespaced.

## Phase 1 logging stack

- Pino as the runtime logger
- Child loggers for scoped context
- Redaction for sensitive fields
- Optional OpenTelemetry correlation for traces and logs
