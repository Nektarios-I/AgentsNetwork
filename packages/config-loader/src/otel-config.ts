export interface ResolvedOtelConfiguration {
  enabled: boolean;
  serviceName: string;
  endpoint: string;
}

function isEnabledFlag(value: string | undefined): boolean {
  return (value ?? "false").toLowerCase() === "true";
}

export function normalizeOtlpTracesEndpoint(endpoint: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/v1/traces")) {
    return trimmed;
  }

  return `${trimmed}/v1/traces`;
}

export function resolveOtelConfiguration(env: NodeJS.ProcessEnv = process.env): ResolvedOtelConfiguration {
  const enabled = isEnabledFlag(env.ACP_OTEL_ENABLED);
  const serviceName = env.ACP_OTEL_SERVICE_NAME?.trim() || "agent-control-plane";
  const endpoint =
    env.ACP_OTEL_EXPORTER_OTLP_ENDPOINT?.trim() ||
    env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim() ||
    "http://127.0.0.1:4318";

  return {
    enabled,
    serviceName,
    endpoint: normalizeOtlpTracesEndpoint(endpoint)
  };
}
