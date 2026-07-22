export function normalizeOtlpMetricsEndpoint(endpoint: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, "");

  if (trimmed.endsWith("/v1/metrics")) {
    return trimmed;
  }

  if (trimmed.endsWith("/v1/traces")) {
    return trimmed.replace(/\/v1\/traces$/, "/v1/metrics");
  }

  return `${trimmed}/v1/metrics`;
}

export function normalizeOtlpBaseEndpoint(endpoint: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, "");

  if (trimmed.endsWith("/v1/traces")) {
    return trimmed.replace(/\/v1\/traces$/, "");
  }

  if (trimmed.endsWith("/v1/metrics")) {
    return trimmed.replace(/\/v1\/metrics$/, "");
  }

  return trimmed;
}
