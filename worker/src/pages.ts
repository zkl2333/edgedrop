import { escapeHtml } from "./utils";

const EDGEDROP_MARK_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
  <path d="M2.5 4.4 8 1.6l5.5 2.8v7.2L8 14.4l-5.5-2.8V4.4Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M8 7.6v6.8M2.5 4.4 8 7.6l5.5-3.2" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
</svg>`;

const LOCK_ICON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
</svg>`;

const CLOCK_ICON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="9"/>
  <path d="M12 7v5l3 2"/>
</svg>`;

const COMPASS_ICON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="9"/>
  <path d="m15.5 8.5-2.2 5.2-5.2 2.2 2.2-5.2 5.2-2.2Z"/>
</svg>`;

const ALERT_ICON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="9"/>
  <path d="M12 8v4"/>
  <path d="M12 16h.01"/>
</svg>`;

function layout(params: {
  title: string;
  body: string;
  footerLeft: string;
  script?: string;
}): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(params.title)}</title>
  <script>
    (function () {
      try {
        var stored = localStorage.getItem("edgedrop-theme");
        var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
        var isDark = stored === "dark" || (stored !== "light" && prefersDark);
        document.documentElement.classList.toggle("dark", isDark);
        document.documentElement.style.colorScheme = isDark ? "dark" : "light";
      } catch (e) {}
    })();
  </script>
  <style>
    :root {
      color-scheme: light;
      --bg: #fafafa;
      --card: #ffffff;
      --fg: #09090b;
      --muted: #71717a;
      --muted-bg: #f4f4f5;
      --border: #e4e4e7;
      --primary: #09090b;
      --primary-fg: #fafafa;
      --primary-hover: #27272a;
      --ring: rgba(9, 9, 11, 0.14);
      --danger-bg: #fef2f2;
      --danger-fg: #b91c1c;
      --danger-border: #fecaca;
    }
    html.dark {
      color-scheme: dark;
      --bg: #09090b;
      --card: #111113;
      --fg: #fafafa;
      --muted: #a1a1aa;
      --muted-bg: #18181b;
      --border: #27272a;
      --primary: #fafafa;
      --primary-fg: #09090b;
      --primary-hover: #e4e4e7;
      --ring: rgba(250, 250, 250, 0.18);
      --danger-bg: rgba(127, 29, 29, 0.28);
      --danger-fg: #fca5a5;
      --danger-border: rgba(248, 113, 113, 0.35);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }
    body {
      min-height: 100svh;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: clamp(64px, 16svh, 152px) 20px 48px;
    }
    .shell {
      width: 100%;
      max-width: 380px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 20px;
      color: var(--fg);
      text-decoration: none;
      font-size: 14px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    .brand-mark {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      background: var(--primary);
      color: var(--primary-fg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .card {
      width: 100%;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 24px;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
    }
    .icon-box {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--muted-bg);
      color: var(--fg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 16px;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 17px;
      font-weight: 600;
      letter-spacing: -0.015em;
      line-height: 1.35;
    }
    p {
      margin: 0;
      color: var(--muted);
      font-size: 13.5px;
      line-height: 1.6;
    }
    .detail-box {
      margin-top: 14px;
      padding: 9px 12px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--muted-bg);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      color: var(--fg);
      word-break: break-all;
    }
    form {
      margin-top: 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .field {
      position: relative;
      display: flex;
      align-items: center;
    }
    input[type="password"],
    input[type="text"] {
      width: 100%;
      height: 40px;
      padding: 0 40px 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      font-size: 14px;
      font-family: inherit;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    input[type="password"]:focus,
    input[type="text"]:focus {
      border-color: var(--fg);
      box-shadow: 0 0 0 3px var(--ring);
    }
    .eye-btn {
      position: absolute;
      right: 6px;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 7px;
      background: transparent;
      color: var(--muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      transition: color 0.15s ease, background 0.15s ease;
    }
    .eye-btn:hover {
      color: var(--fg);
      background: var(--muted-bg);
    }
    .submit-btn,
    .action-link {
      height: 40px;
      padding: 0 16px;
      border-radius: 10px;
      border: 1px solid transparent;
      background: var(--primary);
      color: var(--primary-fg);
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s ease, opacity 0.15s ease;
    }
    .submit-btn:hover,
    .action-link:hover {
      background: var(--primary-hover);
    }
    .action-wrap {
      margin-top: 20px;
    }
    .error {
      margin-top: 14px;
      padding: 9px 12px;
      border-radius: 9px;
      font-size: 12.5px;
      line-height: 1.5;
      background: var(--danger-bg);
      color: var(--danger-fg);
      border: 1px solid var(--danger-border);
    }
    .foot {
      margin-top: 14px;
      padding: 0 4px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 12px;
      color: var(--muted);
    }
    .foot-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .foot a {
      color: var(--muted);
      text-decoration: none;
      flex-shrink: 0;
      transition: color 0.15s ease;
    }
    .foot a:hover {
      color: var(--fg);
    }
  </style>
</head>
<body>
  <div class="shell">
    <a class="brand" href="/">
      <span class="brand-mark">${EDGEDROP_MARK_SVG}</span>
      <span>EdgeDrop</span>
    </a>
    <main class="card">
      ${params.body}
    </main>
    <div class="foot">
      <span class="foot-mono">${params.footerLeft}</span>
      <a href="/">返回首页</a>
    </div>
  </div>
  ${params.script ? `<script>${params.script}</script>` : ""}
</body>
</html>`;
}

