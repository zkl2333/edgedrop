import { buildCanonicalCacheKey } from "./cache";
import { signUnlockCookie, verifyPassword, verifyUnlockCookie } from "./crypto";
import { buildCopyForAiPrompt, renderLlmsTxt } from "./llms";
import { handleMcpRequest } from "./mcp";
import {
  renderBadRequestPage,
  renderExpiredPage,
  renderNotFoundPage,
  renderUnlockPage,
} from "./pages";
import { CLEANUP_SCHEDULE_LABEL, extractRequestColo, getPublicStatsSnapshot } from "./stats";
import {
  cleanupExpiredDemos,
  deleteDemo,
  getDemoFile,
  getDemoMeta,
  headDemoFile,
  publishDemo,
  ValidationError,
} from "./storage";
import type { DemoMeta, Env, PublishRequest } from "./types";
import {
  checkContentLengthLimit,
  enforcePublishRateLimit,
  extractEditToken,
  getInstanceSummaries,
  getUploadLimits,
  guessContentType,
  hasRawPathTraversal,
  htmlResponse,
  jsonResponse,
  markdownResponse,
  parseCookies,
  prefersMarkdown,
  sanitizeRelativePath,
  SERVICE_NAME,
  SERVICE_VERSION,
  validateSlug,
} from "./utils";
import {
  isImageEntry,
  isMarkdownEntry,
  renderImageViewerPage,
  renderMarkdownViewerPage,
} from "./viewer";

const EDGE_CACHE_MAX_AGE_SECONDS = 60;
const DEFAULT_ORIGIN = "https://drop.example.com";

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

function getSafeNextPath(slug: string, rawNext: string | null): string {
  const fallback = `/${slug}/`;
  if (!rawNext) return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith(`/${slug}/`) || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed;
}

function getCookieSigningSecret(meta: DemoMeta): string {
  return meta.sessionSecret || meta.passwordHash || "";
}

async function handleUnlockPost(request: Request, env: Env, slug: string): Promise<Response> {
  const meta = await getDemoMeta(env, slug);
  if (!meta) {
    return htmlResponse(renderNotFoundPage(`/${slug}/`), 404);
  }
  if (meta.expiresAt && Date.now() > Date.parse(meta.expiresAt)) {
    return htmlResponse(renderExpiredPage(slug, meta.expiresAt), 410, {
      "Cache-Control": "no-store",
    });
  }
  if (!meta.passwordHash) {
    return Response.redirect(new URL(`/${slug}/`, request.url).toString(), 303);
  }

  let password = "";
  let nextPath: string | null = null;
  const contentType = request.headers.get("Content-Type") || "";
  try {
    if (contentType.includes("application/json")) {
      const json = (await request.json()) as { password?: unknown; next?: unknown };
      if (typeof json.password === "string") password = json.password;
      if (typeof json.next === "string") nextPath = json.next;
    } else {
      const form = await request.formData();
      const rawPw = form.get("password");
      const rawNext = form.get("next");
      if (typeof rawPw === "string") password = rawPw;
      if (typeof rawNext === "string") nextPath = rawNext;
    }
  } catch {
    return htmlResponse(
      renderUnlockPage({
        slug,
        title: meta.title,
        error: "提交格式无效，请重试。",
      }),
      400,
    );
  }

  const valid = await verifyPassword(password, meta.passwordHash);
  if (!valid) {
    return htmlResponse(
      renderUnlockPage({
        slug,
        title: meta.title,
        error: "密码不正确，请重新输入。",
        next: getSafeNextPath(slug, nextPath),
      }),
      401,
    );
  }

  let cookieTtl = 7 * 24 * 3600;
  if (meta.expiresAt) {
    const remaining = Math.floor((Date.parse(meta.expiresAt) - Date.now()) / 1000);
    if (remaining > 0 && remaining < cookieTtl) {
      cookieTtl = Math.max(60, remaining);
    }
  }
  const signed = await signUnlockCookie(getCookieSigningSecret(meta), slug, meta.passwordHash, cookieTtl);
  const redirectTarget = getSafeNextPath(slug, nextPath);

  return new Response(null, {
    status: 303,
    headers: {
      Location: redirectTarget,
      "Cache-Control": "private, no-store",
      "Set-Cookie": `ed_auth_${slug}=${signed.value}; HttpOnly; Secure; SameSite=Lax; Path=/${slug}/; Max-Age=${signed.maxAge}`,
    },
  });
}

