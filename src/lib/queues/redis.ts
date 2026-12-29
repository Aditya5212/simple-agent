import IORedis from "ioredis";

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error("REDIS_URL is required for BullMQ ingestion queue");
}

export const redisConnection = new IORedis(redisUrl, {
  // BullMQ requires this for blocking commands.
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

// Prevent unhandled 'error' events from crashing the process and provide
// a clear, consistent log message for Redis connection issues.
redisConnection.on("error", (err) => {
  // eslint-disable-next-line no-console
  console.warn("[redis] connection error", err && (err instanceof Error ? err.message : String(err)));
});
