import { buildCanonicalCacheKey } from "./cache";
import {
  signUnlockCookie,
  timingSafeEqualString,
  verifyPassword,
  verifyUnlockCookie,
} from "./crypto";
import { buildCopyForAiPrompt, renderLlmsTxt } from "./llms";
import { handleMcpRequest } from "./mcp";
import {
  renderBadRequestPage,
  renderExpiredPage,
  renderNotFoundPage,
  renderUnlockPage,
} from "./pages";
import {
  CLEANUP_SCHEDULE_LABEL,
  extractRequestColo,
  getPublicStatsSnapshot,
} from "./stats";
import {
  cleanupExpiredDemos,
  deleteDemo,
  getDemoFile,
  getDemoMeta,
  headDemoFile,
  listDemos,
  publishDemo,
} from "./storage";
import type { Env, PublishRequest } from "./types";
import {
  checkContentLengthLimit,
  extractBearerToken,
  getInstanceSummaries,
  getPublicUploadPolicy,
  getUploadLimits,
  guessContentType,
  hasRawPathTraversal,
  htmlResponse,
  jsonResponse,
  markdownResponse,
  parseCookies,
  prefersMarkdown,
  resolveAnonActor,
  sanitizeRelativePath,
  SERVICE_NAME,
  SERVICE_VERSION,
  validateSlug,
  ValidationError,
} from "./utils";
import {
  isImageEntry,
  isMarkdownEntry,
  renderImageViewerPage,
  renderMarkdownViewerPage,
} from "./viewer";

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");
}

async function isAuthorized(request: Request, env: Env): Promise<boolean> {
  if (!env.API_TOKEN || env.API_TOKEN.length === 0) {
    return false;
  }
  const token = extractBearerToken(request);
  if (!token) return false;
  return timingSafeEqualString(token, env.API_TOKEN);
}

function getSafeNextPath(slug: string, rawNext: string | null): string {
  const fallback = `/${slug}/`;
  if (!rawNext) return fallback;
  if (rawNext.startsWith(`/${slug}/`) && !rawNext.includes("//") && !rawNext.includes("..")) {
    return rawNext;
  }
  return fallback;
}

