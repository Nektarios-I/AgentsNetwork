import { trace, SpanStatusCode, type Span, type Tracer } from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { Resource } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { BatchSpanProcessor, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { getProcessMetrics } from "./process-metrics.ts";
import {
  initializeOtelMetrics,
  installOtelMetricsBridge,
  shutdownOtelMetrics
} from "./otel-metrics.ts";

export interface OpenTelemetryOptions {
  enabled: boolean;
  serviceName: string;
  endpoint: string;
  metricsEndpoint: string;
}

let tracerProvider: NodeTracerProvider | null = null;
let activeTracer: Tracer | null = null;

export function isOtelEnabled(): boolean {
  return activeTracer !== null;
}

export function initializeOpenTelemetry(config: OpenTelemetryOptions): void {
  if (!config.enabled || activeTracer) {
    return;
  }

  const exporter = new OTLPTraceExporter({ url: config.endpoint });
  tracerProvider = new NodeTracerProvider({
    resource: new Resource({
      [ATTR_SERVICE_NAME]: config.serviceName
    })
  });

  tracerProvider.addSpanProcessor(new BatchSpanProcessor(exporter));
  tracerProvider.register();
  activeTracer = trace.getTracer("acp");

  initializeOtelMetrics({
    enabled: true,
    serviceName: config.serviceName,
    metricsEndpoint: config.metricsEndpoint
  });
  installOtelMetricsBridge(getProcessMetrics());
}

export function initializeInMemoryOpenTelemetry(config: { serviceName: string }): void {
  if (activeTracer) {
    return;
  }

  const exporter = new InMemorySpanExporter();
  tracerProvider = new NodeTracerProvider({
    resource: new Resource({
      [ATTR_SERVICE_NAME]: config.serviceName
    })
  });

  tracerProvider.addSpanProcessor(new SimpleSpanProcessor(exporter));
  tracerProvider.register();
  activeTracer = trace.getTracer("acp");
}

export async function shutdownOpenTelemetry(): Promise<void> {
  await shutdownOtelMetrics();

  if (!tracerProvider) {
    return;
  }

  await tracerProvider.shutdown();
  tracerProvider = null;
  activeTracer = null;
}

export async function withSpan<T>(
  name: string,
  attributes: Record<string, string | number | boolean>,
  fn: (span: Span) => Promise<T> | T
): Promise<T> {
  const tracer = activeTracer;
  if (!tracer) {
    return fn({} as Span);
  }

  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await fn(span);
    } catch (error) {
      if (error instanceof Error) {
        span.recordException(error);
      }

      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

export function getActiveTracer(): Tracer | null {
  return activeTracer;
}
