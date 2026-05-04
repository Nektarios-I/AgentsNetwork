export interface SpanContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
}

export function createSpanContext(traceId: string, spanId: string, parentSpanId?: string): SpanContext {
  return { traceId, spanId, parentSpanId };
}
