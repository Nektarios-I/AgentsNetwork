import { describe, expect, it } from "vitest";
import { resolveWebhookDeliveryConfiguration } from "../../packages/config-loader/src/webhook-config.ts";

describe("A21 webhook delivery retention config", () => {
  it("defaults dedup and envelope TTL to seven days", () => {
    const config = resolveWebhookDeliveryConfiguration({});
    expect(config.dedupTtlSeconds).toBe(7 * 24 * 60 * 60);
    expect(config.envelopeTtlSeconds).toBe(7 * 24 * 60 * 60);
    expect(config.maxIndexEntries).toBe(500);
  });

  it("reads custom retention env vars with bounds", () => {
    const config = resolveWebhookDeliveryConfiguration({
      ACP_WEBHOOK_DELIVERY_TTL_SECONDS: "7200",
      ACP_WEBHOOK_ENVELOPE_TTL_SECONDS: "14400",
      ACP_WEBHOOK_DELIVERY_MAX_INDEX: "50"
    });

    expect(config.dedupTtlSeconds).toBe(7200);
    expect(config.envelopeTtlSeconds).toBe(14400);
    expect(config.maxIndexEntries).toBe(50);
  });
});
