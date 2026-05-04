import { createApp } from "./app";
import { createDependencyContainer } from "./server/dependency-container";
import { startHttpServer } from "./server/http-server";

const PORT = Number.parseInt(process.env.ACP_HTTP_PORT ?? "43120", 10);
const HOST = process.env.ACP_HTTP_HOST ?? "127.0.0.1";

async function start(): Promise<void> {
  const dependencies = createDependencyContainer();

  // Verify Redis connectivity before starting HTTP server
  try {
    console.log("[control-plane] verifying Redis connection...");
    await dependencies.redis.ping();
    console.log("[control-plane] Redis connection OK");
  } catch (err) {
    console.error("[control-plane] failed to connect to Redis:", err);
    process.exit(1);
  }

  const app = createApp(dependencies);
  await startHttpServer(app, { host: HOST, port: PORT });
}

void start();
