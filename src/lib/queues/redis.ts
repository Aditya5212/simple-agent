import IORedis from "ioredis";
import { createLogger } from "@/lib/logger";

const log = createLogger({ component: "redis" });

const isBuildPhase =
  typeof process.env.NEXT_PHASE === "string" &&
  process.env.NEXT_PHASE.includes("build");

let _redis: IORedis | null = null;
let _lastErrorLogAt = 0;

export function getRedisConnection(): IORedis {
  if (_redis) {
    return _redis;
  }

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    throw new Error("REDIS_URL is required for BullMQ ingestion queue");
  }

  const client = new IORedis(redisUrl, {
    // BullMQ requires this for blocking commands.
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    // Do not open sockets eagerly at module import time (prevents build-time noise/hangs).
    lazyConnect: true,
    retryStrategy: (times) => {
      if (isBuildPhase || times > 5) {
        return null;
      }
      return Math.min(times * 500, 3000);
    },
  });

  client.on("error", (err) => {
    const now = Date.now();
    if (now - _lastErrorLogAt < 10000) {
      return;
    }
    _lastErrorLogAt = now;
    log.warn("connection_error", {
      error: err instanceof Error ? err.message : String(err),
    });
  });

  _redis = client;
  return client;
}

export function isRedisConfigured(): boolean {
  return Boolean(process.env.REDIS_URL) && !isBuildPhase;
}
