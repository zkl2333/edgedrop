import { escapeHtml, SERVICE_NAME, SERVICE_VERSION } from "./utils";

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f7f8fa;
      --card: #ffffff;
      --fg: #14171f;
      --muted: #5c667a;
      --border: #e4e7ee;
      --accent: #2563eb;
      --accent-hover: #1d4ed8;
      --danger-bg: #fef2f2;
      --danger-fg: #b91c1c;
      --danger-border: #fecaca;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0d1017;
        --card: #151a24;
        --fg: #eef1f7;
        --muted: #98a2b3;
        --border: #252d3d;
        --accent: #3b82f6;
        --accent-hover: #2563eb;
        --danger-bg: #2a1417;
        --danger-fg: #fca5a5;
        --danger-border: #7f1d1d;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      line-height: 1.6;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 28px;
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.06);
    }
    .badge {
      display: inline-block;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.04em;
      padding: 2px 9px;
      border-radius: 999px;
      background: rgba(37, 99, 235, 0.12);
      color: var(--accent);
      margin-bottom: 12px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 20px;
      font-weight: 650;
    }
    p {
      margin: 0 0 16px;
      color: var(--muted);
      font-size: 14px;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      padding: 2px 6px;
      border-radius: 6px;
      background: rgba(127, 127, 127, 0.12);
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 16px;
    }
    input[type="password"] {
      width: 100%;
      padding: 11px 13px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      font-size: 15px;
      outline: none;
    }
    input[type="password"]:focus {
      border-color: var(--accent);
    }
    button {
      padding: 11px 16px;
      border: 0;
      border-radius: 10px;
      background: var(--accent);
      color: #fff;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover {
      background: var(--accent-hover);
    }
    .error {
      margin-top: 4px;
      padding: 10px 12px;
      border-radius: 10px;
      font-size: 13px;
      background: var(--danger-bg);
      color: var(--danger-fg);
      border: 1px solid var(--danger-border);
    }
    .meta {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <main class="card">
    ${body}
  </main>
</body>
</html>`;
}

export function renderLandingPage(): string {
  return layout(
    `${SERVICE_NAME} · Static Demo Hosting`,
    `<span class="badge">${SERVICE_NAME}</span>
    <h1>Static Demo &amp; Prototype Host</h1>
    <p>轻量级静态 Demo 托管服务。请通过分享链接访问具体页面（目录列表不对外公开）。</p>
    <p>A lightweight static prototype host powered by Cloudflare Workers &amp; R2. Open a direct demo URL to view.</p>
    <div class="meta">
      <span>Service: <code>${SERVICE_NAME}</code></span>
      <span>v${SERVICE_VERSION}</span>
    </div>`,
  );
}

export function renderNotFoundPage(detail?: string): string {
  return layout(
    "404 · Not Found",
    `<span class="badge">404</span>
    <h1>页面不存在 / Not Found</h1>
    <p>找不到请求的 Demo 或文件，请确认链接是否正确，或联系分享者重新发送。</p>
    ${detail ? `<p><code>${escapeHtml(detail)}</code></p>` : ""}
    <div class="meta">
      <span>${SERVICE_NAME}</span>
      <span>HTTP 404</span>
    </div>`,
  );
}

export function renderExpiredPage(slug: string, expiresAt: string): string {
  return layout(
    "410 · Demo Expired",
    `<span class="badge">410 GONE</span>
    <h1>该演示链接已过期 / Link Expired</h1>
    <p>Demo <code>${escapeHtml(slug)}</code> 已超过有效期，不再对外提供访问。</p>
    <p>Expired at: <code>${escapeHtml(expiresAt)}</code></p>
    <div class="meta">
      <span>${SERVICE_NAME}</span>
      <span>HTTP 410</span>
    </div>`,
  );
}

export function renderBadRequestPage(message: string): string {
  return layout(
    "400 · Bad Request",
    `<span class="badge">400</span>
    <h1>非法请求路径 / Bad Request</h1>
    <p>${escapeHtml(message)}</p>
    <div class="meta">
      <span>${SERVICE_NAME}</span>
      <span>HTTP 400</span>
    </div>`,
  );
}

export function renderUnlockPage(params: {
  slug: string;
  title: string;
  error?: string;
  next?: string;
}): string {
  const safeSlug = escapeHtml(params.slug);
  const safeTitle = escapeHtml(params.title || params.slug);
  const nextInput = params.next
    ? `<input type="hidden" name="next" value="${escapeHtml(params.next)}" />`
    : "";
  const errorBlock = params.error
    ? `<div class="error" role="alert">${escapeHtml(params.error)}</div>`
    : "";

  return layout(
    `需要访问密码 · ${params.title || params.slug}`,
    `<span class="badge">PROTECTED DEMO</span>
    <h1>${safeTitle}</h1>
    <p>该演示页面已启用密码保护，请输入访问密码继续。<br />This demo is password protected. Enter the password to unlock.</p>
    ${errorBlock}
    <form method="POST" action="/${safeSlug}/_unlock">
      ${nextInput}
      <input
        type="password"
        name="password"
        placeholder="请输入访问密码 / Enter password"
        autocomplete="current-password"
        required
        autofocus
      />
      <button type="submit">解锁并访问 / Unlock</button>
    </form>
    <div class="meta">
      <span>Slug: <code>${safeSlug}</code></span>
      <span>${SERVICE_NAME}</span>
    </div>`,
  );
}
