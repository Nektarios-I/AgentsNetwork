import { startWorker } from "./worker.ts";
import { resolveIntegrationConfiguration, resolveStartupConfiguration, type ResolvedRuntimeEnvironment } from "@acp/config-loader";
import { createConsoleLogger } from "@acp/observability";

const startupLogger = createConsoleLogger({ service: "worker", component: "startup" });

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

async function main(): Promise<void> {
  const startup = resolveStartupConfiguration();
  const runtime = startup.runtime;
  const integration = resolveIntegrationConfiguration();

  try {
    startupLogger.info("startup configuration resolved", {
      appConfigPath: startup.appConfigPath,
      appConfigPresent: startup.appConfigPresent,
      redisUrl: runtime.redisUrl,
      githubMode: integration.github.mode,
      perplexityMode: integration.perplexity.mode,
      cursorMode: integration.cursor.mode
    });

    if (!startup.appConfigPresent) {
      startupLogger.warn("app config file not found; using environment defaults only", {
        appConfigPath: startup.appConfigPath
      });
    }

    await startWorker(runtime.redisUrl);
  } catch (error) {
    startupLogger.error(formatStartupError(error, runtime));
    process.exit(1);
  }
}

void main();
