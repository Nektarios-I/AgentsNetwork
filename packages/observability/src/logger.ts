export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFormat = "json" | "pretty";

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  service?: string;
  trace_id?: string;
  span_id?: string;
  context?: Record<string, unknown>;
}

export interface StructuredLogger {
  child(context: Record<string, unknown>): StructuredLogger;
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export interface LoggerOptions {
  service: string;
  format?: LogFormat;
  baseContext?: Record<string, unknown>;
}

import { getTraceCorrelationFields } from "./trace-correlation.ts";

function resolveLogFormat(explicit?: LogFormat): LogFormat {
  if (explicit) {
    return explicit;
  }

  const envFormat = process.env.ACP_LOG_FORMAT;
  if (envFormat === "pretty" || envFormat === "json") {
    return envFormat;
  }

  return process.env.NODE_ENV === "development" ? "pretty" : "json";
}

function writeLog(
  level: LogLevel,
  message: string,
  service: string,
  baseContext: Record<string, unknown>,
  context: Record<string, unknown> | undefined,
  format: LogFormat
): void {
  const mergedContext = { ...baseContext, ...context };
  const correlation = getTraceCorrelationFields();
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    service,
    ...(correlation.trace_id ? correlation : {}),
    ...(Object.keys(mergedContext).length > 0 ? { context: mergedContext } : {})
  };

  const writer =
    level === "debug"
      ? console.debug
      : level === "info"
        ? console.info
        : level === "warn"
          ? console.warn
          : console.error;

  if (format === "pretty") {
    const correlationSuffix = correlation.trace_id ? ` trace_id=${correlation.trace_id}` : "";
    const contextSuffix =
      entry.context && Object.keys(entry.context).length > 0
        ? ` ${JSON.stringify(entry.context)}`
        : "";
    writer(`${entry.timestamp} [${entry.service}] ${level.toUpperCase()} ${message}${correlationSuffix}${contextSuffix}`);
    return;
  }

  writer(JSON.stringify(entry));
}

export function createConsoleLogger(options: LoggerOptions | Record<string, unknown> = {}): StructuredLogger {
  const normalized: LoggerOptions =
    "service" in options && typeof options.service === "string"
      ? (options as LoggerOptions)
      : {
          service: "app",
          baseContext: options as Record<string, unknown>
        };

  const service = normalized.service;
  const format = resolveLogFormat(normalized.format);
  const baseContext = normalized.baseContext ?? {};

  return {
    child(context: Record<string, unknown>) {
      return createConsoleLogger({
        service,
        format,
        baseContext: { ...baseContext, ...context }
      });
    },
    debug(message: string, context?: Record<string, unknown>) {
      writeLog("debug", message, service, baseContext, context, format);
    },
    info(message: string, context?: Record<string, unknown>) {
      writeLog("info", message, service, baseContext, context, format);
    },
    warn(message: string, context?: Record<string, unknown>) {
      writeLog("warn", message, service, baseContext, context, format);
    },
    error(message: string, context?: Record<string, unknown>) {
      writeLog("error", message, service, baseContext, context, format);
    }
  };
}
