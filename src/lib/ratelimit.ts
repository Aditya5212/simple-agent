import { createHash } from "node:crypto";
import { ChatbotError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { getRedisConnection, isRedisConfigured } from "@/lib/queues/redis";

const log = createLogger({ component: "ratelimit" });

export type RateLimitScope =
  | "chat"
  | "embeddings"
  | "rag"
  | "upload"
  | "parse";

type ScopeLimitConfig = {
  max: number;
  windowSeconds: number;
};

const INCR_WITH_EXPIRE_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
elseif redis.call("TTL", KEYS[1]) == -1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return { current, redis.call("TTL", KEYS[1]) }
`;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function getScopeLimitConfig(scope: RateLimitScope): ScopeLimitConfig {
  switch (scope) {
    case "embeddings":
      return {
        max: parsePositiveInt(process.env.EMBED_RATE_LIMIT_MAX, 60),
        windowSeconds: parsePositiveInt(
          process.env.EMBED_RATE_LIMIT_WINDOW_SECONDS,
          60
        ),
      };
    case "rag":
      return {
        max: parsePositiveInt(process.env.RAG_RATE_LIMIT_MAX, 60),
        windowSeconds: parsePositiveInt(
          process.env.RAG_RATE_LIMIT_WINDOW_SECONDS,
          60
        ),
      };
    case "upload":
      return {
        max: parsePositiveInt(process.env.UPLOAD_RATE_LIMIT_MAX, 20),
        windowSeconds: parsePositiveInt(
          process.env.UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
          60
        ),
      };
    case "parse":
      return {
        max: parsePositiveInt(process.env.PARSE_RATE_LIMIT_MAX, 15),
        windowSeconds: parsePositiveInt(
          process.env.PARSE_RATE_LIMIT_WINDOW_SECONDS,
          60
        ),
      };
    case "chat":
    default:
      return {
        max: parsePositiveInt(process.env.USER_RATE_LIMIT_MAX, 30),
        windowSeconds: parsePositiveInt(
          process.env.USER_RATE_LIMIT_WINDOW_SECONDS,
          60
        ),
      };
  }
}

function getIpFromRequest(req?: Request | null): string | null {
  if (!req) return null;

  // Standard proxies set x-forwarded-for (may contain a comma list)
  const xff = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip");
  if (xff) return xff.split(",")[0].trim() || null;

  const vercel =
    req.headers.get("x-vercel-forwarded-for") ||
    req.headers.get("x-forwarded-for-ip");
  if (vercel) return vercel.split(",")[0].trim() || null;

  return null;
}

export class RateLimitError extends ChatbotError {
  retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("rate_limit:chat");
    this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
  }

  override toResponse(): Response {
    const response = super.toResponse();
    response.headers.set("Retry-After", String(this.retryAfterSeconds));
    return response;
  }
}

/**
 * Atomically increments a Redis counter and guarantees an expiry TTL is set.
 * Uses a single Lua eval roundtrip to prevent keys from sticking without TTL.
 */
export async function incrWithExpiry(
  key: string,
  windowSeconds: number
): Promise<{ count: number; ttlSeconds: number }> {
  const redis = getRedisConnection();
  const result = (await redis.eval(
    INCR_WITH_EXPIRE_LUA,
    1,
    key,
    String(windowSeconds)
  )) as [number | string, number | string];

  const count = Number(result?.[0] ?? 0);
  const ttlSeconds = Math.max(1, Number(result?.[1] ?? windowSeconds));
  return { count, ttlSeconds };
}

export async function checkIpRateLimit(
  req?: Request | null,
  scope: RateLimitScope = "chat"
): Promise<void> {
  if (!isRedisConfigured()) return;

  const max = parsePositiveInt(process.env.IP_RATE_LIMIT_MAX, 600);
  const windowSec = parsePositiveInt(
    process.env.IP_RATE_LIMIT_WINDOW_SECONDS,
    3600
  );

  try {
    const ip = getIpFromRequest(req);
    // Skip IP limiting when proxy headers are absent (e.g., local dev).
    if (!ip) return;

    const normalized = createHash("sha256")
      .update(ip)
      .digest("hex")
      .slice(0, 16);
    const key = `rl:${scope}:ip:${normalized}`;
    const { count, ttlSeconds } = await incrWithExpiry(key, windowSec);

    if (count > max) {
      throw new RateLimitError(ttlSeconds);
    }
  } catch (err) {
    if (err instanceof ChatbotError) throw err;
    log.warn("redis_ip_check_failed_fail_open", { scope, error: err });
  }
}

export async function checkUserRateLimit(
  userId: string,
  scope: RateLimitScope = "chat"
): Promise<void> {
  if (!userId || !isRedisConfigured()) return;

  const { max, windowSeconds } = getScopeLimitConfig(scope);

  try {
    const key = `rl:${scope}:user:${userId}`;
    const { count, ttlSeconds } = await incrWithExpiry(key, windowSeconds);
    if (count > max) {
      throw new RateLimitError(ttlSeconds);
    }
  } catch (err) {
    if (err instanceof ChatbotError) throw err;
    log.warn("redis_user_check_failed_fail_open", { scope, userId, error: err });
  }
}

/**
 * Convenience wrapper for route handlers: runs IP + user limits in parallel
 * and returns a 429 Response (with Retry-After) when exceeded, or null otherwise.
 */
export async function enforceRateLimit(
  req: Request,
  userId: string,
  scope: RateLimitScope
): Promise<Response | null> {
  try {
    await Promise.all([
      checkIpRateLimit(req, scope),
      checkUserRateLimit(userId, scope),
    ]);
    return null;
  } catch (err) {
    if (err instanceof ChatbotError) {
      return err.toResponse();
    }
    throw err;
  }
}
