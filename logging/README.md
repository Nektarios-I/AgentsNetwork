# Logging

This folder holds package-owned logging conventions, runtime output, and archival log data.

## Recommended implementation

- Use Pino for structured JSON logging.
- Create one root logger and derive child loggers per task, run, adapter, and request.
- Redact secrets at the logger boundary.
- Keep logs inside package-owned paths instead of relying on host-project folders.

## Suggested layout

- `logging/runs/` — structured logs for active and recent runs.
- `logging/archive/` — retained historical logs and snapshots.
- `logging/redaction/` — redaction policy or field lists.
- `logging/schemas/` — event schema definitions if they become necessary.

## Logging rules

- Do not log raw tokens, API keys, or webhook secrets.
- Prefer JSON logs over ad hoc text logs.
- Include task id, run id, adapter id, and request correlation ids when available.
- Keep log volume controlled so the package remains usable daily.
