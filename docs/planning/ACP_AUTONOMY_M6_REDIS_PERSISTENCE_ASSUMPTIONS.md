# ACP Autonomy M6 — Redis persistence assumptions

These assumptions underpin the M6 restart/resume matrix. Tests treat Redis as the durable source of truth for waiting-state safety.

## Durable keys / stores

| Store | Key pattern | Survives CP restart | Survives worker restart | Notes |
|-------|-------------|---------------------|-------------------------|-------|
| `RunProjectionStore` | `run-projection:{runId}` + `run-projection:index` | yes | yes | Includes task snapshot for resume; legacy missing `risk_tier` defaults to `medium` on read |
| `ApprovalStore` | approval records + open indexes | yes | yes | Pending approvals remain decidable after CP restart |
| `HumanRequestStore` | human request records + open indexes | yes | yes | Open/deferred requests remain respondable after CP restart |
| `UsageStore` | usage records + submit fingerprints | yes | yes | Budget/dedupe state is Redis-backed |

## Restart matrix expectations

1. **Control-plane restart** while `awaiting_approval` / `awaiting_human`:
   - Redis still holds projection + approval/human request
   - New CP process can list, decide, respond
2. **Worker restart / crash** while `awaiting_*`:
   - Requeued `run-task` jobs must **not** auto-progress
   - Worker returns `waiting_for_human` and leaves waiting refs intact
3. **Redis availability**:
   - If Redis is unavailable, CP/worker cannot safely resume human waits
   - M6 does not invent an alternate in-memory fallback for waiting state

## E2E isolation assumption

Local e2e stacks share the same Redis URL and BullMQ queue names (`run-task`, etc.).
Therefore:

- `pnpm test:e2e` runs with `--no-file-parallelism`
- M6 e2e suites are `describe.sequential` and start/stop one stack at a time

Parallel stacks can otherwise steal jobs and drop stack-specific env (for example approval expiry deadlines).

## Migration defaults (read-time)

- Missing `task` snapshot: projection remains readable; `POST /runs/:id/resume` returns `409`
- Missing `risk_tier`: resolved to `medium` on read (`normalize_legacy_projection` / GET `/runs/:id`)
