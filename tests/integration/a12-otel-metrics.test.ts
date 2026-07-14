import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  normalizeOtlpMetricsEndpoint,
  resolveOtelConfiguration
} from "../../packages/config-loader/src/otel-config.ts";
import {
  createInMemoryMetricRegistry,
  initializeOtelMetrics,
  installOtelMetricsBridge,
  isOtelMetricsEnabled
} from "../../packages/observability/src/index.ts";

const root = join(import.meta.dirname, "../..");

describe("A12 OTLP metrics and deploy artifacts", () => {
  it("resolves separate traces and metrics OTLP endpoints", () => {
    const config = resolveOtelConfiguration({
      ACP_OTEL_ENABLED: "true",
      ACP_OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector:4318/v1/traces"
    });

    expect(config.metricsEndpoint).toBe("http://collector:4318/v1/metrics");
  });

  it("normalizes metrics endpoint paths", () => {
    expect(normalizeOtlpMetricsEndpoint("http://localhost:4318")).toBe("http://localhost:4318/v1/metrics");
    expect(normalizeOtlpMetricsEndpoint("http://localhost:4318/v1/traces")).toBe(
      "http://localhost:4318/v1/metrics"
    );
  });

  it("does not enable OTLP metrics bridge when OTEL is disabled", () => {
    const registry = createInMemoryMetricRegistry();
    initializeOtelMetrics({
      enabled: false,
      serviceName: "noop",
      metricsEndpoint: "http://127.0.0.1:4318/v1/metrics"
    });
    installOtelMetricsBridge(registry);
    registry.incrementCounter("acp_tasks_submitted_total", 2);
    expect(registry.getCounter("acp_tasks_submitted_total")).toBe(2);
    expect(isOtelMetricsEnabled()).toBe(false);
  });

  it("ships kubernetes and helm otel-collector manifests", () => {
    const k8s = readFileSync(join(root, "deploy/kubernetes/otel-collector.yaml"), "utf8");
    const helm = readFileSync(join(root, "deploy/helm/acp/templates/otel-collector.yaml"), "utf8");

    expect(k8s).toContain("name: acp-otel-collector");
    expect(k8s).toContain("pipelines:");
    expect(helm).toContain("otel.collector.enabled");
    expect(existsSync(join(root, "deploy/kubernetes/kustomization.yaml"))).toBe(true);
  });

  it("signs release images with cosign in workflow", () => {
    const workflow = readFileSync(join(root, ".github/workflows/release-images.yml"), "utf8");
    expect(workflow).toContain("cosign-installer");
    expect(workflow).toContain("cosign sign");
    expect(workflow).toContain("id-token: write");
  });
});
