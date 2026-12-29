import { createApp } from "./app.ts";
import { advance_queue } from "./lib/task-queue.ts";
import { createDependencyContainer } from "./server/dependency-container.ts";
import { startHttpServer } from "./server/http-server.ts";
import { resolveOtelConfiguration, resolveStartupConfiguration, type ResolvedRuntimeEnvironment } from "@acp/config-loader";
import { createConsoleLogger, initializeOpenTelemetry, shutdownOpenTelemetry } from "@acp/observability";
import { Redis } from "ioredis";

const QUEUE_INTERVAL_MS = 5_000;

const startupLogger = createConsoleLogger({ service: "control-plane", component: "startup" });

function formatStartupError(error: unknown, runtime: ResolvedRuntimeEnvironment): string {
  const message = error instanceof Error ? error.message : String(error);

  if (error instanceof Error && error.message.includes("Cannot find module")) {
    return [
      `failed to start because a runtime dependency could not be resolved: ${message}`,
      `check the workspace install, then rerun node scripts/bootstrap.mjs before starting the app.`,
      `resolved runtime: redisUrl=${runtime.redisUrl}, httpHost=${runtime.httpHost}, httpPort=${runtime.httpPort}`
    ].join("\n");
  }

  return [
    `failed to start: ${message}`,
    `resolved runtime: redisUrl=${runtime.redisUrl}, httpHost=${runtime.httpHost}, httpPort=${runtime.httpPort}`
  ].join("\n");
}

async function createConnectedRedis(redisUrl: string): Promise<Redis> {
  const redis = new Redis(redisUrl, {
    connectTimeout: 3000,
    maxRetriesPerRequest: 1
  });

  await redis.ping();
  return redis;
}

async function start(): Promise<void> {
  const startup = resolveStartupConfiguration();
  const runtime = startup.runtime;
  const otel = resolveOtelConfiguration();

  try {
    initializeOpenTelemetry(otel);
    if (otel.enabled) {
      startupLogger.info("OpenTelemetry tracing enabled", {
        serviceName: otel.serviceName,
        endpoint: otel.endpoint,
        metricsEndpoint: otel.metricsEndpoint
      });
    }

    startupLogger.info("startup configuration resolved", {
      appConfigPath: startup.appConfigPath,
      appConfigPresent: startup.appConfigPresent,
      redisUrl: runtime.redisUrl,
      httpHost: runtime.httpHost,
      httpPort: runtime.httpPort
    });

    if (!startup.appConfigPresent) {
      startupLogger.warn("app config file not found; using environment defaults only", {
        appConfigPath: startup.appConfigPath
      });
    }

    startupLogger.info("verifying Redis connection", { redisUrl: runtime.redisUrl });
    const redis = await createConnectedRedis(runtime.redisUrl);
    startupLogger.info("Redis connection OK", { redisUrl: runtime.redisUrl });

    const dependencies = createDependencyContainer(redis);
    dependencies.logger.info("initializing HTTP application");

    const app = createApp(dependencies);
    await startHttpServer(app, {
      host: runtime.httpHost,
      port: runtime.httpPort,
      logger: dependencies.logger.child({ component: "http-server" })
    });

    const advance = (): void => {
      advance_queue(dependencies).catch((error: unknown) => {
        dependencies.logger.warn("queue could not be advanced; trying again", {
          error: error instanceof Error ? error.message : String(error)
        });
      });
    };
    advance();
    setInterval(advance, QUEUE_INTERVAL_MS);

    const shutdown = async (signal: string) => {
      startupLogger.info("shutting down", { signal });
      await shutdownOpenTelemetry();
      process.exit(0);
    };

    process.on("SIGTERM", () => void shutdown("SIGTERM"));
    process.on("SIGINT", () => void shutdown("SIGINT"));
  } catch (error) {
    startupLogger.error(formatStartupError(error, runtime));
    process.exit(1);
  }
}

void start();
