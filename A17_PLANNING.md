# Milestone A17 Planning: Run Log Tail & Checks Rollup

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [A16_PLANNING.md](A16_PLANNING.md)

---

## Mission

Expose adapter CLI logs over HTTP for tailing, stream them through `dev-cli run follow`, and roll up GitHub check status into a policy-friendly summary.

---

## Delivered

### A17.1 — Run log tail API
- `resolveRunLogSources()` + `readRunLogTail()` in control-plane (`apps/control-plane/src/lib/run-log-tail.ts`)
- `GET /runs/:runId/logs?stream=stdout|stderr|all&offset=N`
- Reads only paths recorded on the run projection (submission/status metadata or adapter references)

### A17.2 — CLI log streaming
- `node scripts/dev-cli.mjs run logs <runId> [--stream stdout|stderr|both] [--offset N]`
- `node scripts/dev-cli.mjs run follow <runId> --logs [--log-stream stdout|stderr|both]`

### A17.3 — GitHub checks rollup
- `githubChecksSummary` on run metadata (`pending` / `passing` / `failing`)
- `requireChecksSummary` blocks while checks are still pending
- `blockOnFailedGitHubChecks` uses rollup `failedChecks` list

---

## Examples

```powershell
node scripts/dev-cli.mjs run follow <runId> --logs
node scripts/dev-cli.mjs run logs <runId> --stream both
curl "http://127.0.0.1:3000/runs/<runId>/logs?stream=stdout&offset=0"
```

---

## Next (A18+)

- Persist log offsets in run metadata for resume-after-restart
- Required-check allowlist in policy YAML
- UI thread log viewer (separate)
