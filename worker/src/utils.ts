import { timingSafeEqualString } from "./crypto";
import { consumeAnonRateLimit } from "./rateLimit";
import type {
  AuthActor,
  Env,
  PublicUploadMode,
  PublicUploadPolicy,
  PublicUploadSummary,
  TtlPolicy,
  TtlPolicySummary,
  UploadLimits,
} from "./types";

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

export const DEFAULT_MAX_DEMO_BYTES = 20 * 1024 * 1024; // 20 MiB
export const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const DEFAULT_MAX_FILES = 500;
export const DEFAULT_MAX_REQUEST_BYTES = 30 * 1024 * 1024; // 30 MiB

export const DEFAULT_PUBLIC_UPLOAD_MODE: PublicUploadMode = "anonymous";
export const DEFAULT_ANON_MAX_TTL_VALUE = "24h";
export const DEFAULT_ANON_MAX_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_ANON_MAX_DEMO_BYTES = 2 * 1024 * 1024; // 2 MiB
export const DEFAULT_ANON_MAX_FILE_BYTES = 1 * 1024 * 1024; // 1 MiB
export const DEFAULT_ANON_MAX_FILES = 30;
export const DEFAULT_ANON_MAX_REQUEST_BYTES = 3 * 1024 * 1024; // 3 MiB
export const DEFAULT_ANON_RATE_LIMIT_PER_HOUR = 20;

export const DEFAULT_TTL_VALUE = "30d";
export const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const DEFAULT_MAX_TTL_VALUE = "365d";
export const DEFAULT_MAX_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const HARD_MAX_TTL_MS = 3650 * 24 * 60 * 60 * 1000; // 10 years absolute safety cap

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

const RESERVED_SLUGS = new Set([
  "api",
  "mcp",
  "health",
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
  return `demo${Date.now().toString(36)}`;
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
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return { ok: false, error: `Invalid ttl "${ttl}": exceeds maximum allowed duration` };
  }
  return { ok: true, permanent: false, durationMs, canonical: `${amount}${unit}` };
}

export function parseTtl(
  ttl: string | null | undefined,
  nowMs = Date.now(),
): { ok: true; expiresAt: string | null } | { ok: false; error: string } {
  const parsed = parseTtlValue(ttl);
  if (!parsed.ok) return parsed;
  if (parsed.permanent) {
    return { ok: true, expiresAt: null };
  }
  if (parsed.durationMs > HARD_MAX_TTL_MS) {
    return { ok: false, error: `Invalid ttl "${ttl}": exceeds maximum allowed duration` };
  }
  return { ok: true, expiresAt: new Date(nowMs + parsed.durationMs).toISOString() };
}

function parseAllowPermanent(raw: string | undefined): boolean {
  if (raw === undefined || raw === null) return true;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "false" || trimmed === "0" || trimmed === "no" || trimmed === "off") {
    return false;
  }
  return true;
}

export function getTtlPolicy(env: Env): TtlPolicy {
  const allowPermanent = parseAllowPermanent(env.ALLOW_PERMANENT);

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
  let defaultTtlMs: number | null = DEFAULT_TTL_MS;
  if (typeof env.DEFAULT_TTL === "string" && env.DEFAULT_TTL.trim() !== "") {
    const parsedDefault = parseTtlValue(env.DEFAULT_TTL);
    if (parsedDefault.ok) {
      if (parsedDefault.permanent) {
        if (allowPermanent) {
          defaultTtl = "never";
          defaultTtlMs = null;
        }
        // If !allowPermanent and DEFAULT_TTL was misconfigured to never/none,
        // safely fall back to 30d (then clamped to maxTtlMs below).
      } else if (parsedDefault.durationMs <= HARD_MAX_TTL_MS) {
        defaultTtl = parsedDefault.canonical;
        defaultTtlMs = parsedDefault.durationMs;
      }
    }
  }

  if (defaultTtlMs !== null && defaultTtlMs > maxTtlMs) {
    defaultTtl = maxTtl;
    defaultTtlMs = maxTtlMs;
  }

  const pinnedSlugs = new Set<string>();
  if (typeof env.PINNED_SLUGS === "string" && env.PINNED_SLUGS.trim() !== "") {
    for (const raw of env.PINNED_SLUGS.split(",")) {
      const candidate = raw.trim().toLowerCase();
      if (candidate && validateSlug(candidate) === null) {
        pinnedSlugs.add(candidate);
      }
    }
  }

  return {
    defaultTtl,
    defaultTtlMs,
    maxTtl,
    maxTtlMs,
    allowPermanent,
    pinnedSlugs,
    pinnedSlugsCount: pinnedSlugs.size,
  };
}

