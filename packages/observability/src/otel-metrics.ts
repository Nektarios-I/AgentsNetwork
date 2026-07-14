import { metrics, type Counter } from "@opentelemetry/api";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { Resource } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import type { MetricRegistry } from "./metrics.ts";

let meterProvider: MeterProvider | null = null;
const bridgedCounters = new Map<string, Counter>();

export interface OtelMetricsOptions {
  enabled: boolean;
  serviceName: string;
  metricsEndpoint: string;
  exportIntervalMs?: number;
}

export function initializeOtelMetrics(options: OtelMetricsOptions): void {
  if (!options.enabled || meterProvider) {
    return;
  }

  const exporter = new OTLPMetricExporter({ url: options.metricsEndpoint });
  meterProvider = new MeterProvider({
    resource: new Resource({
      [ATTR_SERVICE_NAME]: options.serviceName
    }),
    readers: [
      new PeriodicExportingMetricReader({
        exporter,
        exportIntervalMillis: options.exportIntervalMs ?? 15_000
      })
    ]
  });

  metrics.setGlobalMeterProvider(meterProvider);
}

export function installOtelMetricsBridge(registry: MetricRegistry): void {
  if (!meterProvider) {
    return;
  }

  const meter = metrics.getMeter("acp");
  const originalIncrement = registry.incrementCounter.bind(registry);

  registry.incrementCounter = (name: string, value = 1) => {
    originalIncrement(name, value);

    let counter = bridgedCounters.get(name);
    if (!counter) {
      counter = meter.createCounter(name, {
        description: `ACP counter ${name}`
      });
      bridgedCounters.set(name, counter);
    }

    counter.add(value);
  };
}

export async function shutdownOtelMetrics(): Promise<void> {
  if (!meterProvider) {
    return;
  }

  await meterProvider.shutdown();
  meterProvider = null;
  bridgedCounters.clear();
}

export function isOtelMetricsEnabled(): boolean {
  return meterProvider !== null;
}
