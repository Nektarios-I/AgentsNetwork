# Project State: Milestone A14 Complete

**Date:** 2026-07-15  
**Status:** COMPLETE

---

## Summary

ACP now exposes **recent run history** via API/CLI and records **GitHub CI check_run metadata** on run projections.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Run list | `GET /runs`, `dev-cli run list` |
| Index | Redis sorted set `run-projection:index` |
| CI metadata | `githubCheckRun` on webhook apply |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
node scripts/dev-cli.mjs run list
```