async function handleUnlockPost(request: Request, env: Env, slug: string): Promise<Response> {
  const meta = await getDemoMeta(env, slug);
  if (!meta) {
    return htmlResponse(renderNotFoundPage(`/${slug}/`), 404);
  }
  if (meta.expiresAt && Date.now() > Date.parse(meta.expiresAt)) {
    return htmlResponse(renderExpiredPage(slug, meta.expiresAt), 410);
  }
  if (!meta.passwordHash) {
    return new Response(null, {
      status: 303,
      headers: { Location: `/${slug}/`, "Cache-Control": "no-store" },
    });
  }

  let password = "";
  let nextPath: string | null = null;
  const contentType = request.headers.get("Content-Type") || "";

  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { password?: unknown; next?: unknown };
      password = typeof body.password === "string" ? body.password : "";
      nextPath = typeof body.next === "string" ? body.next : null;
    } else {
      const formData = await request.formData();
      const pwVal = formData.get("password");
      const nextVal = formData.get("next");
      password = typeof pwVal === "string" ? pwVal : "";
      nextPath = typeof nextVal === "string" ? nextVal : null;
    }
  } catch {
    return htmlResponse(
      renderUnlockPage({
        slug,
        title: meta.title,
        error: "请求格式无效，请重新输入密码 / Invalid request body.",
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
        error: "密码不正确，请重试 / Incorrect password.",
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
  const signed = await signUnlockCookie(env.API_TOKEN, slug, meta.passwordHash, cookieTtl);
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

  // 1. Edge Cache lookup (only public non-password demos are ever stored here,
  //    and in-place updates / password additions / deletes purge this key synchronously)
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

  // Password gate (never cached in Edge Cache)
  if (meta.passwordHash) {
    const cookies = parseCookies(request.headers.get("Cookie"));
    const cookieVal = cookies[`ed_auth_${slug}`];
    const unlocked = cookieVal
      ? await verifyUnlockCookie(env.API_TOKEN, slug, meta.passwordHash, cookieVal)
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

  const nowMs = Date.now();
  let isCacheable = false;
  let cacheControl: string;

  if (meta.passwordHash) {
    cacheControl = "private, no-store";
  } else if (meta.expiresAt) {
    const expiresMs = Date.parse(meta.expiresAt);
    const maxAge = Math.min(60, Math.floor((expiresMs - nowMs) / 1000) - 1);
    if (maxAge >= 5) {
      isCacheable = true;
      cacheControl = `public, max-age=${maxAge}`;
    } else {
      cacheControl = "no-store";
    }
  } else {
    isCacheable = true;
    cacheControl = "public, max-age=60";
  }

  const contentType = viewerKind
    ? "text/html; charset=utf-8"
    : obj.httpMetadata?.contentType || guessContentType(relPath);
  const headers = new Headers({
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": cacheControl,
    "X-EdgeDrop-Cache": isCacheable ? "MISS" : "BYPASS",
  });
  if (!viewerKind && obj.httpEtag) {
    headers.set("ETag", obj.httpEtag);
  }

  if (isHead) {
    return new Response(null, { status: 200, headers });
  }

  let body: BodyInit;
  if (viewerKind === "markdown") {
    const markdown = await (obj as R2ObjectBody).text();
    body = renderMarkdownViewerPage({
      title: meta.title,
      entry: relPath,
      bytes: obj.size,
      markdown,
    });
  } else if (viewerKind === "image") {
    body = renderImageViewerPage({
      title: meta.title,
      entry: relPath,
      bytes: obj.size,
    });
  } else {
    body = (obj as R2ObjectBody).body;
  }

  const response = new Response(body, { status: 200, headers });
  if (isCacheable && cache) {
    ctx.waitUntil(
      cache.put(cacheKey, response.clone()).catch(() => {
        // Ignore transient cache write failures
      }),
    );
  }
  return response;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (hasRawPathTraversal(request.url)) {
      return htmlResponse(renderBadRequestPage("Path traversal is not allowed."), 400);
    }

    const url = new URL(request.url);
    const pathname = url.pathname;
    const origin = url.origin;

    // 1. Static assets (/_home/*) & Health & Landing & Static root utilities
    if (pathname.startsWith("/_home/") && (request.method === "GET" || request.method === "HEAD")) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === "/health" && (request.method === "GET" || request.method === "HEAD")) {
      const { limits, ttlPolicy, publicUpload, publicStatsEnabled } = getInstanceSummaries(env);
      const res = jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: SERVICE_VERSION,
        status: "operational",
        colo: extractRequestColo(request),
        cleanupSchedule: CLEANUP_SCHEDULE_LABEL,
        publicStatsEnabled,
        limits: {
          maxDemoBytes: limits.maxDemoBytes,
          maxFileBytes: limits.maxFileBytes,
          maxFiles: limits.maxFiles,
          maxRequestBytes: limits.maxRequestBytes,
        },
        ttlPolicy,
        publicUpload,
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

    if (pathname === "/llms.txt" && (request.method === "GET" || request.method === "HEAD")) {
      const { limits, ttlPolicy, publicUpload, publicStatsEnabled } = getInstanceSummaries(env);
      const md = renderLlmsTxt(origin, limits, ttlPolicy, publicUpload, publicStatsEnabled);
      const res = markdownResponse(md, 200);
      return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }

    if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
      const { limits, ttlPolicy, publicUpload, publicStatsEnabled } = getInstanceSummaries(env);
      if (prefersMarkdown(request.headers.get("Accept"))) {
        const res = markdownResponse(
          renderLlmsTxt(origin, limits, ttlPolicy, publicUpload, publicStatsEnabled),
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
        limits: {
          maxDemoBytes: limits.maxDemoBytes,
          maxFileBytes: limits.maxFileBytes,
          maxFiles: limits.maxFiles,
          maxRequestBytes: limits.maxRequestBytes,
        },
        ttlPolicy,
        publicUpload,
        copyPrompt: buildCopyForAiPrompt(origin, publicUpload),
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
      const isAdmin = await isAuthorized(request, env);
      const publicUpload = getPublicUploadPolicy(env);
      if (!isAdmin && publicUpload.mode !== "anonymous") {
        return jsonResponse(
          {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32001, message: "Unauthorized" },
          },
          401,
        );
      }
      if (request.method === "POST") {
        const maxRequestBytes = isAdmin
          ? getUploadLimits(env).maxRequestBytes
          : publicUpload.maxRequestBytes;
        const exceeded = checkContentLengthLimit(request, maxRequestBytes);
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
      return handleMcpRequest(request, env, origin, { isAdmin, publicUpload });
    }

    // 3. Management API (/api/*)
    if (pathname.startsWith("/api/")) {
      const isAdmin = await isAuthorized(request, env);
      const publicUpload = getPublicUploadPolicy(env);

      // Admin-only routes are ALWAYS blocked for non-admin callers
      if (
        (pathname === "/api/demos" && request.method === "GET") ||
        (pathname === "/api/cleanup" && request.method === "POST")
      ) {
        if (!isAdmin) {
          return jsonResponse({ ok: false, error: "Unauthorized: admin API_TOKEN required" }, 401);
        }
      } else if (!isAdmin && publicUpload.mode !== "anonymous") {
        return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
      }

      try {
        if (pathname === "/api/publish" && request.method === "POST") {
          const maxRequestBytes = isAdmin
            ? getUploadLimits(env).maxRequestBytes
            : publicUpload.maxRequestBytes;
          const exceeded = checkContentLengthLimit(request, maxRequestBytes);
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

          const actor = isAdmin
            ? ({ role: "admin" } as const)
            : await resolveAnonActor(request, publicUpload, {
                checkRateLimit: true,
                explicitPasscode: body?.passcode,
                explicitEditToken: body?.editToken,
              });
          const result = await publishDemo(env, origin, body, actor);
          return jsonResponse(result, 200);
        }

        if (pathname === "/api/demos" && request.method === "GET") {
          const demos = await listDemos(env, origin);
          return jsonResponse({ ok: true, count: demos.length, demos }, 200);
        }

        if (pathname === "/api/cleanup" && request.method === "POST") {
          const result = await cleanupExpiredDemos(env, Date.now(), origin);
          return jsonResponse(result, 200);
        }

        const deleteMatch = /^\/api\/demos\/([^/]+)$/.exec(pathname);
        if (deleteMatch && request.method === "DELETE") {
          const slug = decodeURIComponent(deleteMatch[1]);
          const actor = isAdmin
            ? ({ role: "admin" } as const)
            : await resolveAnonActor(request, publicUpload);
          const result = await deleteDemo(env, slug, origin, actor);
          return jsonResponse(result, 200);
        }

        if (!isAdmin) {
          return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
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

    // 4. Public demo routes: /:slug -> 302 /:slug/
    const singleSegMatch = /^\/([^/]+)$/.exec(pathname);
    if (singleSegMatch && (request.method === "GET" || request.method === "HEAD")) {
      const slug = singleSegMatch[1];
      if (validateSlug(slug)) {
        return htmlResponse(renderNotFoundPage(pathname), 404);
      }
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/${slug}/${url.search}`,
          "Cache-Control": "no-store",
        },
      });
    }

    // 5. Public demo routes: /:slug/* and POST /:slug/_unlock
    const demoMatch = /^\/([^/]+)\/(.*)$/.exec(pathname);
    if (demoMatch) {
      const slug = demoMatch[1];
      const subPath = demoMatch[2];

      if (validateSlug(slug)) {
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

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      cleanupExpiredDemos(env).then((result) => {
        console.log(
          `[edgedrop] scheduled cleanup (${controller.cron}): scanned=${result.scannedDemos} expired=${result.expiredSlugs.length} deletedObjects=${result.deletedObjects}`,
        );
      }),
    );
  },
};
