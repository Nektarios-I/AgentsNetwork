import { createConsoleLogger } from "./logger";
import { createInMemoryMetricRegistry } from "./metrics";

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
