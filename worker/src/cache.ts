function encodeRelativePath(relPath: string): string {
  return relPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function buildCanonicalCacheKey(requestUrl: string): Request {
  const parsed = new URL(requestUrl);
  const rawSuffix = parsed.searchParams.get("raw") === "1" ? "?raw=1" : "";
  const canonicalUrl = `${parsed.origin}${parsed.pathname}${rawSuffix}`;
  return new Request(canonicalUrl, { method: "GET" });
}

export function buildDemoCacheUrls(origin: string, slug: string, filePaths: Iterable<string>): string[] {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const urls = new Set<string>();
  urls.add(`${cleanOrigin}/${slug}/`);
  urls.add(`${cleanOrigin}/${slug}/?raw=1`);

  for (const rawPath of filePaths) {
    if (!rawPath) continue;
    const normalized = rawPath.replace(/^\/+/, "");
    if (!normalized) continue;
    urls.add(`${cleanOrigin}/${slug}/${encodeRelativePath(normalized)}`);
    if (normalized.endsWith("/index.html")) {
      const dirPath = normalized.slice(0, -"index.html".length);
      urls.add(`${cleanOrigin}/${slug}/${encodeRelativePath(dirPath)}`);
    }
  }

  return Array.from(urls);
}

export async function purgeDemoCache(
  origin: string | undefined,
  slug: string,
  filePaths: Iterable<string> = [],
): Promise<void> {
  if (!origin || typeof caches === "undefined" || !caches.default) {
    return;
  }
  const cache = caches.default;
  const urls = buildDemoCacheUrls(origin, slug, filePaths);
  const batchSize = 20;
  for (let i = 0; i < urls.length; i += batchSize) {
    const batch = urls.slice(i, i + batchSize);
    await Promise.allSettled(
      batch.map((targetUrl) => cache.delete(new Request(targetUrl, { method: "GET" }))),
    );
  }
}
