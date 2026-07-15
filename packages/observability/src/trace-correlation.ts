import { trace } from "@opentelemetry/api";

const invalidTraceId = "00000000000000000000000000000000";
const invalidSpanId = "0000000000000000";

export interface TraceCorrelationFields {
  trace_id?: string;
  span_id?: string;
}

export function getTraceCorrelationFields(): TraceCorrelationFields {
  const span = trace.getActiveSpan();
  if (!span) {
    return {};
  }

  const spanContext = span.spanContext();
  if (!spanContext.traceId || spanContext.traceId === invalidTraceId) {
    return {};
  }

  const fields: TraceCorrelationFields = {
    trace_id: spanContext.traceId
  };

  if (spanContext.spanId && spanContext.spanId !== invalidSpanId) {
    fields.span_id = spanContext.spanId;
  }

  return fields;
}
