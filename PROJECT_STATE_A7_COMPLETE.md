# Project State: Milestone A7 Complete

**Date:** 2026-07-14  
**Status:** COMPLETE

---

## Summary

ACP can dispatch tasks to a **Cursor SDK agent** via the `cursor-agent` worker adapter. Stub mode works without secrets; live mode launches real agents when `ACP_CURSOR_API_KEY` is set.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Adapter | `packages/adapter-cursor-agent` |
| SDK | `@cursor/sdk` with `Agent.create` / `Agent.resume` |
| Modes | Local (default) or cloud via `ACP_CURSOR_RUNTIME` |
| Remediation | `sendFollowup` resumes agent with reviewer instructions |
| CLI | `dev-cli task submit --adapter cursor-agent` |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs test
node scripts/dev-cli.mjs task submit --adapter cursor-agent --objective "cursor stub check"
```

---

## Human-only

`ACP_CURSOR_API_KEY` — [docs/A7_CURSOR_AGENT_SETUP.md](docs/A7_CURSOR_AGENT_SETUP.md)
