# Milestone A15 Planning: Scaffold CLI Live Mode & GitHub Check Gates

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [PROJECT_STATE_A14_COMPLETE.md](PROJECT_STATE_A14_COMPLETE.md)

---

## Mission

Enable opt-in live CLI execution for scaffold adapters and enforce GitHub `check_run` outcomes at orchestration time.

---

## Delivered

### A15.1 — Scaffold CLI adapters (stub/live)
- Shared `ScaffoldCliAdapter` in `@acp/adapter-sdk`
- `ACP_*_CLI_COMMAND` env vars enable live subprocess mode
- Wired: `claude-code`, `gemini-cli`, `continue`, `aider`

### A15.2 — GitHub check gate
- `validation` block on `PolicyConfig`
- `evaluateGitHubCheckGate()` blocks approval on missing/failed checks
- Honours `requireChecksSummary` and `blockOnFailedGitHubChecks` from policy YAML

---

## Enable live scaffold adapter

```env
ACP_CLAUDE_CODE_CLI_COMMAND=claude
ACP_SCAFFOLD_WORKSPACE_ROOT=C:\path\to\repo
```

Submit with `--adapter claude-code`. Omit env var for stub mode (default).

---

## Next (A16+)

- Async scaffold CLI runs with log streaming
- PR-level check aggregation across multiple check_runs
- UI thread integration (separate)
