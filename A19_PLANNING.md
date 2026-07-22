# Milestone A19 Planning: GitHub Webhook Dedup & Replay

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [A18_PLANNING.md](A18_PLANNING.md)

---

## Mission

Deduplicate GitHub webhook deliveries by `X-GitHub-Delivery`, persist envelopes for inspection, and support explicit replay.

---

## Delivered

### A19.1 — Delivery dedup store
- `WebhookDeliveryStore` in `@acp/persistence`
- Redis `SET NX` dedup keys (7-day TTL) plus stored envelopes
- Recent delivery index for listing

### A19.2 — Control-plane routes
- Duplicate GitHub webhooks return `{ accepted: true, duplicate: true }` without re-queueing
- `GET /webhooks/deliveries?limit=N` lists stored deliveries
- `POST /webhooks/github/replay/:deliveryId` re-queues a stored delivery (`replay: true`)

### A19.3 — CLI + metrics
- `node scripts/dev-cli.mjs webhook list`
- `node scripts/dev-cli.mjs webhook replay <deliveryId>`
- `acp_webhooks_github_duplicate_total` counter

---

## Examples

```powershell
curl -H "X-GitHub-Event: check_run" -H "X-GitHub-Delivery: abc-123" ...
node scripts/dev-cli.mjs webhook list --limit 10
node scripts/dev-cli.mjs webhook replay abc-123
```

Deliveries without `X-GitHub-Delivery` skip dedup (dev/local).

---

## Next (A20+)

- Commit A16–A19 and open PR for `a2-operational-foundation`
- Cursor webhook dedup parity
- UI delivery inspector (separate thread)
