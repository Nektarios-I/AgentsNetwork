import { describe, expect, it } from "vitest";
import {
  isAdapterStatusInFlight,
  isTerminalAdapterStatus,
  shouldDeferForAsyncAdapterCompletion
} from "../../apps/worker/src/integration/async-adapter.ts";
import { resolveIntegrationConfiguration } from "../../packages/config-loader/src/integration-config.ts";

describe("async adapter completion", () => {
  it("defers live cursor-agent runs while adapter is in flight", () => {
    const integration = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_CURSOR_API_KEY: "cursor_test"
    });

    expect(
      shouldDeferForAsyncAdapterCompletion({
        adapterId: "cursor-agent",
        integration,
        status: { state: "running" },
        isRerun: false
      })
    ).toBe(true);
  });

  it("does not defer stub cursor-agent runs", () => {
    const integration = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_CURSOR_API_KEY: ""
    });

    expect(
      shouldDeferForAsyncAdapterCompletion({
        adapterId: "cursor-agent",
        integration,
        status: { state: "running" },
        isRerun: false
      })
    ).toBe(false);
  });

  it("does not defer after adapter poll completed rerun", () => {
    const integration = resolveIntegrationConfiguration({
      NODE_ENV: "development",
      ACP_CURSOR_API_KEY: "cursor_test"
    });

    expect(
      shouldDeferForAsyncAdapterCompletion({
        adapterId: "cursor-agent",
        integration,
        status: { state: "running" },
        isRerun: true
      })
    ).toBe(false);
  });

  it("classifies terminal adapter states", () => {
    expect(isTerminalAdapterStatus("completed")).toBe(true);
    expect(isTerminalAdapterStatus("failed")).toBe(true);
    expect(isAdapterStatusInFlight("running")).toBe(true);
    expect(isAdapterStatusInFlight("completed")).toBe(false);
  });
});
