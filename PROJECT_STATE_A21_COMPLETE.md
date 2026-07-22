# Project State: Milestone A21 Complete

**Date:** 2026-07-15 (delivery) / 2026-07-20 (recorded in-repo)  
**Status:** COMPLETE  
**Branch:** `a2-operational-foundation` @ `29fe197`

---

## Summary

Webhook delivery retention is configurable. Dedup keys and stored envelopes expire via TTL, and the recent-delivery index prunes oldest entries beyond a max size.

---

## Key deliverables

| Area | Detail |
|------|--------|
| Config | `resolveWebhookDeliveryConfiguration()` in `@acp/config-loader` |
| Env | `ACP_WEBHOOK_DELIVERY_TTL_SECONDS`, `ACP_WEBHOOK_ENVELOPE_TTL_SECONDS`, `ACP_WEBHOOK_DELIVERY_MAX_INDEX` |
| Store | Envelope `EX` TTL + index prune + cleanup of pruned keys |
| API | `GET /webhooks/deliveries` includes `retention` block |

---

## Defaults

| Variable | Default |
|----------|---------|
| Dedup TTL | 7 days |
| Envelope TTL | matches dedup |
| Max index | 500 |

---

## Validation (at A21 commit)

| Check | Result |
|-------|--------|
| Unit/integration | 123 passed |
| E2E | 3 passed |

---

## Follow-on

Ship readiness for the full A2–A21 branch is **A22** — see [A22_PLANNING.md](A22_PLANNING.md) and [PROJECT_HANDOFF_A21.md](PROJECT_HANDOFF_A21.md).
