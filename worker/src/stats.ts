import type { DemoMeta, Env, PublicStatsSnapshot } from "./types";

const SYSTEM_STATS_KEY = "system/stats.json";
const STATS_CACHE_URL = "https://stats-cache.internal/edgedrop/public-stats";
export const R2_FREE_QUOTA_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB R2 free tier
export const CLEANUP_SCHEDULE_LABEL = "0 3 * * * UTC";

interface StoredStats {
  totalPublishes: number;
  updatedAt: string;
}

async function readStoredStats(env: Env): Promise<StoredStats> {
  try {
    const obj = await env.DEMOS.get(SYSTEM_STATS_KEY);
    if (!obj) {
      return { totalPublishes: 0, updatedAt: new Date().toISOString() };
    }
    const parsed = (await obj.json()) as Partial<StoredStats>;
    const totalPublishes =
      typeof parsed.totalPublishes === "number" &&
      Number.isFinite(parsed.totalPublishes) &&
      parsed.totalPublishes >= 0
        ? Math.floor(parsed.totalPublishes)
        : 0;
    return {
      totalPublishes,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return { totalPublishes: 0, updatedAt: new Date().toISOString() };
  }
}

export async function incrementPublishCounter(env: Env, nowIso = new Date().toISOString()): Promise<void> {
  try {
    const current = await readStoredStats(env);
    const next: StoredStats = {
      totalPublishes: current.totalPublishes + 1,
      updatedAt: nowIso,
    };
    await env.DEMOS.put(SYSTEM_STATS_KEY, JSON.stringify(next), {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
    });
  } catch {
    // Non-fatal: never block publishing due to counter write failure
  }
}

export async function purgePublicStatsCache(): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    await caches.default.delete(new Request(STATS_CACHE_URL, { method: "GET" }));
  } catch {
    // Ignore cache delete errors
  }
}

async function listMetaKeys(bucket: R2Bucket): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix: "demos/", cursor });
    for (const obj of listed.objects) {
      if (obj.key.endsWith("/_meta.json")) {
        keys.push(obj.key);
      }
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return keys;
}

export async function getPublicStatsSnapshot(
  env: Env,
  ctx?: ExecutionContext,
): Promise<PublicStatsSnapshot> {
  const cache = typeof caches !== "undefined" ? caches.default : undefined;
  const cacheKey = new Request(STATS_CACHE_URL, { method: "GET" });

  if (cache) {
    try {
      const cachedRes = await cache.match(cacheKey);
      if (cachedRes) {
        const cachedData = (await cachedRes.json()) as Omit<PublicStatsSnapshot, "cached">;
        return { ...cachedData, cached: true };
      }
    } catch {
      // Fall through to fresh scan
    }
  }

  const [metaKeys, stored] = await Promise.all([listMetaKeys(env.DEMOS), readStoredStats(env)]);
  const nowMs = Date.now();
  let activeDemos = 0;
  let totalFiles = 0;
  let totalBytes = 0;

  for (let i = 0; i < metaKeys.length; i += 10) {
    const batch = metaKeys.slice(i, i + 10);
    await Promise.all(
      batch.map(async (key) => {
        const obj = await env.DEMOS.get(key);
        if (!obj) return;
        try {
          const meta = (await obj.json()) as DemoMeta;
          if (meta.expiresAt) {
            const expMs = Date.parse(meta.expiresAt);
            if (Number.isFinite(expMs) && nowMs > expMs) {
              return;
            }
          }
          activeDemos += 1;
          if (Array.isArray(meta.files)) {
            totalFiles += meta.files.length;
            for (const f of meta.files) {
              if (typeof f.bytes === "number" && Number.isFinite(f.bytes) && f.bytes > 0) {
                totalBytes += f.bytes;
              }
            }
          }
        } catch {
          // Ignore corrupted meta
        }
      }),
    );
  }

  const baseSnapshot: Omit<PublicStatsSnapshot, "cached"> = {
    totalPublishes: Math.max(stored.totalPublishes, activeDemos),
    activeDemos,
    totalFiles,
    totalBytes,
    storageQuotaBytes: R2_FREE_QUOTA_BYTES,
    updatedAt: new Date(nowMs).toISOString(),
  };

  if (cache) {
    const cacheRes = new Response(JSON.stringify(baseSnapshot), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=60",
      },
    });
    const putPromise = cache.put(cacheKey, cacheRes).catch(() => {
      // Ignore transient cache write failures
    });
    if (ctx) {
      ctx.waitUntil(putPromise);
    } else {
      await putPromise;
    }
  }

  return { ...baseSnapshot, cached: false };
}

export function extractRequestColo(request: Request): string {
  const cf = (request as Request & { cf?: { colo?: unknown } }).cf;
  if (cf && typeof cf.colo === "string" && cf.colo.trim()) {
    return cf.colo.trim().toUpperCase();
  }
  return "EDGE";
}
