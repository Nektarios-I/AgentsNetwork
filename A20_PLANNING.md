# Milestone A20 Planning: Cursor Webhook Dedup Parity

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [A19_PLANNING.md](A19_PLANNING.md)

---

## Mission

Apply the same delivery dedup/replay model to Cursor webhooks as GitHub.

---

## Delivered

### A20.1 — Cursor delivery identity
- `resolveCursorDeliveryId()` prefers `X-Cursor-Delivery`, `X-ACP-Delivery`, or `X-Request-Id`
- Falls back to `cursor:<runId>:<cursorRunId|adapterRunId|status>`

### A20.2 — Cursor dedup + replay routes
- Cursor webhooks stored in `WebhookDeliveryStore` and deduped before queueing
- `POST /webhooks/cursor/replay/:deliveryId`
- `POST /webhooks/replay/:deliveryId` replays by stored source (github or cursor)
- `GET /webhooks/deliveries?source=github|cursor` filter

### A20.3 — CLI + metrics
- `webhook list --source cursor`
- `webhook replay <deliveryId>` uses unified replay endpoint
- `acp_webhooks_cursor_duplicate_total` counter

---

## Next (A21+)

- Open PR for `a2-operational-foundation`
- Webhook delivery retention policy config
- UI delivery inspector (separate thread)
