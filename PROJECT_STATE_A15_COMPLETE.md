# Project State: Milestone A15 Complete

**Date:** 2026-07-15  
**Status:** COMPLETE

---

## Summary

Scaffold adapters now support **opt-in live CLI execution**, and the orchestrator enforces **GitHub check_run policy gates**.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Scaffold CLI | `ACP_*_CLI_COMMAND` → live subprocess |
| Adapters | `claude-code`, `gemini-cli`, `continue`, `aider` |
| Check gate | Policy `validation.requireChecksSummary` |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
node scripts/dev-cli.mjs task submit --adapter claude-code --objective "stub test"
```
