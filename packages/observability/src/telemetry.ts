import { createConsoleLogger } from "./logger.ts";
import { createInMemoryMetricRegistry } from "./metrics.ts";

export interface TelemetryBundle {
  logger: ReturnType<typeof createConsoleLogger>;
  metrics: ReturnType<typeof createInMemoryMetricRegistry>;
}

export function createTelemetryBundle(): TelemetryBundle {
  return {
    logger: createConsoleLogger(),
    metrics: createInMemoryMetricRegistry()
  };
}
