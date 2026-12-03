import { buildCopyForAiPrompt } from "./llms";
import type { PublicUploadSummary, TtlPolicySummary, UploadLimits } from "./types";
import { escapeHtml, formatBytes, SERVICE_NAME, SERVICE_VERSION } from "./utils";

export function renderHomePage(
  origin: string,
  limits: UploadLimits,
  ttlPolicy: TtlPolicySummary,
  publicUpload: PublicUploadSummary,
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const safeOrigin = escapeHtml(cleanOrigin);
  const safeLlmsUrl = escapeHtml(`${cleanOrigin}/llms.txt`);
  const safeMcpUrl = escapeHtml(`${cleanOrigin}/mcp`);
  const isAnon = publicUpload.mode === "anonymous";
  const aiPrompt = buildCopyForAiPrompt(cleanOrigin, publicUpload);
  const safeAiPrompt = escapeHtml(aiPrompt);

  const allowText = ttlPolicy.allowPermanent ? "允许永久" : "禁止永久";
  const ttlSummary = `默认 ${ttlPolicy.defaultTtl} · ${allowText} · 最长 ${ttlPolicy.maxTtl}`;
  const pinnedNote =
    ttlPolicy.pinnedSlugsCount > 0 ? ` · 白名单永久项 ${ttlPolicy.pinnedSlugsCount} 个` : "";
  const safeTtlSummary = escapeHtml(ttlSummary);
  const safeTtlFull = escapeHtml(`${ttlSummary}${pinnedNote}`);

  const maxFileText = formatBytes(limits.maxFileBytes);
  const maxDemoText = formatBytes(limits.maxDemoBytes);
  const anonMaxFileText = formatBytes(publicUpload.maxFileBytes);
  const anonMaxDemoText = formatBytes(publicUpload.maxDemoBytes);
  const anonRateText =
    publicUpload.rateLimitPerHour > 0 ? `${publicUpload.rateLimitPerHour} 次/小时/IP` : "未开启限频";
  const anonQuotaLine = `${publicUpload.maxTtl} 自动过期 · 单 Demo ≤ ${anonMaxDemoText} · 单文件 ≤ ${anonMaxFileText} · ≤ ${publicUpload.maxFiles} 文件 · ${anonRateText}`;
  const safeAnonQuotaLine = escapeHtml(anonQuotaLine);
  const safeLimitsSummary = escapeHtml(
    isAnon
      ? `匿名模式：${anonQuotaLine} ｜ 管理员：单 Demo ≤ ${maxDemoText} · ${ttlSummary}`
      : `单文件 ≤ ${maxFileText} · 单 Demo ≤ ${maxDemoText} · 最多 ${limits.maxFiles} 文件`,
  );

  const anonMcpConfigObj: Record<string, unknown> = {
    type: "http",
    url: `${cleanOrigin}/mcp`,
  };
  if (publicUpload.requiresPasscode) {
    anonMcpConfigObj.headers = { "X-Passcode": "<PASSCODE>" };
  }
  const anonMcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "demo-share": anonMcpConfigObj,
      },
    },
    null,
    2,
  );
  const safeAnonMcpSnippet = escapeHtml(anonMcpSnippet);

  const adminMcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "demo-share": {
          type: "http",
          url: `${cleanOrigin}/mcp`,
          headers: {
            Authorization: "Bearer <YOUR_API_TOKEN>",
          },
        },
      },
    },
    null,
    2,
  );
  const safeAdminMcpSnippet = escapeHtml(adminMcpSnippet);

  const anonCurlSnippet = `curl -sS -X POST ${cleanOrigin}/api/publish \\
  -H "Content-Type: application/json" \\${
    publicUpload.requiresPasscode ? `\n  -H "X-Passcode: <PASSCODE>" \\` : ""
  }
  -d '{"title":"Quick Demo","files":[{"path":"index.html","content":"<h1>Hello demo-share</h1>"}]}'`;
  const safeAnonCurlSnippet = escapeHtml(anonCurlSnippet);

  const anonCliSnippet = `# 免 Token 零配置直接发布（editToken 自动保存到 ~/.config/demo-share/edit-tokens.json）
demo-share ./prototype.html --url ${cleanOrigin}${publicUpload.requiresPasscode ? " --passcode <PASSCODE>" : ""}

# 复用返回的随机 slug 原地更新，或删除（自动附带已保存的 editToken）
demo-share ./prototype.html --url ${cleanOrigin} --slug <returned-slug>
demo-share delete <returned-slug> --url ${cleanOrigin}`;
  const safeAnonCliSnippet = escapeHtml(anonCliSnippet);

  const safeCurlNegotiation = escapeHtml(`curl -H "Accept: text/markdown" ${cleanOrigin}/`);

  const modePillHtml = isAnon
    ? `<span class="policy-pill" title="已开启免 Token 匿名发布">${escapeHtml(
        publicUpload.requiresPasscode
          ? `暗号匿名发布 · ${publicUpload.maxTtl} / ${anonMaxDemoText}`
          : `免 Token 即刻试用 · ${publicUpload.maxTtl} / ${anonMaxDemoText}`,
      )}</span>`
    : `<span class="policy-pill" title="当前实例 TTL 策略">私有模式 · TTL: ${safeTtlSummary}</span>`;

  const quickTrySectionHtml = isAnon
    ? `    <!-- Zero-Config Anonymous Try-Out -->
    <section class="section" aria-labelledby="anonQuickTitle">
      <div class="section-head">
        <h2 id="anonQuickTitle">零配置免 Token 即刻体验${publicUpload.requiresPasscode ? "（需暗号）" : ""}</h2>
        <p class="section-sub">${safeAnonQuotaLine}</p>
      </div>

      <div class="grid-2">
        <article class="card">
          <div class="card-head">
            <div class="card-title-row">
              <span class="badge badge-brand">免鉴权 MCP</span>
              <h3>无需 <code>Authorization</code> 头直连</h3>
            </div>
            <span class="badge">Zero Config</span>
          </div>
          <p>
            把下面配置填进任意支持 HTTP MCP 的客户端即可直接调用 <code>publish_html</code> / <code>publish_files</code>，创建时自动分配随机短链并返回一次性 <code>editToken</code>（仅用于原地更新或删除该条 Demo）。
          </p>
          <div class="code-wrap">
            <div class="code-bar">
              <span>json · 免 Token Remote MCP 配置</span>
              <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-anon-mcp">复制</button>
            </div>
            <pre id="code-anon-mcp">${safeAnonMcpSnippet}</pre>
          </div>
        </article>

        <article class="card">
          <div class="card-head">
            <div class="card-title-row">
              <span class="badge badge-brand">免 Token curl / CLI</span>
              <h3>一条命令秒出 24h 体验链</h3>
            </div>
            <span class="badge">Scoped editToken</span>
          </div>
          <p>
            无需配置 <code>API_TOKEN</code> 也能直连发布；服务端强制随机 8 位 slug、写前拦截超额与越权覆盖，且匿名访问绝不开放列表接口。
          </p>
          <div class="code-wrap">
            <div class="code-bar">
              <span>bash · 免 Token HTTP API (curl)</span>
              <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-anon-curl">复制</button>
            </div>
            <pre id="code-anon-curl">${safeAnonCurlSnippet}</pre>
          </div>
          <div class="code-wrap">
            <div class="code-bar">
              <span>bash · 免 Token 本地 CLI</span>
              <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-anon-cli">复制</button>
            </div>
            <pre id="code-anon-cli">${safeAnonCliSnippet}</pre>
          </div>
        </article>
      </div>

      <div class="callout callout-brand">
        安全隔离：匿名发布强制随机 slug，返回的一次性 <code>editToken</code> 仅在 R2 存加盐 SHA-256 哈希；凭 <code>editToken</code> 仅可更新/删除自己的单条 Demo，无法覆盖管理员或他人页面，也无法调用 <code>GET /api/demos</code> 或 <code>list_demos</code>。
      </div>
    </section>
`
    : "";

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="description" content="demo-share — Self-hosted AI HTML demo &amp; static artifact publisher on Cloudflare Workers + R2 (CLI, Agent Skill, REST API, Remote MCP)." />
  <link rel="alternate" type="text/markdown" title="LLMs Guide" href="/llms.txt" />
  <title>${escapeHtml(SERVICE_NAME)} — Human &amp; AI Guide</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #fafafa;
      --bg-elevated: #ffffff;
      --bg-subtle: #f4f4f5;
      --bg-code: #f4f4f5;
      --bg-topbar: rgba(250, 250, 250, 0.84);
      --fg: #09090b;
      --fg-secondary: #3f3f46;
      --muted: #71717a;
      --border: #e4e4e7;
      --border-strong: #d4d4d8;
      --accent: #18181b;
      --accent-fg: #fafafa;
      --accent-hover: #27272a;
      --brand: #2563eb;
      --brand-soft: rgba(37, 99, 235, 0.1);
      --ok: #16a34a;
      --ok-soft: rgba(22, 163, 74, 0.12);
      --shadow-sm: 0 1px 2px rgba(9, 9, 11, 0.04);
      --shadow-md: 0 8px 24px -8px rgba(9, 9, 11, 0.08);
      --radius-sm: 8px;
      --radius-md: 12px;
      --radius-lg: 16px;
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    }

    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #09090b;
        --bg-elevated: #111114;
        --bg-subtle: #18181b;
        --bg-code: #141418;
        --bg-topbar: rgba(9, 9, 11, 0.82);
        --fg: #fafafa;
        --fg-secondary: #d4d4d8;
        --muted: #a1a1aa;
        --border: #27272a;
        --border-strong: #3f3f46;
        --accent: #fafafa;
        --accent-fg: #09090b;
        --accent-hover: #e4e4e7;
        --brand: #60a5fa;
        --brand-soft: rgba(96, 165, 250, 0.14);
        --ok: #4ade80;
        --ok-soft: rgba(74, 222, 128, 0.14);
        --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
        --shadow-md: 0 12px 28px -10px rgba(0, 0, 0, 0.55);
      }
    }

    :root[data-theme="dark"] {
      --bg: #09090b;
      --bg-elevated: #111114;
      --bg-subtle: #18181b;
      --bg-code: #141418;
      --bg-topbar: rgba(9, 9, 11, 0.82);
      --fg: #fafafa;
      --fg-secondary: #d4d4d8;
      --muted: #a1a1aa;
      --border: #27272a;
      --border-strong: #3f3f46;
      --accent: #fafafa;
      --accent-fg: #09090b;
      --accent-hover: #e4e4e7;
      --brand: #60a5fa;
      --brand-soft: rgba(96, 165, 250, 0.14);
      --ok: #4ade80;
      --ok-soft: rgba(74, 222, 128, 0.14);
      --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
      --shadow-md: 0 12px 28px -10px rgba(0, 0, 0, 0.55);
    }

    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }

    body {
      margin: 0;
      min-height: 100vh;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--font-sans);
      font-size: 14.5px;
      line-height: 1.65;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }

    a { color: inherit; text-decoration: none; }

    code {
      font-family: var(--font-mono);
      font-size: 0.86em;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      padding: 1px 6px;
      border-radius: 5px;
    }

    pre code {
      background: none;
      border: none;
      padding: 0;
      font-size: inherit;
    }

    /* Topbar */
    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--bg-topbar);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }

    .topbar-inner {
      max-width: 1040px;
      margin: 0 auto;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      min-width: 0;
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      font-size: 15px;
      letter-spacing: -0.02em;
    }

    .brand-mark {
      width: 24px;
      height: 24px;
      border-radius: 7px;
      background: var(--accent);
      color: var(--accent-fg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .health-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg-elevated);
      color: var(--muted);
      font-family: var(--font-mono);
      font-size: 11.5px;
      cursor: pointer;
      transition: border-color 0.15s ease, color 0.15s ease;
    }

    .health-pill:hover {
      border-color: var(--border-strong);
      color: var(--fg);
    }

    .health-pill[data-state="online"] {
      border-color: transparent;
      background: var(--ok-soft);
      color: var(--ok);
    }

    .health-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
      flex-shrink: 0;
    }

    .policy-pill {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--brand-soft);
      color: var(--brand);
      font-family: var(--font-mono);
      font-size: 11.5px;
      white-space: nowrap;
    }

    .nav-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Buttons */
    .btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border: 1px solid var(--border);
      background: var(--bg-elevated);
      color: var(--fg);
      padding: 7px 13px;
      border-radius: 9px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
    }

    .btn:hover {
      border-color: var(--border-strong);
      background: var(--bg-subtle);
    }

    .btn:active { transform: translateY(1px); }

    .btn-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-fg);
    }

    .btn-primary:hover {
      background: var(--accent-hover);
      border-color: var(--accent-hover);
    }

    .btn-icon {
      padding: 7px;
      width: 34px;
      height: 34px;
    }

    .btn-sm {
      padding: 4px 10px;
      font-size: 12px;
      border-radius: 7px;
    }

    /* Layout */
    .container {
      max-width: 1040px;
      margin: 0 auto;
      padding: 32px 20px 68px;
    }

    /* Hero */
    .hero {
      background: var(--bg-elevated);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: 30px;
      box-shadow: var(--shadow-md);
      margin-bottom: 22px;
    }

    .eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--brand-soft);
      color: var(--brand);
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 14px;
    }

    .hero h1 {
      margin: 0 0 12px;
      font-size: clamp(24px, 3.8vw, 34px);
      line-height: 1.2;
      letter-spacing: -0.03em;
    }

    .hero-lead {
      margin: 0;
      color: var(--muted);
      font-size: 15px;
      max-width: 68ch;
    }

    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      margin-top: 20px;
    }

    .hero-metrics {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-top: 24px;
      padding-top: 18px;
      border-top: 1px solid var(--border);
    }

    .metric {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .metric-val {
      font-weight: 700;
      font-size: 14.5px;
      letter-spacing: -0.01em;
    }

    .metric-label {
      font-size: 12px;
      color: var(--muted);
    }

    /* llms.txt Highlight Card */
    .llms-card {
      background: var(--bg-elevated);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: 22px 24px;
      box-shadow: var(--shadow-sm);
      margin-bottom: 30px;
    }

    .llms-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }

    .llms-head h2 {
      margin: 0;
      font-size: 16.5px;
      letter-spacing: -0.02em;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .llms-desc {
      margin: 0 0 12px;
      font-size: 13.5px;
      color: var(--muted);
    }

    .prompt-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg-code);
      font-family: var(--font-sans);
      font-size: 13.5px;
      line-height: 1.55;
      color: var(--fg);
      flex-wrap: wrap;
    }

    .prompt-text {
      flex: 1 1 320px;
      word-break: break-word;
    }

    .llms-meta {
      margin-top: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 12.5px;
      color: var(--muted);
    }

    .llms-preview-wrap {
      margin-top: 12px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--bg-code);
      overflow: hidden;
    }

    .llms-preview-wrap[hidden] {
      display: none;
    }

    #llmsPreviewBody {
      max-height: 360px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }

    /* Sections */
    .section {
      margin-bottom: 32px;
    }

    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }

    .section-head h2 {
      margin: 0;
      font-size: 18.5px;
      letter-spacing: -0.02em;
    }

    .section-sub {
      margin: 0;
      font-size: 13px;
      color: var(--muted);
    }

    /* Cards & Grids */
    .stack {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }

    .card {
      background: var(--bg-elevated);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 20px;
      box-shadow: var(--shadow-sm);
    }

    .card-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }

    .card-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .card h3 {
      margin: 0;
      font-size: 15.5px;
      font-weight: 650;
      letter-spacing: -0.01em;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 6px;
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      background: var(--bg-subtle);
      color: var(--fg-secondary);
      border: 1px solid var(--border);
    }

    .badge-brand {
      background: var(--brand-soft);
      color: var(--brand);
      border-color: transparent;
    }

    .card p {
      margin: 0;
      color: var(--muted);
      font-size: 13.5px;
    }

    /* Code blocks */
    .code-wrap {
      position: relative;
      margin-top: 12px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--bg-code);
      overflow: hidden;
    }

    .code-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 12px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-subtle);
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--muted);
    }

    pre {
      margin: 0;
      padding: 13px 14px;
      overflow-x: auto;
      font-family: var(--font-mono);
      font-size: 12.5px;
      line-height: 1.6;
      color: var(--fg);
      tab-size: 2;
    }

    /* MCP tools grid */
    .tool-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      margin-top: 14px;
    }

    .tool-item {
      padding: 10px 12px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
    }

    .tool-name {
      font-family: var(--font-mono);
      font-size: 12.5px;
      font-weight: 600;
      color: var(--fg);
    }

    .tool-desc {
      margin-top: 3px;
      font-size: 12.5px;
      color: var(--muted);
    }

    /* Deploy steps */
    .step-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: var(--accent);
      color: var(--accent-fg);
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 700;
      margin-bottom: 10px;
    }

    .callout {
      margin-top: 12px;
      padding: 10px 13px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      font-size: 12.5px;
      color: var(--fg-secondary);
    }

    .callout-brand {
      border-color: transparent;
      background: var(--brand-soft);
      color: var(--brand);
      font-family: var(--font-mono);
    }

    /* Footer */
    footer {
      margin-top: 36px;
      padding-top: 18px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 12.5px;
      color: var(--muted);
    }

    footer a {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    /* Toast */
    .toast {
      position: fixed;
      left: 50%;
      bottom: 24px;
      transform: translateX(-50%) translateY(16px);
      background: var(--accent);
      color: var(--accent-fg);
      padding: 9px 16px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      box-shadow: var(--shadow-md);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
      z-index: 60;
    }

    .toast.show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }

    @media (max-width: 780px) {
      .topbar-inner { padding: 10px 14px; }
      .container { padding: 20px 14px 52px; }
      .hero { padding: 22px 18px; }
      .llms-card { padding: 18px; }
      .hero-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .grid-2, .grid-3, .tool-grid { grid-template-columns: 1fr; }
      .nav-actions { width: 100%; justify-content: flex-end; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand-group">
        <a class="brand" href="/">
          <span class="brand-mark" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M2.5 4.2L8 1.5l5.5 2.7v7.6L8 14.5l-5.5-2.7V4.2Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
              <path d="M8 7.6v6.9M2.5 4.2L8 7.6l5.5-3.4" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
            </svg>
          </span>
          <span>${escapeHtml(SERVICE_NAME)}</span>
        </a>
        <button class="health-pill" id="healthPill" type="button" data-state="checking" title="点击重新检测 /health">
          <span class="health-dot" aria-hidden="true"></span>
          <span id="healthText">Checking /health…</span>
        </button>
        ${modePillHtml}
      </div>

      <div class="nav-actions">
        <a class="btn" href="/llms.txt">
          <span>/llms.txt</span>
        </a>

        <button class="btn btn-primary copy-ai-btn" type="button">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="5.2" y="2.2" width="8.6" height="9.6" rx="1.6" stroke="currentColor" stroke-width="1.5"/>
            <path d="M3.2 5.4H2.8A1.3 1.3 0 0 0 1.5 6.7v6.5a1.3 1.3 0 0 0 1.3 1.3h6.4a1.3 1.3 0 0 0 1.3-1.3v-.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <span>复制给 AI</span>
        </button>

        <button class="btn btn-icon" id="themeBtn" type="button" title="切换明暗主题 / Toggle theme" aria-label="切换明暗主题">
          <svg id="themeIcon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="3.2" stroke="currentColor" stroke-width="1.5"/>
            <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </div>
  </header>

  <main class="container">
    <!-- Hero -->
    <section class="hero">
      <div class="eyebrow">Cloudflare Workers + R2 · v${escapeHtml(SERVICE_VERSION)} · Zero External CDN</div>
      <h1>几秒钟，把 AI 生成的 HTML / 静态原型变成可分享链接</h1>
      <p class="hero-lead">
        基于你自己的 <strong>Cloudflare 域名 + R2</strong>，用一条 CLI 命令、一个 Agent Skill 或一次 Remote MCP 调用，把单文件 HTML 或多文件构建目录发布为干净的 HTTPS 链接。无需建仓、无需 CI，支持原地热更新、密码门禁与到期自毁（本首页不公开任何已发布 Demo 列表）。
      </p>

      <div class="hero-actions">
        <button class="btn btn-primary copy-ai-btn" type="button">
          复制给 AI / Copy for AI
        </button>
        <a class="btn" href="/llms.txt">
          打开 /llms.txt ↗
        </a>
        <a class="btn" href="https://github.com/zkl2333/demo-share" target="_blank" rel="noopener noreferrer">
          GitHub 仓库 ↗
        </a>
      </div>

      <div class="hero-metrics">
        <div class="metric">
          <span class="metric-val">${isAnon ? "免 Token 即刻体验" : "私有 Token 模式"}</span>
          <span class="metric-label">${
            isAnon
              ? escapeHtml(`匿名 ${publicUpload.maxTtl} · ≤ ${anonMaxDemoText} · 独立 editToken`)
              : "所有发布与管理接口均需 API_TOKEN"
          }</span>
        </div>
        <div class="metric">
          <span class="metric-val">$0 起步</span>
          <span class="metric-label">Cloudflare 免费额度即可运行</span>
        </div>
        <div class="metric">
          <span class="metric-val">管理员 ${escapeHtml(ttlPolicy.defaultTtl)} · ${escapeHtml(allowText)}</span>
          <span class="metric-label">最长 ${escapeHtml(ttlPolicy.maxTtl)}（支持自定义 slug）</span>
        </div>
        <div class="metric">
          <span class="metric-val">管理员 ≤ ${escapeHtml(maxDemoText)}</span>
          <span class="metric-label">单文件 ≤ ${escapeHtml(maxFileText)} · ≤ ${limits.maxFiles} 文件</span>
        </div>
      </div>
    </section>

${quickTrySectionHtml}    <!-- /llms.txt Entry Card -->
    <section class="llms-card" aria-labelledby="llmsTitle">
      <div class="llms-head">
        <h2 id="llmsTitle">
          <span class="badge badge-brand">For AI Agents</span>
          <span>发一句链接，让任意 AI 自动读懂并接入</span>
        </h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" id="toggleLlmsPreviewBtn" type="button">预览 /llms.txt</button>
          <a class="btn btn-sm" href="/llms.txt" target="_blank" rel="noopener noreferrer">新标签打开 ↗</a>
        </div>
      </div>
      <p class="llms-desc">
        本实例原生提供 <code><a href="/llms.txt">${safeLlmsUrl}</a></code>（已动态注入当前域名、限额与 TTL 策略）。点「复制给 AI」只需粘贴下面这一句，不用往对话框塞几千字长文：
      </p>
      <div class="prompt-box">
        <span class="prompt-text" id="aiShortPrompt">${safeAiPrompt}</span>
        <button class="btn btn-sm btn-primary copy-ai-btn" type="button">复制提示词</button>
      </div>
      <div class="llms-meta">
        <span>支持内容协商：<code>${safeCurlNegotiation}</code></span>
        <span>机器发现：<code>&lt;link rel="alternate" type="text/markdown" href="/llms.txt"&gt;</code></span>
      </div>
      <div class="llms-preview-wrap" id="llmsPreviewWrap" hidden>
        <div class="code-bar">
          <span>GET /llms.txt · text/markdown; charset=utf-8</span>
          <span id="llmsPreviewMeta">点击上方按钮加载</span>
        </div>
        <pre id="llmsPreviewBody"></pre>
      </div>
    </section>

    <!-- 3 Ways to Use -->
    <section class="section">
      <div class="section-head">
        <h2>3 种上手方式</h2>
        <p class="section-sub">本地终端、Agent Skill、Remote MCP 按需选择，共用同一套实例与凭据</p>
      </div>

      <div class="stack">
        <!-- 1. CLI -->
        <article class="card">
          <div class="card-head">
            <div class="card-title-row">
              <span class="badge badge-brand">01 · CLI</span>
              <h3>本地零依赖命令行（Node.js &gt;= 20）</h3>
            </div>
            <span class="badge">~/.config/demo-share/config.json</span>
          </div>
          <p>
            支持单文件 HTML 与多文件静态目录递归上传（自动忽略 <code>.git</code> / <code>node_modules</code> / <code>.DS_Store</code> 并处理二进制资源）；复用 <code>--slug</code> 原地覆盖更新，不换链接。
          </p>
          <div class="code-wrap">
            <div class="code-bar">
              <span>bash · CLI 常用命令</span>
              <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-cli">复制</button>
            </div>
            <pre id="code-cli"># 发布单个 HTML（自动生成随机 slug，非 index.html 自动映射为 index.html）
demo-share ./prototype.html --title "交互原型"

# 指定 slug 发布，或再次执行原地热更新同一链接
demo-share ./prototype.html --slug my-proto --title "交互原型 v2"

# 发布多文件构建目录 + 指定入口
demo-share ./dist --slug dashboard-v1 --entry index.html

# 密码门禁与有效期设置（s / m / h / d / never）
demo-share ./preview.html --slug client-review --password "passphrase" --ttl 7d
demo-share ./preview.html --slug client-review --clear-password

# 本地慢 CDN 体检 · 列出 · 删除
demo-share check ./dist
demo-share list
demo-share delete my-proto</pre>
          </div>
        </article>

        <!-- 2. Agent Skill -->
        <article class="card">
          <div class="card-head">
            <div class="card-title-row">
              <span class="badge badge-brand">02 · Agent Skill</span>
              <h3>一行安装，让 Coding Agent 自动学会发布</h3>
            </div>
            <span class="badge">Claude · Cursor · Codex · Antigravity</span>
          </div>
          <p>
            全局安装内置的 <code>demo-share</code> Skill 后，当你说「把这个原型发个链接给我」时，Agent 会自动体检海外慢 CDN，再调用本机 CLI 完成发布或原地更新。
          </p>
          <div class="code-wrap">
            <div class="code-bar">
              <span>bash · 安装全局 Agent Skill</span>
              <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-skill">复制</button>
            </div>
            <pre id="code-skill">npx skills add zkl2333/demo-share --skill demo-share -g</pre>
          </div>
        </article>

        <!-- 3. Remote MCP -->
        <article class="card">
          <div class="card-head">
            <div class="card-title-row">
              <span class="badge badge-brand">03 · Remote MCP</span>
              <h3>直连 <code>${safeMcpUrl}</code></h3>
            </div>
            <span class="badge">Streamable HTTP · JSON-RPC 2.0</span>
          </div>
          <p>
            ${
              isAnon
                ? `无需安装本地 CLI：Worker 原生暴露标准 Streamable HTTP MCP 端点。<strong>免 Token 即可直接匿名发布</strong>（24h / ${escapeHtml(anonMaxDemoText)} / 返回单条 <code>editToken</code>），填入管理员 <code>API_TOKEN</code> 可解锁 ${escapeHtml(ttlPolicy.defaultTtl)} 有效期、${escapeHtml(maxDemoText)} 配额、自定义 slug 与 <code>list_demos</code>。`
                : `无需安装本地 CLI：Worker 原生暴露标准 Streamable HTTP MCP 端点，填入你的管理员 <code>API_TOKEN</code> 即可让任何支持 HTTP MCP 的客户端直接发布与管理 Demo。`
            }
          </p>
          <div class="code-wrap">
            <div class="code-bar">
              <span>${isAnon ? "json · 免 Token 匿名直连配置" : "json · MCP 客户端配置片段（需管理员 Token）"}</span>
              <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-mcp">复制</button>
            </div>
            <pre id="code-mcp">${isAnon ? safeAnonMcpSnippet : safeAdminMcpSnippet}</pre>
          </div>${
            isAnon
              ? `
          <div class="code-wrap">
            <div class="code-bar">
              <span>json · 管理员完整权限配置（30d / ${escapeHtml(maxDemoText)} / 自定义 slug / 列表）</span>
              <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-mcp-admin">复制</button>
            </div>
            <pre id="code-mcp-admin">${safeAdminMcpSnippet}</pre>
          </div>`
              : ""
          }

          <div class="tool-grid">
            <div class="tool-item">
              <div class="tool-name">publish_html</div>
              <div class="tool-desc">直接把完整 HTML 字符串发布为 <code>index.html</code>（支持 slug / title / ttl / password / editToken / passcode）。</div>
            </div>
            <div class="tool-item">
              <div class="tool-name">publish_files</div>
              <div class="tool-desc">批量发布多文件静态资源（支持 <code>utf8</code> / <code>base64</code>、自定义 <code>entry</code> 与 <code>editToken</code> 原地更新）。</div>
            </div>
            <div class="tool-item">
              <div class="tool-name">list_demos</div>
              <div class="tool-desc">按最近更新时间倒序列出所有已发布 Demo（仅限管理员 <code>API_TOKEN</code>，匿名模式禁用）。</div>
            </div>
            <div class="tool-item">
              <div class="tool-name">delete_demo</div>
              <div class="tool-desc">按 <code>slug</code> 彻底删除指定 Demo 及 R2 关联对象（匿名模式凭对应 <code>editToken</code> 删除单条）。</div>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- Practical Flags -->
    <section class="section">
      <div class="section-head">
        <h2>参数速懂 &amp; 当前实例策略</h2>
        <p class="section-sub">${safeLimitsSummary}</p>
      </div>

      <div class="grid-2">
        <article class="card">
          <div class="card-title-row" style="margin-bottom:8px;">
            <span class="badge">--slug &lt;name&gt;</span>
            <h3>原地热更新，链接不变</h3>
          </div>
          <p>
            再次传入相同 <code>--slug</code> 即可覆盖更新，自动清理已移除的旧文件并主动失效边缘缓存，保留原创建时间与已有密码（除非显式修改或清除）。
          </p>
        </article>

        <article class="card">
          <div class="card-title-row" style="margin-bottom:8px;">
            <span class="badge">--password &lt;pw&gt;</span>
            <h3>单页密码门禁</h3>
          </div>
          <p>
            密码以加盐 SHA-256 存储，访客通过 <code>POST /:slug/_unlock</code> 解锁后签发绑定当前 slug 与密码哈希的 HMAC-SHA256 <code>HttpOnly</code> Cookie；可用 <code>--clear-password</code> 解除。
          </p>
        </article>

        <article class="card">
          <div class="card-title-row" style="margin-bottom:8px;">
            <span class="badge">--ttl &lt;duration&gt;</span>
            <h3>默认定时 + 到期自动 410 回收</h3>
          </div>
          <p>
            支持 <code>30m</code> / <code>24h</code> / <code>7d</code> / <code>30d</code> / <code>never</code>。到期后返回 <code>HTTP 410 Gone</code>，并由每日 Cron 物理清理 R2 对象。
          </p>
          <div class="callout callout-brand">
            当前实例策略：${safeTtlFull}
          </div>
        </article>

        <article class="card">
          <div class="card-title-row" style="margin-bottom:8px;">
            <span class="badge">demo-share check</span>
            <h3>海外慢 CDN 预检</h3>
          </div>
          <p>
            本地零网络扫描 HTML 是否误引海外慢 CDN（Google Fonts / Tailwind Play CDN / unpkg / ajax.googleapis），避免国内或微信打开白屏卡顿；上传时服务端也会返回非阻塞提醒。
          </p>
        </article>
      </div>
    </section>

    <!-- 3-Minute Self-Host -->
    <section class="section">
      <div class="section-head">
        <h2>3 分钟自建部署到自己的 Cloudflare</h2>
        <p class="section-sub">前置条件：Node.js &gt;= 20、Cloudflare 账号（已开 R2 + 托管域名）与 <code>wrangler login</code></p>
      </div>

      <div class="grid-3">
        <article class="card">
          <div class="step-num">1</div>
          <h3 style="margin-bottom:6px;">克隆开源仓库</h3>
          <p>拉取 <code>zkl2333/demo-share</code> 到本地，Worker 与 CLI 零运行时依赖，结构清晰透明。</p>
        </article>
        <article class="card">
          <div class="step-num">2</div>
          <h3 style="margin-bottom:6px;">运行交互式初始化</h3>
          <p><code>npm run setup</code> 自动生成配置、建 R2 桶、写入安全 <code>API_TOKEN</code> 并部署 Worker，同时可一键装好 CLI 与 Skill。</p>
        </article>
        <article class="card">
          <div class="step-num">3</div>
          <h3 style="margin-bottom:6px;">发布第一个 Demo</h3>
          <p>部署完成即自带本首页与 <code>/llms.txt</code>；用自带轻量样例测试发布，即刻拥有私人 Demo 托管站。</p>
        </article>
      </div>

      <div class="code-wrap">
        <div class="code-bar">
          <span>bash · 3 步复刻命令</span>
          <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-deploy">复制</button>
        </div>
        <pre id="code-deploy">git clone https://github.com/zkl2333/demo-share.git
cd demo-share
npm run setup
demo-share ./examples/hello.html --slug hello --title "Hello demo-share"</pre>
      </div>

      <div class="callout">
        想先预演脚本执行计划而不改动任何本地文件或云端资源？运行 <code>node scripts/setup.mjs --dry-run</code>。
      </div>
    </section>

    <footer>
      <span>Hosted at <strong>${safeOrigin}</strong> · v${escapeHtml(SERVICE_VERSION)}</span>
      <span>
        <a href="/llms.txt">/llms.txt</a> ·
        <a href="/health">/health</a> ·
        <a href="https://github.com/zkl2333/demo-share" target="_blank" rel="noopener noreferrer">zkl2333/demo-share</a> (MIT)
      </span>
    </footer>
  </main>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>

  <script>
    (function () {
      const AI_PROMPT = ${JSON.stringify(aiPrompt).replaceAll("<", "\\u003c")};
      const toast = document.getElementById("toast");
      const healthPill = document.getElementById("healthPill");
      const healthText = document.getElementById("healthText");
      const themeBtn = document.getElementById("themeBtn");
      const themeIcon = document.getElementById("themeIcon");
      const togglePreviewBtn = document.getElementById("toggleLlmsPreviewBtn");
      const previewWrap = document.getElementById("llmsPreviewWrap");
      const previewBody = document.getElementById("llmsPreviewBody");
      const previewMeta = document.getElementById("llmsPreviewMeta");

      let toastTimer = null;
      function showToast(msg) {
        if (!toast) return;
        toast.textContent = msg;
        toast.classList.add("show");
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
      }

      async function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          return;
        }
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("Copy failed");
      }

      document.querySelectorAll(".copy-ai-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!btn.dataset.origHtml) {
            btn.dataset.origHtml = btn.innerHTML;
          }
          try {
            await copyText(AI_PROMPT);
            showToast("已复制 AI 读链提示词 ✓");
            btn.textContent = "已复制 ✓";
            if (btn._resetTimer) clearTimeout(btn._resetTimer);
            btn._resetTimer = setTimeout(() => {
              btn.innerHTML = btn.dataset.origHtml;
            }, 1500);
          } catch {
            showToast("剪贴板不可用，请手动复制上方提示词");
          }
        });
      });

      document.querySelectorAll(".copy-code-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const targetId = btn.getAttribute("data-copy-target");
          const target = targetId ? document.getElementById(targetId) : null;
          if (!target) return;
          if (!btn.dataset.origText) {
            btn.dataset.origText = btn.textContent;
          }
          try {
            await copyText(target.textContent || "");
            btn.textContent = "已复制 ✓";
            showToast("命令已复制 ✓");
            if (btn._resetTimer) clearTimeout(btn._resetTimer);
            btn._resetTimer = setTimeout(() => {
              btn.textContent = btn.dataset.origText;
            }, 1400);
          } catch {
            showToast("请手动选择代码复制");
          }
        });
      });

      // On-demand /llms.txt preview
      let llmsLoaded = false;
      if (togglePreviewBtn && previewWrap && previewBody && previewMeta) {
        togglePreviewBtn.addEventListener("click", async () => {
          const opening = previewWrap.hidden;
          previewWrap.hidden = !opening;
          togglePreviewBtn.textContent = opening ? "收起预览" : "预览 /llms.txt";
          if (opening && !llmsLoaded) {
            previewMeta.textContent = "加载中…";
            try {
              const res = await fetch("/llms.txt", { cache: "no-store" });
              if (!res.ok) throw new Error("HTTP " + res.status);
              const md = await res.text();
              previewBody.textContent = md;
              const approxTokens = Math.round(md.length / 3.8);
              previewMeta.textContent = md.length.toLocaleString() + " chars · ~" + approxTokens.toLocaleString() + " tokens";
              llmsLoaded = true;
            } catch {
              previewMeta.textContent = "加载失败，可直接打开 /llms.txt";
            }
          }
        });
      }

      // Theme toggle
      function getEffectiveTheme() {
        const explicit = document.documentElement.getAttribute("data-theme");
        if (explicit === "dark" || explicit === "light") return explicit;
        return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
      }

      function renderThemeIcon() {
        if (!themeIcon) return;
        const dark = getEffectiveTheme() === "dark";
        themeIcon.innerHTML = dark
          ? '<path d="M13.2 10.2A5.6 5.6 0 0 1 5.8 2.8a5.7 5.7 0 1 0 7.4 7.4Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'
          : '<circle cx="8" cy="8" r="3.2" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>';
      }

      try {
        const saved = localStorage.getItem("demo-share-theme");
        if (saved === "dark" || saved === "light") {
          document.documentElement.setAttribute("data-theme", saved);
        }
      } catch {
        // ignore storage restrictions
      }
      renderThemeIcon();

      if (themeBtn) {
        themeBtn.addEventListener("click", () => {
          const next = getEffectiveTheme() === "dark" ? "light" : "dark";
          document.documentElement.setAttribute("data-theme", next);
          try {
            localStorage.setItem("demo-share-theme", next);
          } catch {
            // ignore
          }
          renderThemeIcon();
        });
      }

      // Live /health latency probe
      async function checkHealth() {
        if (!healthPill || !healthText) return;
        healthPill.setAttribute("data-state", "checking");
        healthText.textContent = "Pinging /health…";
        const t0 = performance.now();
        try {
          const res = await fetch("/health", { cache: "no-store" });
          const ms = Math.max(1, Math.round(performance.now() - t0));
          if (!res.ok) throw new Error("HTTP " + res.status);
          const data = await res.json();
          const ver = data && data.version ? " · v" + data.version : "";
          healthPill.setAttribute("data-state", "online");
          healthText.textContent = "Online · " + ms + "ms" + ver;
        } catch {
          healthPill.setAttribute("data-state", "offline");
          healthText.textContent = "/health unavailable";
        }
      }

      if (healthPill) {
        healthPill.addEventListener("click", checkHealth);
      }
      checkHealth();
    })();
  </script>
</body>
</html>`;
}