export function getTtlPolicySummary(policy: TtlPolicy): TtlPolicySummary {
  return {
    defaultTtl: policy.defaultTtl,
    maxTtl: policy.maxTtl,
    allowPermanent: policy.allowPermanent,
    pinnedSlugsCount: policy.pinnedSlugs.size,
  };
}

function parsePublicUploadMode(raw: string | undefined): PublicUploadMode {
  if (raw === undefined || raw === null) return DEFAULT_PUBLIC_UPLOAD_MODE;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "anonymous") {
    return "anonymous";
  }
  return "off";
}

export function getPublicUploadPolicy(env: Env): PublicUploadPolicy {
  const mode = parsePublicUploadMode(env.PUBLIC_UPLOAD);
  const passcode =
    typeof env.ANON_PASSCODE === "string" && env.ANON_PASSCODE.length > 0
      ? env.ANON_PASSCODE
      : null;

  let maxTtl = DEFAULT_ANON_MAX_TTL_VALUE;
  let maxTtlMs = DEFAULT_ANON_MAX_TTL_MS;
  if (typeof env.ANON_MAX_TTL === "string" && env.ANON_MAX_TTL.trim() !== "") {
    const parsed = parseTtlValue(env.ANON_MAX_TTL);
    if (parsed.ok && !parsed.permanent && parsed.durationMs <= HARD_MAX_TTL_MS) {
      maxTtl = parsed.canonical;
      maxTtlMs = parsed.durationMs;
    }
  }

  return {
    mode,
    requiresPasscode: Boolean(passcode),
    passcode,
    maxTtl,
    maxTtlMs,
    maxDemoBytes: parsePositiveInt(env.ANON_MAX_DEMO_BYTES, DEFAULT_ANON_MAX_DEMO_BYTES),
    maxFileBytes: parsePositiveInt(env.ANON_MAX_FILE_BYTES, DEFAULT_ANON_MAX_FILE_BYTES),
    maxFiles: parsePositiveInt(env.ANON_MAX_FILES, DEFAULT_ANON_MAX_FILES),
    maxRequestBytes: parsePositiveInt(env.ANON_MAX_REQUEST_BYTES, DEFAULT_ANON_MAX_REQUEST_BYTES),
    rateLimitPerHour: parseNonNegativeInt(
      env.ANON_RATE_LIMIT_PER_HOUR,
      DEFAULT_ANON_RATE_LIMIT_PER_HOUR,
    ),
  };
}

export function getPublicUploadSummary(policy: PublicUploadPolicy): PublicUploadSummary {
  return {
    mode: policy.mode,
    requiresPasscode: policy.requiresPasscode,
    maxTtl: policy.maxTtl,
    maxDemoBytes: policy.maxDemoBytes,
    maxFileBytes: policy.maxFileBytes,
    maxFiles: policy.maxFiles,
    rateLimitPerHour: policy.rateLimitPerHour,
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
  publicUpload: PublicUploadSummary;
  publicStatsEnabled: boolean;
} {
  return {
    limits: getUploadLimits(env),
    ttlPolicy: getTtlPolicySummary(getTtlPolicy(env)),
    publicUpload: getPublicUploadSummary(getPublicUploadPolicy(env)),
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

export async function resolveAnonActor(
  request: Request,
  publicUpload: PublicUploadPolicy,
  opts: {
    checkRateLimit?: boolean;
    explicitPasscode?: unknown;
    explicitEditToken?: unknown;
  } = {},
): Promise<AuthActor> {
  if (publicUpload.passcode) {
    const provided = extractPasscode(request, opts.explicitPasscode);
    if (!provided || !(await timingSafeEqualString(provided, publicUpload.passcode))) {
      throw new ValidationError(
        "Unauthorized: valid passcode is required for anonymous mode (provide X-Passcode header or passcode field).",
        401,
      );
    }
  }
  if (opts.checkRateLimit) {
    const rl = await consumeAnonRateLimit(request, publicUpload.rateLimitPerHour);
    if (!rl.allowed) {
      throw new ValidationError(
        `Rate limit exceeded (${rl.limit}/hour per IP). Retry after ${rl.retryAfterSeconds}s.`,
        429,
        { "Retry-After": String(rl.retryAfterSeconds) },
      );
    }
  }
  return {
    role: "anonymous",
    editToken: extractEditToken(request, opts.explicitEditToken),
  };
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

export function extractPasscode(request: Request, explicitPasscode?: unknown): string | null {
  const headerCode = request.headers.get("X-Passcode");
  if (headerCode !== null && headerCode.length > 0) {
    return headerCode;
  }
  if (typeof explicitPasscode === "string" && explicitPasscode.length > 0) {
    return explicitPasscode;
  }
  return null;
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
    return `${Number.isInteger(val) ? val : val.toFixed(1)} MiB`;
  }
  if (bytes >= kib) {
    const val = bytes / kib;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} KiB`;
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
