import type { FastifyInstance } from "fastify";

export interface HttpServerOptions {
  host: string;
  port: number;
}

export async function startHttpServer(app: FastifyInstance, options: HttpServerOptions): Promise<void> {
  try {
    await app.listen({ host: options.host, port: options.port });
    app.log.info(`control-plane listening on http://${options.host}:${options.port}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}
