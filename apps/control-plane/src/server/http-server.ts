import type { FastifyInstance } from "fastify";
import type { StructuredLogger } from "@acp/observability";

export interface HttpServerOptions {
  host: string;
  port: number;
  logger: StructuredLogger;
}

function formatListenError(error: unknown, options: HttpServerOptions): string {
  if (error instanceof Error && "code" in error) {
    const code = String((error as NodeJS.ErrnoException).code ?? "");

    if (code === "EADDRINUSE") {
      return `port ${options.port} is already in use on ${options.host}. Stop the existing process or set ACP_HTTP_PORT/PORT to a free port.`;
    }

    if (code === "EACCES") {
      return `permission denied while binding ${options.host}:${options.port}. Use a non-privileged port or run from an account that can bind the port.`;
    }
  }

  return `failed to bind ${options.host}:${options.port}: ${error instanceof Error ? error.message : String(error)}`;
}

export async function startHttpServer(app: FastifyInstance, options: HttpServerOptions): Promise<void> {
  try {
    await app.listen({ host: options.host, port: options.port });
    options.logger.info("control-plane listening", {
      url: `http://${options.host}:${options.port}`
    });
  } catch (error) {
    options.logger.error(formatListenError(error, options));
    process.exit(1);
  }
}
