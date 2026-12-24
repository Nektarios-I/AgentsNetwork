# Milestone A16 Planning: Async Scaffold CLI & PR Check Aggregation

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [A15_PLANNING.md](A15_PLANNING.md)

---

## Mission

Run live scaffold CLI adapters asynchronously with streamed logs, and aggregate multiple GitHub `check_run` / `check_suite` outcomes for policy gates.

---

## Delivered

### A16.1 — Async scaffold CLI + log streaming
- Live scaffold adapters default to async (`ACP_SCAFFOLD_CLI_ASYNC=true`)
- `submitTask` spawns detached subprocess, streams stdout/stderr to artifact files
- `getStatus` reports `logBytes` while running; adapter-poll resumes on completion
- Set `ACP_SCAFFOLD_CLI_ASYNC=false` for synchronous live CLI (A15 behavior)

### A16.2 — PR-level check aggregation
- `githubCheckRuns[]` metadata with upsert-by-name merge
- `check_suite` webhooks merge all `check_runs` from payload
- `evaluateGitHubCheckGate()` evaluates every recorded check (any failure blocks)

---

## Enable async live scaffold

```env
ACP_CLAUDE_CODE_CLI_COMMAND=claude
ACP_SCAFFOLD_WORKSPACE_ROOT=C:\path\to\repo
# default async; omit or set false for sync:
# ACP_SCAFFOLD_CLI_ASYNC=false
```

Submit with `--adapter claude-code`. Worker schedules `adapter-poll` until CLI exits.

---

## Next (A17+)

- CLI log tail endpoint / `run follow` streaming from artifact paths
- Check suite rollup summary (all required checks green)
- UI thread integration (separate)
