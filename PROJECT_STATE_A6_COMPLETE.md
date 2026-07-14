# Project State: Milestone A6 Complete

**Date:** 2026-07-14  
**Status:** COMPLETE

---

## Summary

Full verification pass across A2–A5 with targeted fixes so stub and live paths work together logically. Adds durable adapter state, policy enforcement, GitHub App auth scaffolding, and failure handling.

---

## Cross-batch fixes

| Issue | Fix |
|-------|-----|
| PR follow-up never wired | Webhook → adapter record `prNumber`; follow-up context from projection |
| Adapter state lost on restart | `AdapterRunRecordStore` in Redis |
| Orphan webhooks | Projection seeded at task submit |
| Policy YAML decorative | Review gate + next-action policy mapping |
| Perplexity API hang | Live reviewer catches errors → escalate |
| Duplicate remediation events | `remediation_followup_sent` event type |

---

## Validation

```powershell
node scripts/resolve-pnpm.mjs install --no-frozen-lockfile
node scripts/resolve-pnpm.mjs run typecheck
node scripts/resolve-pnpm.mjs test
$env:ACP_REDIS_URL="redis://127.0.0.1:6379"; node scripts/resolve-pnpm.mjs run test:e2e
```

---

## Human-only

See [docs/A3_ENV_SETUP.md](docs/A3_ENV_SETUP.md) and [A6_PLANNING.md](A6_PLANNING.md) for GitHub App variables.
