import { consumeRateLimit } from "./rateLimit";
import type { Env, TtlPolicy, TtlPolicySummary, UploadLimits } from "./types";

export const SERVICE_NAME = "edgedrop";
export const SERVICE_VERSION = "1.0.0";

export class ValidationError extends Error {
  readonly status: number;
  readonly headers?: Record<string, string>;
  constructor(message: string, status = 400, headers?: Record<string, string>) {
    super(message);
    this.name = "ValidationError";
    this.status = status;
    this.headers = headers;
  }
}

export const DEFAULT_MAX_DEMO_BYTES = 5 * 1024 * 1024; // 5 MiB
export const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MiB
export const DEFAULT_MAX_FILES = 50;
export const DEFAULT_MAX_REQUEST_BYTES = 6 * 1024 * 1024; // 6 MiB
export const DEFAULT_RATE_LIMIT_PER_HOUR = 30;

export const DEFAULT_TTL_VALUE = "24h";
export const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_MAX_TTL_VALUE = "7d";
export const DEFAULT_MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const HARD_MAX_TTL_MS = 365 * 24 * 60 * 60 * 1000;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === null) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === null) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function getUploadLimits(env: Env): UploadLimits {
  return {
    maxDemoBytes: parsePositiveInt(env.MAX_DEMO_BYTES, DEFAULT_MAX_DEMO_BYTES),
    maxFileBytes: parsePositiveInt(env.MAX_FILE_BYTES, DEFAULT_MAX_FILE_BYTES),
    maxFiles: parsePositiveInt(env.MAX_FILES, DEFAULT_MAX_FILES),
    maxRequestBytes: parsePositiveInt(env.MAX_REQUEST_BYTES, DEFAULT_MAX_REQUEST_BYTES),
  };
}

export function getRateLimitPerHour(env: Env): number {
  return parseNonNegativeInt(env.RATE_LIMIT_PER_HOUR, DEFAULT_RATE_LIMIT_PER_HOUR);
}

const RESERVED_SLUGS = new Set([
  "api",
  "mcp",
  "health",
  "llm.txt",
  "llms.txt",
  "robots.txt",
  "favicon.ico",
]);
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,62}$/;
const SLUG_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export const SLOW_CDN_DOMAINS = [
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "unpkg.com",
  "cdn.tailwindcss.com",
  "ajax.googleapis.com",
] as const;

export function validateSlug(slug: string): string | null {
  if (!SLUG_REGEX.test(slug)) {
    return "Invalid slug: must match ^[a-z0-9][a-z0-9-]{1,62}$";
  }
  if (RESERVED_SLUGS.has(slug)) {
    return `Reserved slug is not allowed: ${slug}`;
  }
  return null;
}

export function generateSlug(length = 8): string {
  for (let attempt = 0; attempt < 16; attempt++) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    let slug = "";
    for (let i = 0; i < length; i++) {
      slug += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
    }
    if (!RESERVED_SLUGS.has(slug)) {
      return slug;
    }
  }
  return `drop${Date.now().toString(36)}`;
}

export type ParsedTtlValue =
  | { ok: true; permanent: true; durationMs: null }
  | { ok: true; permanent: false; durationMs: number; canonical: string }
  | { ok: false; error: string };

export function parseTtlValue(ttl: string | null | undefined): ParsedTtlValue {
  if (ttl === undefined || ttl === null) {
    return { ok: true, permanent: true, durationMs: null };
  }
  const trimmed = String(ttl).trim().toLowerCase();
  if (trimmed === "" || trimmed === "never" || trimmed === "none") {
    return { ok: true, permanent: true, durationMs: null };
  }
  const match = /^(\d+)\s*(s|m|h|d)$/.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error: `Invalid ttl "${ttl}": expected formats like 30m, 24h, or 7d`,
    };
  }
  const amount = Number.parseInt(match[1], 10);
  const unit = match[2];
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: `Invalid ttl "${ttl}": duration must be positive` };
  }
  const unitMs: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  const durationMs = amount * unitMs[unit];
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return { ok: false, error: `Invalid ttl "${ttl}": exceeds maximum allowed duration` };
  }
  return { ok: true, permanent: false, durationMs, canonical: `${amount}${unit}` };
}

