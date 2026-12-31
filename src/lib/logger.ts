import { type LogLevel, PinoLogger } from "@mastra/loggers";

const VALID_LOG_LEVELS = new Set<LogLevel>(["debug", "info", "warn", "error"]);

function resolveLogLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL?.trim().toLowerCase() as
    | LogLevel
    | undefined;
  if (raw && VALID_LOG_LEVELS.has(raw)) {
    return raw;
  }
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

export type LogContext = {
  component?: string;
  requestId?: string;
  sessionId?: string;
  userId?: string;
  [key: string]: unknown;
};

let _rootLogger: PinoLogger | null = null;

export function getAppLogger(): PinoLogger {
  if (_rootLogger) {
    return _rootLogger;
  }

  _rootLogger = new PinoLogger({
    name: "simple-agent",
    level: resolveLogLevel(),
    prettyPrint: process.env.NODE_ENV !== "production",
    redact: [
      "password",
      "token",
      "apiKey",
      "secret",
      "authorization",
      "cookie",
      "*.password",
      "*.token",
      "*.apiKey",
      "*.secret",
      "*.authorization",
      "*.cookie",
    ],
  });

  return _rootLogger;
}

export function createLogger(context: LogContext): PinoLogger {
  return getAppLogger().child(context);
}

/**
 * Convenience helper for structured logging across API routes and services.
 * Always keep correlation fields (`requestId`, `sessionId`, `userId`) attached.
 */
export const logger = {
  debug: (message: string, meta?: LogContext) =>
    getAppLogger().debug(message, meta),
  info: (message: string, meta?: LogContext) =>
    getAppLogger().info(message, meta),
  warn: (message: string, meta?: LogContext) =>
    getAppLogger().warn(message, meta),
  error: (message: string, meta?: LogContext) =>
    getAppLogger().error(message, meta),
};
