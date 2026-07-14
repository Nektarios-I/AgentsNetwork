import http from "node:http";
import type { MetricRegistry } from "./metrics.ts";
import { renderPrometheusMetrics } from "./prometheus.ts";

export interface MetricsServerOptions {
  host?: string;
  port: number;
  service: string;
  registry: MetricRegistry;
}

export function startMetricsServer(options: MetricsServerOptions): http.Server {
  const host = options.host ?? "127.0.0.1";
  const server = http.createServer((request, response) => {
    if (request.url !== "/metrics") {
      response.statusCode = 404;
      response.end("not found");
      return;
    }

    response.statusCode = 200;
    response.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    response.end(renderPrometheusMetrics(options.registry, options.service));
  });

  server.listen(options.port, host);
  return server;
}