export function getTtlPolicy(env: Env): TtlPolicy {
  let maxTtl = DEFAULT_MAX_TTL_VALUE;
  let maxTtlMs = DEFAULT_MAX_TTL_MS;
  if (typeof env.MAX_TTL === "string" && env.MAX_TTL.trim() !== "") {
    const parsedMax = parseTtlValue(env.MAX_TTL);
    if (parsedMax.ok && !parsedMax.permanent && parsedMax.durationMs <= HARD_MAX_TTL_MS) {
      maxTtl = parsedMax.canonical;
      maxTtlMs = parsedMax.durationMs;
    }
  }

  let defaultTtl = DEFAULT_TTL_VALUE;
  let defaultTtlMs = DEFAULT_TTL_MS;
  if (typeof env.DEFAULT_TTL === "string" && env.DEFAULT_TTL.trim() !== "") {
    const parsedDefault = parseTtlValue(env.DEFAULT_TTL);
    if (parsedDefault.ok && !parsedDefault.permanent && parsedDefault.durationMs <= HARD_MAX_TTL_MS) {
      defaultTtl = parsedDefault.canonical;
      defaultTtlMs = parsedDefault.durationMs;
    }
  }

  if (defaultTtlMs > maxTtlMs) {
    defaultTtl = maxTtl;
    defaultTtlMs = maxTtlMs;
  }

  return { defaultTtl, defaultTtlMs, maxTtl, maxTtlMs };
}

export function getTtlPolicySummary(policy: TtlPolicy): TtlPolicySummary {
  return {
    defaultTtl: policy.defaultTtl,
    maxTtl: policy.maxTtl,
  };
}

export function isPublicStatsEnabled(env: Env): boolean {
  if (env.PUBLIC_STATS === undefined || env.PUBLIC_STATS === null) return true;
  const trimmed = env.PUBLIC_STATS.trim().toLowerCase();
  if (trimmed === "false" || trimmed === "0" || trimmed === "no" || trimmed === "off") {
    return false;
  }
  return true;
}

export function getInstanceSummaries(env: Env): {
  limits: UploadLimits;
  ttlPolicy: TtlPolicySummary;
  rateLimitPerHour: number;
  publicStatsEnabled: boolean;
} {
  return {
    limits: getUploadLimits(env),
    ttlPolicy: getTtlPolicySummary(getTtlPolicy(env)),
    rateLimitPerHour: getRateLimitPerHour(env),
    publicStatsEnabled: isPublicStatsEnabled(env),
  };
}

export function checkContentLengthLimit(
  request: Request,
  maxRequestBytes: number,
): { contentLength: number; maxRequestBytes: number } | null {
  const raw = request.headers.get("Content-Length");
  if (!raw) return null;
  const contentLength = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(contentLength) || contentLength < 0) return null;
  if (contentLength > maxRequestBytes) {
    return { contentLength, maxRequestBytes };
  }
  return null;
}

export async function enforcePublishRateLimit(request: Request, env: Env): Promise<void> {
  const limitPerHour = getRateLimitPerHour(env);
  const rl = await consumeRateLimit(request, limitPerHour);
  if (!rl.allowed) {
    throw new ValidationError(
      `Rate limit exceeded (${rl.limit}/hour per IP). Retry after ${rl.retryAfterSeconds}s.`,
      429,
      { "Retry-After": String(rl.retryAfterSeconds) },
    );
  }
}

export function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token || null;
}

export function extractEditToken(request: Request, explicitToken?: unknown): string | null {
  if (typeof explicitToken === "string" && explicitToken.trim()) {
    return explicitToken.trim();
  }
  const headerToken = request.headers.get("X-Edit-Token")?.trim();
  if (headerToken) return headerToken;
  return extractBearerToken(request);
}

export function hasRawPathTraversal(rawUrl: string): boolean {
  const afterScheme = rawUrl.indexOf("://");
  let pathStart = 0;
  if (afterScheme !== -1) {
    pathStart = rawUrl.indexOf("/", afterScheme + 3);
    if (pathStart === -1) return false;
  }
  let pathEnd = rawUrl.length;
  const qIdx = rawUrl.indexOf("?", pathStart);
  const hIdx = rawUrl.indexOf("#", pathStart);
  if (qIdx !== -1 && qIdx < pathEnd) pathEnd = qIdx;
  if (hIdx !== -1 && hIdx < pathEnd) pathEnd = hIdx;
  const rawPath = rawUrl.slice(pathStart, pathEnd);

  if (/\\|%5c|%00|\0/i.test(rawPath)) {
    return true;
  }
  if (/(^|\/|%2f)(?:\.|%2e){2}(\/|%2f|$)/i.test(rawPath)) {
    return true;
  }
  return false;
}

