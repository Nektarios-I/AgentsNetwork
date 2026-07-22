import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { SpanStatusCode } from "@opentelemetry/api";
import { getActiveTracer } from "@acp/observability";

const spanKey = Symbol("acpOtelSpan");

type RequestWithSpan = FastifyRequest & {
  [spanKey]?: ReturnType<NonNullable<ReturnType<typeof getActiveTracer>>["startSpan"]>;
};

export function registerFastifyOtelTracing(app: FastifyInstance): void {
  const tracer = getActiveTracer();
  if (!tracer) {
    return;
  }

  app.addHook("onRequest", async (request: RequestWithSpan) => {
    const route = request.routeOptions?.url ?? request.url;
    const span = tracer.startSpan(`HTTP ${request.method} ${route}`, {
      attributes: {
        "http.method": request.method,
        "http.route": route,
        "http.target": request.url
      }
    });

    request[spanKey] = span;
  });

  app.addHook("onResponse", async (request: RequestWithSpan, reply: FastifyReply) => {
    const span = request[spanKey];
    if (!span) {
      return;
    }

    span.setAttribute("http.status_code", reply.statusCode);
    if (reply.statusCode >= 500) {
      span.setStatus({ code: SpanStatusCode.ERROR });
    }

    span.end();
  });
}