export function renderNotFoundPage(detail?: string): string {
  return layout({
    title: "404 · EdgeDrop",
    footerLeft: "HTTP 404",
    body: `<div class="icon-box">${COMPASS_ICON_SVG}</div>
      <h1>页面不存在</h1>
      <p>找不到请求的链接或文件，可能已被作者删除或链接拼写有误。</p>
      ${detail ? `<div class="detail-box">${escapeHtml(detail)}</div>` : ""}
      <div class="action-wrap">
        <a class="action-link" href="/">回到 EdgeDrop</a>
      </div>`,
  });
}

export function renderExpiredPage(slug: string, expiresAt: string): string {
  return layout({
    title: "链接已过期 · EdgeDrop",
    footerLeft: `/${escapeHtml(slug)}/ · 410`,
    body: `<div class="icon-box">${CLOCK_ICON_SVG}</div>
      <h1>该链接已过期</h1>
      <p>当前页面已超过保留期限并停止访问，存储对象将由定时任务自动清除。</p>
      <div class="detail-box">${escapeHtml(expiresAt)}</div>
      <div class="action-wrap">
        <a class="action-link" href="/">回到 EdgeDrop</a>
      </div>`,
  });
}

export function renderBadRequestPage(message: string): string {
  return layout({
    title: "请求无效 · EdgeDrop",
    footerLeft: "HTTP 400",
    body: `<div class="icon-box">${ALERT_ICON_SVG}</div>
      <h1>请求路径无效</h1>
      <p>${escapeHtml(message)}</p>
      <div class="action-wrap">
        <a class="action-link" href="/">回到 EdgeDrop</a>
      </div>`,
  });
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

  const unlockScript = `(function(){
    var inp = document.getElementById("pw");
    var btn = document.getElementById("togglePw");
    if (inp && typeof inp.focus === "function") {
      try { inp.focus({ preventScroll: true }); } catch (e) {}
    }
    if (inp && btn) {
      var eyeOpen = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>';
      var eyeOff = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>';
      btn.addEventListener("click", function () {
        var showing = inp.type === "text";
        inp.type = showing ? "password" : "text";
        btn.setAttribute("aria-label", showing ? "显示密码" : "隐藏密码");
        btn.innerHTML = showing ? eyeOpen : eyeOff;
        try { inp.focus({ preventScroll: true }); } catch (e) {}
      });
    }
  })();`;

  return layout({
    title: `${params.title || params.slug} · EdgeDrop`,
    footerLeft: `/${safeSlug}/`,
    script: unlockScript,
    body: `<div class="icon-box">${LOCK_ICON_SVG}</div>
      <h1>${safeTitle}</h1>
      <p>此页面已开启密码保护，验证后即可继续查看。</p>
      ${errorBlock}
      <form method="POST" action="/${safeSlug}/_unlock">
        ${nextInput}
        <div class="field">
          <input
            id="pw"
            type="password"
            name="password"
            placeholder="输入访问密码"
            autocomplete="current-password"
            required
          />
          <button id="togglePw" class="eye-btn" type="button" aria-label="显示密码">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>
        <button class="submit-btn" type="submit">解锁并访问</button>
      </form>`,
  });
}