export function sanitizeRelativePath(rawPath: string): string | null {
  if (typeof rawPath !== "string") return null;
  let normalized = rawPath.trim();
  if (!normalized || normalized.includes("\0") || normalized.includes("\\")) {
    return null;
  }
  while (normalized.startsWith("./")) {
    normalized = normalized.slice(2);
  }
  while (normalized.startsWith("/")) {
    normalized = normalized.slice(1);
  }
  if (!normalized || normalized.endsWith("/")) {
    return null;
  }
  const segments = normalized.split("/");
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") {
      return null;
    }
    if (/[\x00-\x1f\x7f]/.test(seg)) {
      return null;
    }
  }
  const clean = segments.join("/");
  if (clean === "_meta.json" || clean === "_unlock") {
    return null;
  }
  return clean;
}

export function guessContentType(filePath: string): string {
  const dot = filePath.lastIndexOf(".");
  const ext = dot >= 0 ? filePath.slice(dot + 1).toLowerCase() : "";
  switch (ext) {
    case "html":
    case "htm":
      return "text/html; charset=utf-8";
    case "js":
    case "mjs":
    case "cjs":
      return "application/javascript; charset=utf-8";
    case "css":
      return "text/css; charset=utf-8";
    case "json":
    case "map":
      return "application/json; charset=utf-8";
    case "svg":
      return "image/svg+xml; charset=utf-8";
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "ico":
      return "image/x-icon";
    case "woff2":
      return "font/woff2";
    case "woff":
      return "font/woff";
    case "ttf":
      return "font/ttf";
    case "otf":
      return "font/otf";
    case "txt":
      return "text/plain; charset=utf-8";
    case "md":
    case "markdown":
      return "text/markdown; charset=utf-8";
    case "xml":
      return "application/xml; charset=utf-8";
    case "wasm":
      return "application/wasm";
    case "pdf":
      return "application/pdf";
    case "mp4":
      return "video/mp4";
    case "webm":
      return "video/webm";
    case "mp3":
      return "audio/mpeg";
    case "wav":
      return "audio/wav";
    default:
      return "application/octet-stream";
  }
}

export function decodeBase64(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function scanSlowCdns(filePath: string, htmlContent: string): string[] {
  const warnings: string[] = [];
  const lower = htmlContent.toLowerCase();
  for (const domain of SLOW_CDN_DOMAINS) {
    if (lower.includes(domain)) {
      warnings.push(
        `${filePath}: 检测到海外慢 CDN 外链 ${domain}，国内打开可能较慢或超时，建议改为内联样式/脚本或本地打包。`,
      );
    }
  }
  return warnings;
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      result[key] = val;
    }
  }
  return result;
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function htmlResponse(html: string, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function markdownResponse(
  markdown: string,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(markdown, {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "public, max-age=60",
      ...extraHeaders,
    },
  });
}

export function formatBytes(bytes: number): string {
  const mib = 1024 * 1024;
  const kib = 1024;
  if (bytes >= mib) {
    const val = bytes / mib;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} MB`;
  }
  if (bytes >= kib) {
    const val = bytes / kib;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} KB`;
  }
  return `${bytes} B`;
}

export function prefersMarkdown(acceptHeader: string | null): boolean {
  if (!acceptHeader) return false;
  let htmlQ = 0;
  let mdOrPlainQ = 0;

  for (const rawPart of acceptHeader.split(",")) {
    const part = rawPart.trim().toLowerCase();
    if (!part) continue;
    const segments = part.split(";");
    const mediaType = segments[0].trim();
    let q = 1;
    for (let i = 1; i < segments.length; i++) {
      const param = segments[i].trim();
      if (param.startsWith("q=")) {
        const parsed = Number.parseFloat(param.slice(2));
        if (Number.isFinite(parsed)) {
          q = Math.max(0, Math.min(1, parsed));
        }
      }
    }
    if (q <= 0) continue;
    if (mediaType === "text/html" || mediaType === "application/xhtml+xml") {
      if (q > htmlQ) htmlQ = q;
    } else if (mediaType === "text/markdown" || mediaType === "text/plain") {
      if (q > mdOrPlainQ) mdOrPlainQ = q;
    }
  }

  return mdOrPlainQ > 0 && mdOrPlainQ > htmlQ;
}
