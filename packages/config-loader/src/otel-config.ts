import {
  normalizeOtlpBaseEndpoint,
  normalizeOtlpMetricsEndpoint
} from "./otel-metrics-config.ts";

export interface ResolvedOtelConfiguration {
  enabled: boolean;
  serviceName: string;
  endpoint: string;
  metricsEndpoint: string;
}

function isEnabledFlag(value: string | undefined): boolean {
  return (value ?? "false").toLowerCase() === "true";
}

export function normalizeOtlpTracesEndpoint(endpoint: string): string {
  const base = normalizeOtlpBaseEndpoint(endpoint);
  return `${base}/v1/traces`;
}

export { normalizeOtlpMetricsEndpoint, normalizeOtlpBaseEndpoint } from "./otel-metrics-config.ts";

export function resolveOtelConfiguration(env: NodeJS.ProcessEnv = process.env): ResolvedOtelConfiguration {
  const enabled = isEnabledFlag(env.ACP_OTEL_ENABLED);
  const serviceName = env.ACP_OTEL_SERVICE_NAME?.trim() || "agent-control-plane";
  const rawEndpoint =
    env.ACP_OTEL_EXPORTER_OTLP_ENDPOINT?.trim() ||
    env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim() ||
    "http://127.0.0.1:4318";
  const baseEndpoint = normalizeOtlpBaseEndpoint(rawEndpoint);

  return {
    enabled,
    serviceName,
    endpoint: `${baseEndpoint}/v1/traces`,
    metricsEndpoint: `${baseEndpoint}/v1/metrics`
  };
}
