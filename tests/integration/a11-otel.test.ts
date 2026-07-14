import { describe, expect, it } from "vitest";
import { normalizeOtlpTracesEndpoint, resolveOtelConfiguration } from "../../packages/config-loader/src/otel-config.ts";
import { initializeOpenTelemetry, isOtelEnabled, withSpan } from "../../packages/observability/src/otel.ts";

describe("A11 OpenTelemetry instrumentation", () => {
  it("disables OTEL by default", () => {
    const config = resolveOtelConfiguration({});
    expect(config.enabled).toBe(false);
    expect(config.serviceName).toBe("agent-control-plane");
    expect(config.endpoint).toBe("http://127.0.0.1:4318/v1/traces");
    expect(config.metricsEndpoint).toBe("http://127.0.0.1:4318/v1/metrics");
  });

  it("enables OTEL when ACP_OTEL_ENABLED=true", () => {
    const config = resolveOtelConfiguration({
      ACP_OTEL_ENABLED: "true",
      ACP_OTEL_SERVICE_NAME: "acp-worker",
      ACP_OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector:4318"
    });

    expect(config.enabled).toBe(true);
    expect(config.serviceName).toBe("acp-worker");
    expect(config.endpoint).toBe("http://collector:4318/v1/traces");
    expect(config.metricsEndpoint).toBe("http://collector:4318/v1/metrics");
  });

  it("normalizes OTLP trace endpoint paths", () => {
    expect(normalizeOtlpTracesEndpoint("http://localhost:4318/")).toBe("http://localhost:4318/v1/traces");
    expect(normalizeOtlpTracesEndpoint("http://localhost:4318/v1/traces")).toBe("http://localhost:4318/v1/traces");
  });

  it("runs withSpan without a tracer when OTEL is disabled", async () => {
    expect(isOtelEnabled()).toBe(false);
    const value = await withSpan("test.span", { sample: true }, async () => 42);
    expect(value).toBe(42);
  });

  it("does not initialize OTEL when disabled", () => {
    initializeOpenTelemetry({
      enabled: false,
      serviceName: "noop",
      endpoint: "http://127.0.0.1:4318/v1/traces",
      metricsEndpoint: "http://127.0.0.1:4318/v1/metrics"
    });
    expect(isOtelEnabled()).toBe(false);
  });
});
