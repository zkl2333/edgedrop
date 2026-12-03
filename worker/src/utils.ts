import type { Env, UploadLimits } from "./types";

export const SERVICE_NAME = "demo-share";
export const SERVICE_VERSION = "0.2.0";

export const DEFAULT_MAX_DEMO_BYTES = 20 * 1024 * 1024; // 20 MiB
export const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const DEFAULT_MAX_FILES = 500;
export const DEFAULT_MAX_REQUEST_BYTES = 30 * 1024 * 1024; // 30 MiB

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === null) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getUploadLimits(env: Env): UploadLimits {
  return {
    maxDemoBytes: parsePositiveInt(env.MAX_DEMO_BYTES, DEFAULT_MAX_DEMO_BYTES),
    maxFileBytes: parsePositiveInt(env.MAX_FILE_BYTES, DEFAULT_MAX_FILE_BYTES),
    maxFiles: parsePositiveInt(env.MAX_FILES, DEFAULT_MAX_FILES),
    maxRequestBytes: parsePositiveInt(env.MAX_REQUEST_BYTES, DEFAULT_MAX_REQUEST_BYTES),
  };
}

const RESERVED_SLUGS = new Set(["api", "mcp", "health", "robots.txt", "favicon.ico"]);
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
  return `demo${Date.now().toString(36)}`;
}

export function parseTtl(
  ttl: string | null | undefined,
  nowMs = Date.now(),
): { ok: true; expiresAt: string | null } | { ok: false; error: string } {
  if (ttl === undefined || ttl === null) {
    return { ok: true, expiresAt: null };
  }
  const trimmed = String(ttl).trim().toLowerCase();
  if (trimmed === "" || trimmed === "never" || trimmed === "none") {
    return { ok: true, expiresAt: null };
  }
  const match = /^(\d+)\s*(s|m|h|d)$/.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error: `Invalid ttl "${ttl}": expected formats like 2s, 30m, 24h, 7d, 30d, or never`,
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
  const maxDurationMs = 3650 * 24 * 60 * 60 * 1000;
  if (durationMs > maxDurationMs) {
    return { ok: false, error: `Invalid ttl "${ttl}": exceeds maximum allowed duration` };
  }
  return { ok: true, expiresAt: new Date(nowMs + durationMs).toISOString() };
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
        `${filePath}: 检测到海外慢 CDN 外链 (${domain})，国内打开可能较慢或超时，建议改为内联样式/脚本或本地打包。`,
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
