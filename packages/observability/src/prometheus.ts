import type { MetricRegistry } from "./metrics.ts";

export function renderPrometheusMetrics(registry: MetricRegistry, service: string): string {
  const lines = [
    "# HELP acp_info Agent Control Plane process info",
    "# TYPE acp_info gauge",
    `acp_info{service="${escapeLabelValue(service)}"} 1`
  ];

  for (const counter of registry.listCounters()) {
    lines.push(`# TYPE ${counter.name} counter`, `${counter.name} ${counter.value}`);
  }

  return `${lines.join("\n")}\n`;
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
