# Milestone A21 Planning: Webhook Delivery Retention Config

**Date:** 2026-07-15  
**Status:** COMPLETE  
**Prerequisite:** [A20_PLANNING.md](A20_PLANNING.md)

---

## Mission

Make webhook dedup/envelope retention configurable and prune stored delivery indexes automatically.

---

## Delivered

### A21.1 — Retention configuration
- `resolveWebhookDeliveryConfiguration()` in `@acp/config-loader`
- Env vars:
  - `ACP_WEBHOOK_DELIVERY_TTL_SECONDS` (dedup key TTL, default 7d)
  - `ACP_WEBHOOK_ENVELOPE_TTL_SECONDS` (stored payload TTL, default matches dedup)
  - `ACP_WEBHOOK_DELIVERY_MAX_INDEX` (max indexed deliveries, default 500)

### A21.2 — Store pruning + envelope expiry
- Envelope keys now expire with `EX`
- Index prunes oldest entries beyond `maxIndexEntries`
- Pruned envelopes and dedup keys are deleted explicitly

### A21.3 — API visibility
- `GET /webhooks/deliveries` includes `retention` options in response

---

## Examples

```env
ACP_WEBHOOK_DELIVERY_TTL_SECONDS=86400
ACP_WEBHOOK_ENVELOPE_TTL_SECONDS=172800
ACP_WEBHOOK_DELIVERY_MAX_INDEX=200
```

---

## Next (A22+)

- Open PR for `a2-operational-foundation`
- Release tag `v0.2.0` for image publish pipeline
- UI delivery inspector (separate thread)
