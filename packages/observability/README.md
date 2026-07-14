# Observability

Shared logging, metrics, and tracing helpers for the control plane.

## Structured logging

`createConsoleLogger({ service: "control-plane" })` emits JSON logs by default.

For local development, set:

```env
ACP_LOG_FORMAT=pretty
NODE_ENV=development
```

Pretty logs include `timestamp`, `service`, `level`, `message`, and optional `context` fields such as `runId`, `taskId`, `jobId`, and `correlationId`.

## Log context

Use `logger.child({ runId, taskId, correlationId })` to attach trace context for a single run lifecycle.
