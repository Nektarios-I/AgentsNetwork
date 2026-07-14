# A2 Checklist: Operational Foundation

**Branch:** `a2-operational-foundation`  
**Status:** COMPLETE — SIGNED OFF (2026-07-14)

See [PROJECT_STATE_A2_COMPLETE.md](PROJECT_STATE_A2_COMPLETE.md).

## Sub-Milestones

- [x] **A2.1** Dev environment diagnosis & repair
  - Project-local pnpm (`scripts/resolve-pnpm.mjs`)
  - WSL Redis support, `127.0.0.1` default
  - `diagnose-startup.mjs`, config-loader fixes

- [x] **A2.2** Structured logging & observability
  - `@acp/observability` wired into control-plane + worker
  - `ACP_LOG_FORMAT=pretty|json`
  - Context: runId, taskId, jobId, correlationId

- [x] **A2.3** Dev stack startup script
  - `dev.mjs`, `dev-down.mjs`, `logs.mjs`
  - Log capture under `logs/dev-<timestamp>/`
  - Ctrl+C graceful shutdown

- [x] **A2.4** Task CLI tool
  - `dev-cli.mjs`: submit, status, events, follow
  - Auto-detects control-plane URL from dev session

- [x] **A2.5** End-to-end validation test
  - `tests/e2e/dev-stack.e2e.ts`
  - `pnpm test:e2e` (isolated port 3099)

- [x] **A2.6** Documentation & hardening
  - README, SETUP, DEVELOPMENT, A2_CHECKLIST
  - `resolveStartupConfiguration()` at app startup
  - `.env.example` updated

## Validation Gate (run locally)

```powershell
node scripts/bootstrap.mjs
pnpm test
pnpm test:e2e
node scripts/dev.mjs
node scripts/dev-cli.mjs task submit --objective "A2 sign-off"
node scripts/dev-down.mjs
```

## Deferred to A3+

- Real GitHub/Copilot adapter integration
- Perplexity reviewer wiring (replace placeholder in worker)
- Full YAML policy/agent config normalization
- GitHub webhook → internal events
- Remediation loops with policy caps
