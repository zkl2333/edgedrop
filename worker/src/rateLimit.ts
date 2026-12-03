import { sha256Hex } from "./crypto";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  count: number;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Lightweight per-POP edge rate limiter backed by Cloudflare `caches.default`
 * (zero extra KV / Durable Object billing). Only applied to non-admin anonymous
 * publish / update requests.
 */
export async function consumeAnonRateLimit(
  request: Request,
  limitPerHour: number,
  nowMs = Date.now(),
): Promise<RateLimitResult> {
  if (!Number.isFinite(limitPerHour) || limitPerHour <= 0) {
    return {
      allowed: true,
      limit: 0,
      count: 0,
      remaining: 0,
      retryAfterSeconds: 0,
    };
  }

  const cache = typeof caches !== "undefined" ? caches.default : undefined;
  if (!cache) {
    return {
      allowed: true,
      limit: limitPerHour,
      count: 0,
      remaining: limitPerHour,
      retryAfterSeconds: 0,
    };
  }

  const clientIp = request.headers.get("CF-Connecting-IP")?.trim() || "unknown";
  const nowSec = Math.floor(nowMs / 1000);
  const hourBucket = Math.floor(nowSec / 3600);
  const retryAfterSeconds = Math.max(1, (hourBucket + 1) * 3600 - nowSec);

  const ipHash = (await sha256Hex(`demo-share-anon-rl:v1:${clientIp}`)).slice(0, 32);
  const cacheKey = new Request(`https://rate-limit.internal/anon/${ipHash}/${hourBucket}`, {
    method: "GET",
  });

  let count = 0;
  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const parsed = Number.parseInt((await cached.text()).trim(), 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        count = parsed;
      }
    }
  } catch {
    // Ignore transient cache read errors and allow request
    return {
      allowed: true,
      limit: limitPerHour,
      count: 0,
      remaining: limitPerHour,
      retryAfterSeconds,
    };
  }

  if (count >= limitPerHour) {
    return {
      allowed: false,
      limit: limitPerHour,
      count,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  const nextCount = count + 1;
  try {
    await cache.put(
      cacheKey,
      new Response(String(nextCount), {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": `public, max-age=${retryAfterSeconds}`,
        },
      }),
    );
  } catch {
    // Ignore transient cache write errors
  }

  return {
    allowed: true,
    limit: limitPerHour,
    count: nextCount,
    remaining: Math.max(0, limitPerHour - nextCount),
    retryAfterSeconds,
  };
}