async function handlePublicDemoGet(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  slug: string,
  rawSubPath: string,
): Promise<Response> {
  const cache = typeof caches !== "undefined" ? caches.default : undefined;
  const cacheKey = buildCanonicalCacheKey(request.url);

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const hitHeaders = new Headers(cached.headers);
      hitHeaders.set("X-EdgeDrop-Cache", "HIT");
      if (request.method === "HEAD") {
        return new Response(null, { status: cached.status, headers: hitHeaders });
      }
      return new Response(cached.body, { status: cached.status, headers: hitHeaders });
    }
  }

  const meta = await getDemoMeta(env, slug);
  if (!meta) {
    return htmlResponse(renderNotFoundPage(`/${slug}/${rawSubPath}`), 404, {
      "X-EdgeDrop-Cache": "BYPASS",
    });
  }
  if (meta.expiresAt && Date.now() > Date.parse(meta.expiresAt)) {
    return htmlResponse(renderExpiredPage(slug, meta.expiresAt), 410, {
      "Cache-Control": "no-store",
      "X-EdgeDrop-Cache": "BYPASS",
    });
  }

  if (meta.passwordHash) {
    const cookies = parseCookies(request.headers.get("Cookie"));
    const cookieVal = cookies[`ed_auth_${slug}`];
    const unlocked = cookieVal
      ? await verifyUnlockCookie(getCookieSigningSecret(meta), slug, meta.passwordHash, cookieVal)
      : false;
    if (!unlocked) {
      const requestedPath = rawSubPath ? `/${slug}/${rawSubPath}` : `/${slug}/`;
      return htmlResponse(
        renderUnlockPage({
          slug,
          title: meta.title,
          next: requestedPath,
        }),
        401,
        {
          "Cache-Control": "private, no-store",
          "X-EdgeDrop-Cache": "BYPASS",
        },
      );
    }
  }

  let decodedSubPath: string;
  try {
    decodedSubPath = decodeURIComponent(rawSubPath);
  } catch {
    return htmlResponse(renderBadRequestPage("Malformed URL encoding"), 400);
  }

  let relPath: string;
  if (!decodedSubPath) {
    relPath = meta.entry || "index.html";
  } else {
    const candidate = decodedSubPath.endsWith("/") ? `${decodedSubPath}index.html` : decodedSubPath;
    const sanitized = sanitizeRelativePath(candidate);
    if (!sanitized) {
      return htmlResponse(renderBadRequestPage("Path traversal or invalid file path rejected."), 400);
    }
    relPath = sanitized;
  }

  const url = new URL(request.url);
  const rawRequested = url.searchParams.get("raw") === "1";
  const viewerKind =
    !decodedSubPath && !rawRequested
      ? isMarkdownEntry(relPath)
        ? "markdown"
        : isImageEntry(relPath)
          ? "image"
          : null
      : null;

  const isHead = request.method === "HEAD";
  const needBody = !isHead && viewerKind !== "image";
  const obj = needBody
    ? await getDemoFile(env, slug, relPath)
    : await headDemoFile(env, slug, relPath);
  if (!obj) {
    return htmlResponse(renderNotFoundPage(`/${slug}/${relPath}`), 404, {
      "X-EdgeDrop-Cache": "BYPASS",
    });
  }

  const contentType = obj.httpMetadata?.contentType || guessContentType(relPath);
  const headers = new Headers();
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");

  let cacheTtl = 0;
  if (meta.passwordHash) {
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-EdgeDrop-Cache", "BYPASS");
  } else {
    cacheTtl = EDGE_CACHE_MAX_AGE_SECONDS;
    if (meta.expiresAt) {
      const remainingSeconds = Math.floor((Date.parse(meta.expiresAt) - Date.now()) / 1000);
      if (remainingSeconds <= 0) {
        return htmlResponse(renderExpiredPage(slug, meta.expiresAt), 410, {
          "Cache-Control": "no-store",
          "X-EdgeDrop-Cache": "BYPASS",
        });
      }
      cacheTtl = Math.min(cacheTtl, remainingSeconds);
    }
    if (cacheTtl > 0) {
      headers.set("Cache-Control", `public, max-age=${cacheTtl}`);
      headers.set("X-EdgeDrop-Cache", "MISS");
    } else {
      headers.set("Cache-Control", "no-store");
      headers.set("X-EdgeDrop-Cache", "BYPASS");
    }
  }

  if (viewerKind === "markdown") {
    headers.set("Content-Type", "text/html; charset=utf-8");
    if (isHead) {
      return new Response(null, { status: 200, headers });
    }
    const markdownText = await (obj as R2ObjectBody).text();
    const viewerHtml = renderMarkdownViewerPage({
      title: meta.title || relPath,
      entry: relPath,
      markdown: markdownText,
      bytes: obj.size,
    });
    const response = new Response(viewerHtml, { status: 200, headers });
    if (cache && !meta.passwordHash && cacheTtl > 0) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }
    return response;
  }

  if (viewerKind === "image") {
    headers.set("Content-Type", "text/html; charset=utf-8");
    if (isHead) {
      return new Response(null, { status: 200, headers });
    }
    const viewerHtml = renderImageViewerPage({
      title: meta.title || relPath,
      entry: relPath,
      bytes: obj.size,
    });
    const response = new Response(viewerHtml, { status: 200, headers });
    if (cache && !meta.passwordHash && cacheTtl > 0) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }
    return response;
  }

  headers.set("Content-Type", contentType);
  if (obj.httpEtag) {
    headers.set("ETag", obj.httpEtag);
  }
  if (typeof obj.size === "number") {
    headers.set("Content-Length", String(obj.size));
  }

  if (isHead) {
    return new Response(null, { status: 200, headers });
  }

  const response = new Response((obj as R2ObjectBody).body, { status: 200, headers });
  if (cache && !meta.passwordHash && cacheTtl > 0) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (hasRawPathTraversal(request.url)) {
      return htmlResponse(renderBadRequestPage("Path traversal sequence rejected."), 400);
    }

    const url = new URL(request.url);
    const origin = url.origin;
    const { pathname } = url;

    // 1. Homepage Static Assets & Public Info Endpoints
    if (pathname.startsWith("/_home/") && (request.method === "GET" || request.method === "HEAD")) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === "/health" && (request.method === "GET" || request.method === "HEAD")) {
      const { limits, ttlPolicy, rateLimitPerHour, publicStatsEnabled } = getInstanceSummaries(env);
      const res = jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: SERVICE_VERSION,
        status: "operational",
        colo: extractRequestColo(request),
        cleanupSchedule: CLEANUP_SCHEDULE_LABEL,
        publicStatsEnabled,
        limits,
        ttlPolicy,
        rateLimitPerHour,
      });
      return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }

    if (pathname === "/api/stats" && (request.method === "GET" || request.method === "HEAD")) {
      const { publicStatsEnabled } = getInstanceSummaries(env);
      if (!publicStatsEnabled) {
        return jsonResponse({ ok: false, error: "Public stats disabled on this instance" }, 404);
      }
      const stats = await getPublicStatsSnapshot(env, ctx);
      const res = jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: SERVICE_VERSION,
        status: "operational",
        colo: extractRequestColo(request),
        cleanupSchedule: CLEANUP_SCHEDULE_LABEL,
        statsEnabled: true,
        stats,
      });
      return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }

    if (pathname === "/llm.txt" && (request.method === "GET" || request.method === "HEAD")) {
      return Response.redirect(new URL("/llms.txt", request.url).toString(), 301);
    }

    if (pathname === "/llms.txt" && (request.method === "GET" || request.method === "HEAD")) {
      const { limits, ttlPolicy, rateLimitPerHour, publicStatsEnabled } = getInstanceSummaries(env);
      const md = renderLlmsTxt(origin, limits, ttlPolicy, rateLimitPerHour, publicStatsEnabled);
      const res = markdownResponse(md, 200);
      return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }

    if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
      const { limits, ttlPolicy, rateLimitPerHour, publicStatsEnabled } = getInstanceSummaries(env);
      if (prefersMarkdown(request.headers.get("Accept"))) {
        const res = markdownResponse(
          renderLlmsTxt(origin, limits, ttlPolicy, rateLimitPerHour, publicStatsEnabled),
          200,
          { Vary: "Accept" },
        );
        return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
      }

      const [assetRes, publicStats] = await Promise.all([
        env.ASSETS.fetch(new Request(new URL("/index.html", request.url), { method: "GET" })),
        publicStatsEnabled ? getPublicStatsSnapshot(env, ctx).catch(() => null) : Promise.resolve(null),
      ]);
      if (!assetRes.ok) {
        return htmlResponse("Homepage bundle not found", 500);
      }

      const rawHtml = await assetRes.text();
      const bootPayload = {
        origin: origin.replace(/\/+$/, ""),
        version: SERVICE_VERSION,
        colo: extractRequestColo(request),
        cleanupSchedule: CLEANUP_SCHEDULE_LABEL,
        publicStatsEnabled,
        publicStats,
        limits,
        ttlPolicy,
        rateLimitPerHour,
        copyPrompt: buildCopyForAiPrompt(origin),
      };
      const bootScript = `<script id="__EDGEDROP_BOOT__" type="application/json">${safeJsonForScript(bootPayload)}</script>`;
      const injectedHtml = rawHtml.includes("<!--__EDGEDROP_BOOT__-->")
        ? rawHtml.replace("<!--__EDGEDROP_BOOT__-->", bootScript)
        : rawHtml.replace("</head>", `${bootScript}\n</head>`);

      const res = htmlResponse(injectedHtml, 200, {
        "Cache-Control": "public, max-age=60",
        Vary: "Accept",
      });
      return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }

    if (pathname === "/robots.txt" && request.method === "GET") {
      return new Response("User-agent: *\nDisallow: /\n", {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    if (pathname === "/favicon.ico" && request.method === "GET") {
      return new Response(null, { status: 204 });
    }

    // 2. Remote MCP endpoint (/mcp)
    if (pathname === "/mcp") {
      if (request.method === "POST") {
        const exceeded = checkContentLengthLimit(request, getUploadLimits(env).maxRequestBytes);
        if (exceeded) {
          return jsonResponse(
            {
              jsonrpc: "2.0",
              id: null,
              error: {
                code: -32000,
                message: `Payload Too Large: request body (${exceeded.contentLength} bytes) exceeds limit of ${exceeded.maxRequestBytes} bytes`,
              },
            },
            413,
          );
        }
      }
      return handleMcpRequest(request, env, origin);
    }

    // 3. Publish & Delete API (/api/*)
    if (pathname.startsWith("/api/")) {
      try {
        if (pathname === "/api/publish" && request.method === "POST") {
          const exceeded = checkContentLengthLimit(request, getUploadLimits(env).maxRequestBytes);
          if (exceeded) {
            return jsonResponse(
              {
                ok: false,
                error: `Payload Too Large: request body (${exceeded.contentLength} bytes) exceeds limit of ${exceeded.maxRequestBytes} bytes`,
              },
              413,
            );
          }
          let body: PublishRequest;
          try {
            body = (await request.json()) as PublishRequest;
          } catch {
            return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
          }

          await enforcePublishRateLimit(request, env);
          const editToken = extractEditToken(request, body?.editToken);
          const result = await publishDemo(env, origin, body, editToken);
          return jsonResponse(result, 200);
        }

        const deleteMatch = /^\/api\/demos\/([^/]+)$/.exec(pathname);
        if (deleteMatch && request.method === "DELETE") {
          const slug = decodeURIComponent(deleteMatch[1]);
          const editToken = extractEditToken(request);
          const result = await deleteDemo(env, slug, origin, editToken);
          return jsonResponse(result, 200);
        }

        return jsonResponse({ ok: false, error: "API route not found" }, 404);
      } catch (err) {
        if (err instanceof ValidationError) {
          return jsonResponse({ ok: false, error: err.message }, err.status, err.headers);
        }
        const message = err instanceof Error ? err.message : "Internal server error";
        return jsonResponse({ ok: false, error: message }, 500);
      }
    }

    // 4. Published Pages (/:slug, /:slug/, /:slug/_unlock, /:slug/<path>)
    const bareSlugMatch = /^\/([^/]+)$/.exec(pathname);
    if (bareSlugMatch) {
      const slug = decodeURIComponent(bareSlugMatch[1]).toLowerCase();
      if (validateSlug(slug) !== null) {
        return htmlResponse(renderNotFoundPage(pathname), 404);
      }
      if (request.method === "GET" || request.method === "HEAD") {
        const redirectUrl = new URL(`/${slug}/${url.search}`, request.url);
        return Response.redirect(redirectUrl.toString(), 301);
      }
      return htmlResponse(renderBadRequestPage("Method not allowed"), 405);
    }

    const slugPathMatch = /^\/([^/]+)\/(.*)$/.exec(pathname);
    if (slugPathMatch) {
      let slug: string;
      try {
        slug = decodeURIComponent(slugPathMatch[1]).toLowerCase();
      } catch {
        return htmlResponse(renderBadRequestPage("Malformed URL encoding"), 400);
      }
      const subPath = slugPathMatch[2];

      if (validateSlug(slug) !== null) {
        return htmlResponse(renderNotFoundPage(pathname), 404);
      }

      if (subPath === "_unlock" && request.method === "POST") {
        return handleUnlockPost(request, env, slug);
      }

      if (request.method === "GET" || request.method === "HEAD") {
        return handlePublicDemoGet(request, env, ctx, slug, subPath);
      }

      return htmlResponse(renderBadRequestPage("Method not allowed"), 405);
    }

    return htmlResponse(renderNotFoundPage(pathname), 404);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      cleanupExpiredDemos(env, Date.now(), DEFAULT_ORIGIN).then((res) => {
        console.log(
          `[edgedrop] cron cleanup scanned=${res.scannedDemos} expired=${res.expiredSlugs.length} deletedObjects=${res.deletedObjects}`,
        );
      }),
    );
  },
};
