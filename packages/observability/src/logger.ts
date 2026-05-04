export interface LogEntry {
  level: "debug" | "info" | "warn" | "error";
  message: string;
  context?: Record<string, unknown>;
}

export interface StructuredLogger {
  child(context: Record<string, unknown>): StructuredLogger;
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export function createConsoleLogger(baseContext: Record<string, unknown> = {}): StructuredLogger {
  return {
    child(context: Record<string, unknown>) {
      return createConsoleLogger({ ...baseContext, ...context });
    },
    debug(message: string, context?: Record<string, unknown>) {
      console.debug(JSON.stringify({ level: "debug", message, ...baseContext, ...context }));
    },
    info(message: string, context?: Record<string, unknown>) {
      console.info(JSON.stringify({ level: "info", message, ...baseContext, ...context }));
    },
    warn(message: string, context?: Record<string, unknown>) {
      console.warn(JSON.stringify({ level: "warn", message, ...baseContext, ...context }));
    },
    error(message: string, context?: Record<string, unknown>) {
      console.error(JSON.stringify({ level: "error", message, ...baseContext, ...context }));
    }
  };
}
