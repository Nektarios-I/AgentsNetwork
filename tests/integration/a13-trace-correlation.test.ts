import { describe, expect, it, vi, afterEach } from "vitest";
import { createConsoleLogger } from "../../packages/observability/src/logger.ts";
import { getTraceCorrelationFields } from "../../packages/observability/src/trace-correlation.ts";
import {
  initializeInMemoryOpenTelemetry,
  shutdownOpenTelemetry,
  withSpan
} from "../../packages/observability/src/otel.ts";

describe("A13 trace-log correlation", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await shutdownOpenTelemetry();
  });

  it("returns empty correlation fields without an active span", () => {
    expect(getTraceCorrelationFields()).toEqual({});
  });

  it("includes trace_id and span_id in JSON logs when a span is active", async () => {
    initializeInMemoryOpenTelemetry({ serviceName: "test" });

    const logs: string[] = [];
    vi.spyOn(console, "info").mockImplementation((message) => {
      logs.push(String(message));
    });

    const logger = createConsoleLogger({ service: "test", format: "json" });

    await withSpan("test.correlation", { sample: true }, async () => {
      logger.info("inside span", { runId: "run-1" });
    });

    const payload = JSON.parse(logs[0] ?? "{}");
    expect(payload.trace_id).toMatch(/[a-f0-9]{32}/);
    expect(payload.span_id).toMatch(/[a-f0-9]{16}/);
    expect(payload.context?.runId).toBe("run-1");
  });

  it("includes trace_id in pretty logs when a span is active", async () => {
    initializeInMemoryOpenTelemetry({ serviceName: "test" });

    const logs: string[] = [];
    vi.spyOn(console, "info").mockImplementation((message) => {
      logs.push(String(message));
    });

    const logger = createConsoleLogger({ service: "test", format: "pretty" });

    await withSpan("test.pretty", {}, async () => {
      logger.info("pretty span log");
    });

    expect(logs[0]).toContain("trace_id=");
  });
});

describe("A13 deploy artifacts", () => {
  it("supports external OTLP endpoint in helm values", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const root = join(import.meta.dirname, "../..");
    const values = readFileSync(join(root, "deploy/helm/acp/values.yaml"), "utf8");
    const configmap = readFileSync(join(root, "deploy/helm/acp/templates/configmap.yaml"), "utf8");
    const workflow = readFileSync(join(root, ".github/workflows/release-images.yml"), "utf8");

    expect(values).toContain("externalEndpoint:");
    expect(configmap).toContain("otel.externalEndpoint");
    expect(workflow).toContain("syft");
    expect(workflow).toContain("upload-artifact");
  });
});
