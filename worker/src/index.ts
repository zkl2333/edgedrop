import {
  signUnlockCookie,
  timingSafeEqualString,
  verifyPassword,
  verifyUnlockCookie,
} from "./crypto";
import { handleMcpRequest } from "./mcp";
import {
  renderBadRequestPage,
  renderExpiredPage,
  renderLandingPage,
  renderNotFoundPage,
  renderUnlockPage,
} from "./pages";
import { deleteDemo, getDemoFile, getDemoMeta, listDemos, publishDemo, ValidationError } from "./storage";
import type { Env, PublishRequest } from "./types";
import {
  guessContentType,
  hasRawPathTraversal,
  htmlResponse,
  jsonResponse,
  parseCookies,
  sanitizeRelativePath,
  SERVICE_NAME,
  SERVICE_VERSION,
  validateSlug,
} from "./utils";

async function isAuthorized(request: Request, env: Env): Promise<boolean> {
  if (!env.API_TOKEN || env.API_TOKEN.length === 0) {
    return false;
  }
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;
  const token = match[1].trim();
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
      "Set-Cookie": `demo_auth_${slug}=${signed.value}; HttpOnly; Secure; SameSite=Lax; Path=/${slug}/; Max-Age=${signed.maxAge}`,
    },
  });
}

async function handlePublicDemoGet(
  request: Request,
  env: Env,
  slug: string,
  rawSubPath: string,
): Promise<Response> {
  const meta = await getDemoMeta(env, slug);
  if (!meta) {
    return htmlResponse(renderNotFoundPage(`/${slug}/${rawSubPath}`), 404);
  }
  if (meta.expiresAt && Date.now() > Date.parse(meta.expiresAt)) {
    return htmlResponse(renderExpiredPage(slug, meta.expiresAt), 410);
  }

  // Password gate
  if (meta.passwordHash) {
    const cookies = parseCookies(request.headers.get("Cookie"));
    const cookieVal = cookies[`demo_auth_${slug}`];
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
        { "Cache-Control": "private, no-store" },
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

  const obj = await getDemoFile(env, slug, relPath);
  if (!obj) {
    return htmlResponse(renderNotFoundPage(`/${slug}/${relPath}`), 404);
  }

  let cacheControl: string;
  if (meta.passwordHash) {
    cacheControl = "private, no-store";
  } else if (meta.expiresAt) {
    const remainingSec = Math.floor((Date.parse(meta.expiresAt) - Date.now()) / 1000);
    if (remainingSec <= 5) {
      cacheControl = "no-store";
    } else {
      cacheControl = `public, max-age=${Math.min(60, remainingSec)}`;
    }
  } else {
    cacheControl = "public, max-age=60";
  }

  const contentType = obj.httpMetadata?.contentType || guessContentType(relPath);
  const headers = new Headers({
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": cacheControl,
  });
  if (obj.httpEtag) {
    headers.set("ETag", obj.httpEtag);
  }

  if (request.method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }
  return new Response(obj.body, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (hasRawPathTraversal(request.url)) {
      return htmlResponse(renderBadRequestPage("Path traversal is not allowed."), 400);
    }

    const url = new URL(request.url);
    const pathname = url.pathname;
    const origin = url.origin;

    // 1. Health & Landing & Static root utilities
    if (pathname === "/health" && (request.method === "GET" || request.method === "HEAD")) {
      return jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: SERVICE_VERSION,
      });
    }

    if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
      return htmlResponse(renderLandingPage(), 200, { "Cache-Control": "public, max-age=60" });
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
      if (!(await isAuthorized(request, env))) {
        return jsonResponse(
          {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32001, message: "Unauthorized" },
          },
          401,
        );
      }
      return handleMcpRequest(request, env, origin);
    }

    // 3. Management API (/api/*)
    if (pathname.startsWith("/api/")) {
      if (!(await isAuthorized(request, env))) {
        return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
      }

      try {
        if (pathname === "/api/publish" && request.method === "POST") {
          let body: PublishRequest;
          try {
            body = (await request.json()) as PublishRequest;
          } catch {
            return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
          }
          const result = await publishDemo(env, origin, body);
          return jsonResponse(result, 200);
        }

        if (pathname === "/api/demos" && request.method === "GET") {
          const demos = await listDemos(env, origin);
          return jsonResponse({ ok: true, count: demos.length, demos }, 200);
        }

        const deleteMatch = /^\/api\/demos\/([^/]+)$/.exec(pathname);
        if (deleteMatch && request.method === "DELETE") {
          const slug = decodeURIComponent(deleteMatch[1]);
          const result = await deleteDemo(env, slug);
          return jsonResponse(result, 200);
        }

        return jsonResponse({ ok: false, error: "API route not found" }, 404);
      } catch (err) {
        if (err instanceof ValidationError) {
          return jsonResponse({ ok: false, error: err.message }, err.status);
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
        return handlePublicDemoGet(request, env, slug, subPath);
      }

      return htmlResponse(renderBadRequestPage("Method not allowed"), 405);
    }

    return htmlResponse(renderNotFoundPage(pathname), 404);
  },
};
