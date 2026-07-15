import { describe, expect, it } from "vitest";
import {
  normalizeCursorWebhookEvent,
  resolveCursorDeliveryId
} from "../../packages/adapter-cursor-agent/src/cursor-webhook-events.ts";

describe("A20 cursor webhook delivery ids", () => {
  it("prefers explicit cursor delivery headers", () => {
    const event = normalizeCursorWebhookEvent({
      runId: "run-1",
      status: "finished",
      cursorRunId: "cursor-run-1"
    });

    expect(event).toBeTruthy();
    expect(
      resolveCursorDeliveryId(
        {
          "x-cursor-delivery": "delivery-123"
        },
        event!
      )
    ).toBe("delivery-123");
  });

  it("falls back to a stable synthetic delivery id", () => {
    const event = normalizeCursorWebhookEvent({
      runId: "run-1",
      status: "finished",
      cursorRunId: "cursor-run-1"
    });

    expect(
      resolveCursorDeliveryId({}, event!)
    ).toBe("cursor:run-1:cursor-run-1");
  });
});
