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
  const pinnedNote =
    ttlPolicy.pinnedSlugsCount > 0 ? ` · 白名单 ${ttlPolicy.pinnedSlugsCount} 项` : "";
  const adminPolicyLine = `默认 ${ttlPolicy.defaultTtl} · ${allowText} · 最长 ${ttlPolicy.maxTtl}${pinnedNote}`;

  const maxFileText = formatBytes(limits.maxFileBytes);
  const maxDemoText = formatBytes(limits.maxDemoBytes);
  const anonMaxFileText = formatBytes(publicUpload.maxFileBytes);
  const anonMaxDemoText = formatBytes(publicUpload.maxDemoBytes);
  const anonRateText =
    publicUpload.rateLimitPerHour > 0 ? `${publicUpload.rateLimitPerHour}/h/IP` : "不限频";
  const anonPassText = publicUpload.requiresPasscode ? "需暗号" : "免暗号";

  const anonMcpConfigObj: Record<string, unknown> = {
    type: "http",
    url: `${cleanOrigin}/mcp`,
  };
  if (publicUpload.requiresPasscode) {
    anonMcpConfigObj.headers = { "X-Passcode": "<PASSCODE>" };
  }
  const anonMcpSnippet = JSON.stringify(
    { mcpServers: { "demo-share": anonMcpConfigObj } },
    null,
    2,
  );
  const adminMcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "demo-share": {
          type: "http",
          url: `${cleanOrigin}/mcp`,
          headers: { Authorization: "Bearer <YOUR_API_TOKEN>" },
        },
      },
    },
    null,
    2,
  );

  const cliSnippet = [
    ...(isAnon
      ? [
          "# 1. 快速匿名发（免 Token；editToken 自动存入 ~/.config/demo-share/edit-tokens.json）",
          `demo-share ./prototype.html --url ${cleanOrigin}${publicUpload.requiresPasscode ? " --passcode <PASSCODE>" : ""}`,
          `demo-share ./prototype.html --url ${cleanOrigin} --slug <returned-slug>`,
          `demo-share delete <returned-slug> --url ${cleanOrigin}`,
          "",
        ]
      : []),
    "# 2. 管理员用法（单文件 HTML / 静态目录 / 原地热更新）",
    'demo-share ./prototype.html --slug my-proto --title "交互原型"',
    "demo-share ./dist --slug app-v1 --entry index.html",
    "",
    "# 3. Markdown & 图片自动美观预览（原文件加 ?raw=1 或直接访问文件名）",
    'demo-share ./report.md --title "评审纪要"',
    "demo-share ./mockup.png --ttl 7d",
    "",
    "# 4. 检查与管理（慢 CDN 预检 / 密码门禁 / 有效期 / 列表删除）",
    "demo-share check ./dist",
    'demo-share ./secret.html --slug client-view --password "passphrase" --ttl 7d',
    "demo-share list --json",
    "demo-share delete my-proto",
  ].join("\n");

  const modePillText = isAnon
    ? `${anonPassText}匿名试用 · ${publicUpload.maxTtl} / ${anonMaxDemoText}`
    : `私有模式 · ${ttlPolicy.defaultTtl} / ${maxDemoText}`;

  const mcpTabControls = isAnon
    ? `<div class="tabs" role="tablist" aria-label="MCP 模式切换">
            <button class="tab active" type="button" role="tab" aria-selected="true" data-mcp-mode="anon">免 Token 匿名</button>
            <button class="tab" type="button" role="tab" aria-selected="false" data-mcp-mode="admin">管理员</button>
          </div>`
    : `<span class="badge">仅管理员 API_TOKEN</span>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="description" content="demo-share — Self-hosted AI artifact publisher on Cloudflare Workers + R2 (HTML, Markdown, Images, Remote MCP, CLI, Agent Skill)." />
  <link rel="alternate" type="text/markdown" title="LLMs Guide" href="/llms.txt" />
  <title>${escapeHtml(SERVICE_NAME)} — Self-Hosted AI Artifact Publisher</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #fafafa;
      --surface: #ffffff;
      --subtle: #f4f4f5;
      --topbar: rgba(250, 250, 250, 0.85);
      --fg: #09090b;
      --fg-2: #3f3f46;
      --muted: #71717a;
      --border: #e4e4e7;
      --border-2: #d4d4d8;
      --accent: #18181b;
      --accent-fg: #fafafa;
      --brand: #2563eb;
      --brand-soft: rgba(37, 99, 235, 0.1);
      --ok: #16a34a;
      --ok-soft: rgba(22, 163, 74, 0.12);
      --shadow: 0 8px 24px -10px rgba(9, 9, 11, 0.08);
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #09090b;
        --surface: #111114;
        --subtle: #18181b;
        --topbar: rgba(9, 9, 11, 0.84);
        --fg: #fafafa;
        --fg-2: #d4d4d8;
        --muted: #a1a1aa;
        --border: #27272a;
        --border-2: #3f3f46;
        --accent: #fafafa;
        --accent-fg: #09090b;
        --brand: #60a5fa;
        --brand-soft: rgba(96, 165, 250, 0.14);
        --ok: #4ade80;
        --ok-soft: rgba(74, 222, 128, 0.14);
        --shadow: 0 12px 28px -10px rgba(0, 0, 0, 0.55);
      }
    }
    :root[data-theme="dark"] {
      --bg: #09090b;
      --surface: #111114;
      --subtle: #18181b;
      --topbar: rgba(9, 9, 11, 0.84);
      --fg: #fafafa;
      --fg-2: #d4d4d8;
      --muted: #a1a1aa;
      --border: #27272a;
      --border-2: #3f3f46;
      --accent: #fafafa;
      --accent-fg: #09090b;
      --brand: #60a5fa;
      --brand-soft: rgba(96, 165, 250, 0.14);
      --ok: #4ade80;
      --ok-soft: rgba(74, 222, 128, 0.14);
      --shadow: 0 12px 28px -10px rgba(0, 0, 0, 0.55);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--sans);
      font-size: 14.5px;
      line-height: 1.65;
      -webkit-font-smoothing: antialiased;
    }
    a { color: inherit; text-decoration: none; }
    code {
      font-family: var(--mono);
      font-size: 0.86em;
      background: var(--subtle);
      border: 1px solid var(--border);
      padding: 1px 6px;
      border-radius: 5px;
    }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--topbar);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .topbar-inner {
      max-width: 1000px;
      margin: 0 auto;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .brand-group { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .brand { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; letter-spacing: -0.02em; }
    .brand-mark {
      width: 24px; height: 24px; border-radius: 7px;
      background: var(--accent); color: var(--accent-fg);
      display: inline-flex; align-items: center; justify-content: center;
    }
    .pill {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 4px 10px; border-radius: 999px;
      font-family: var(--mono); font-size: 11.5px; white-space: nowrap;
    }
    .health-pill {
      border: 1px solid var(--border); background: var(--surface); color: var(--muted); cursor: pointer;
    }
    .health-pill[data-state="online"] { border-color: transparent; background: var(--ok-soft); color: var(--ok); }
    .health-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
    .policy-pill { background: var(--brand-soft); color: var(--brand); }
    .nav-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .btn {
      appearance: none;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      border: 1px solid var(--border); background: var(--surface); color: var(--fg);
      padding: 7px 13px; border-radius: 9px;
      font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap;
    }
    .btn:hover { border-color: var(--border-2); background: var(--subtle); }
    .btn-primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .btn-primary:hover { opacity: 0.9; background: var(--accent); }
    .btn-sm { padding: 4px 10px; font-size: 12px; border-radius: 7px; }
    .btn-icon { width: 34px; height: 34px; padding: 0; }
    .container { max-width: 1000px; margin: 0 auto; padding: 28px 20px 60px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 22px;
      margin-bottom: 18px;
    }
    .hero { padding: 28px; box-shadow: var(--shadow); }
    .eyebrow {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 4px 10px; border-radius: 999px;
      background: var(--brand-soft); color: var(--brand);
      font-size: 12px; font-weight: 600; margin-bottom: 12px;
    }
    .hero h1 { margin: 0 0 10px; font-size: clamp(23px, 3.6vw, 32px); line-height: 1.22; letter-spacing: -0.03em; }
    .hero-lead { margin: 0; color: var(--muted); font-size: 15px; max-width: 68ch; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
    .policy-grid {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px;
      margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--border);
    }
    .metric-val { display: block; font-weight: 700; font-size: 14px; }
    .metric-label { display: block; font-size: 12px; color: var(--muted); margin-top: 2px; }
    .card-head {
      display: flex; align-items: center; justify-content: space-between;
      gap: 10px; flex-wrap: wrap; margin-bottom: 10px;
    }
    .card-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .card h2 { margin: 0; font-size: 16.5px; letter-spacing: -0.02em; }
    .card p { margin: 0; color: var(--muted); font-size: 13.5px; }
    .badge {
      display: inline-flex; align-items: center;
      padding: 2px 8px; border-radius: 6px;
      font-family: var(--mono); font-size: 11px; font-weight: 600;
      background: var(--subtle); color: var(--fg-2); border: 1px solid var(--border);
    }
    .badge-brand { background: var(--brand-soft); color: var(--brand); border-color: transparent; }
    .prompt-box {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      margin-top: 12px; padding: 11px 14px; border-radius: 10px;
      border: 1px solid var(--border); background: var(--subtle); font-size: 13.5px;
    }
    .prompt-text { flex: 1 1 300px; word-break: break-word; }
    .llms-meta {
      margin-top: 9px; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      font-size: 12px; color: var(--muted);
    }
    .tabs {
      display: inline-flex; padding: 3px; border-radius: 9px;
      background: var(--subtle); border: 1px solid var(--border); gap: 3px;
    }
    .tab {
      appearance: none; border: 0; background: transparent; color: var(--muted);
      padding: 4px 11px; border-radius: 6px; font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .tab.active { background: var(--surface); color: var(--fg); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08); }
    .code-wrap {
      margin-top: 12px; border: 1px solid var(--border); border-radius: 10px;
      background: var(--subtle); overflow: hidden;
    }
    .code-wrap[hidden] { display: none; }
    .code-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 7px 12px; border-bottom: 1px solid var(--border);
      font-family: var(--mono); font-size: 11.5px; color: var(--muted);
    }
    pre {
      margin: 0; padding: 13px 14px; overflow-x: auto;
      font-family: var(--mono); font-size: 12.5px; line-height: 1.6; color: var(--fg);
    }
    #llmsPreviewBody { max-height: 340px; overflow: auto; white-space: pre-wrap; word-break: break-word; }
    .tool-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 12px; }
    .tool-item { padding: 10px 12px; border-radius: 9px; border: 1px solid var(--border); background: var(--subtle); }
    .tool-name { font-family: var(--mono); font-size: 12.5px; font-weight: 600; }
    .tool-desc { margin-top: 2px; font-size: 12.5px; color: var(--muted); }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
    .step-box { padding: 14px; border-radius: 10px; border: 1px solid var(--border); background: var(--subtle); }
    .step-num {
      display: inline-flex; align-items: center; justify-content: center;
      width: 22px; height: 22px; border-radius: 999px;
      background: var(--accent); color: var(--accent-fg);
      font-family: var(--mono); font-size: 11.5px; font-weight: 700; margin-bottom: 8px;
    }
    .step-box h3 { margin: 0 0 4px; font-size: 14px; }
    .callout {
      margin-top: 12px; padding: 10px 13px; border-radius: 9px;
      background: var(--brand-soft); color: var(--brand); font-size: 12.5px;
    }
    footer {
      margin-top: 28px; padding-top: 16px; border-top: 1px solid var(--border);
      display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      font-size: 12.5px; color: var(--muted);
    }
    footer a { text-decoration: underline; text-underline-offset: 3px; }
    .toast {
      position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%) translateY(14px);
      background: var(--accent); color: var(--accent-fg);
      padding: 8px 15px; border-radius: 999px; font-size: 13px; font-weight: 600;
      opacity: 0; pointer-events: none; transition: opacity 0.16s ease, transform 0.16s ease; z-index: 60;
    }
    .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
    @media (max-width: 760px) {
      .container { padding: 18px 14px 48px; }
      .hero, .card { padding: 18px; }
      .policy-grid, .tool-grid, .grid-3 { grid-template-columns: 1fr; }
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
        <button class="pill health-pill" id="healthPill" type="button" data-state="checking" title="点击刷新 /health">
          <span class="health-dot" aria-hidden="true"></span>
          <span id="healthText">Checking /health…</span>
        </button>
        <span class="pill policy-pill">${escapeHtml(modePillText)}</span>
      </div>
      <div class="nav-actions">
        <a class="btn" href="/llms.txt">/llms.txt</a>
        <button class="btn btn-primary copy-ai-btn" type="button">复制给 AI</button>
        <button class="btn btn-icon" id="themeBtn" type="button" title="切换明暗主题" aria-label="切换明暗主题">
          <svg id="themeIcon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"></svg>
        </button>
      </div>
    </div>
  </header>

  <main class="container">
    <!-- Hero & Live Policy Snapshot -->
    <section class="card hero">
      <div class="eyebrow">MIT Open Source · Cloudflare Workers + R2 · v${escapeHtml(SERVICE_VERSION)}</div>
      <h1>开源自托管的 AI 产物即时发布站</h1>
      <p class="hero-lead">
        一条命令或一次 MCP 调用，把 HTML 原型、静态构建、<strong>Markdown 文档</strong>与<strong>图片</strong>发布为干净的 HTTPS 链接（Markdown/图片自动渲染精美预览页，<code>?raw=1</code> 取原文件）。${
          isAnon
            ? "当前实例已开放<strong>免 Token 匿名试玩</strong>，也可 3 分钟部署到你自己的 Cloudflare。"
            : "当前实例为私有管理员模式，或 3 分钟部署一套属于你自己的 Cloudflare 实例。"
        } 本首页不公开任何已发布列表。
      </p>
      <div class="hero-actions">
        <button class="btn btn-primary copy-ai-btn" type="button">复制给 AI / Copy for AI</button>
        <a class="btn" href="/llms.txt">打开 /llms.txt ↗</a>
        <a class="btn" href="https://github.com/zkl2333/demo-share" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      </div>

      <div class="policy-grid" aria-label="当前实例配额与策略">
        <div>
          <span class="metric-val">${isAnon ? `匿名试用已开启（${escapeHtml(anonPassText)}）` : "私有管理员模式"}</span>
          <span class="metric-label">${
            isAnon
              ? escapeHtml(`${publicUpload.maxTtl} 过期 · ≤ ${anonMaxDemoText} / ${anonMaxFileText} · ≤ ${publicUpload.maxFiles} 文件 · ${anonRateText} · 独立 editToken`)
              : "所有发布与管理接口均需管理员 API_TOKEN"
          }</span>
        </div>
        <div>
          <span class="metric-val">管理员：≤ ${escapeHtml(maxDemoText)}</span>
          <span class="metric-label">${escapeHtml(`单文件 ≤ ${maxFileText} · ≤ ${limits.maxFiles} 文件 · ${adminPolicyLine}`)}</span>
        </div>
        <div>
          <span class="metric-val">原地更新 · 密码门禁 · 慢 CDN 检查</span>
          <span class="metric-label">同 slug 热更新、HMAC Cookie 单页加密、到期 410 自动回收</span>
        </div>
      </div>
    </section>

    <!-- /llms.txt Card -->
    <section class="card" aria-labelledby="llmsTitle">
      <div class="card-head">
        <div class="card-title-row">
          <span class="badge badge-brand">For AI Agents</span>
          <h2 id="llmsTitle">一句话发给 AI，自动读懂当前实例</h2>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" id="toggleLlmsPreviewBtn" type="button">预览 /llms.txt</button>
          <a class="btn btn-sm" href="/llms.txt" target="_blank" rel="noopener noreferrer">新标签打开 ↗</a>
        </div>
      </div>
      <p>原生提供 <code><a href="/llms.txt">${safeLlmsUrl}</a></code>（支持 <code>Accept: text/markdown</code> 内容协商），已动态注入实时策略与配额：</p>
      <div class="prompt-box">
        <span class="prompt-text">${safeAiPrompt}</span>
        <button class="btn btn-sm btn-primary copy-ai-btn" type="button">复制提示词</button>
      </div>
      <div class="llms-meta">
        <span><code>curl -H "Accept: text/markdown" ${safeOrigin}/</code></span>
        <span><code>&lt;link rel="alternate" type="text/markdown" href="/llms.txt"&gt;</code></span>
      </div>
      <div class="code-wrap" id="llmsPreviewWrap" hidden>
        <div class="code-bar">
          <span>GET /llms.txt · text/markdown</span>
          <span id="llmsPreviewMeta">加载中…</span>
        </div>
        <pre id="llmsPreviewBody"></pre>
      </div>
    </section>

    <!-- Remote MCP (Single Deduplicated Block) -->
    <section class="card" aria-labelledby="mcpTitle">
      <div class="card-head">
        <div class="card-title-row">
          <span class="badge badge-brand">Remote MCP</span>
          <h2 id="mcpTitle">Streamable HTTP 直连 <code>${safeMcpUrl}</code></h2>
        </div>
        ${mcpTabControls}
      </div>
      <p id="mcpHint">${
        isAnon
          ? "匿名模式免鉴权直连，创建后返回单条 <code>editToken</code> 用于原地更新/删除；切换「管理员」可解锁自定义 slug、完整配额与 <code>list_demos</code>。"
          : "在客户端配置中填入管理员 <code>API_TOKEN</code> 即可直接调用以下 4 个 MCP 工具。"
      }</p>
      <div class="code-wrap">
        <div class="code-bar">
          <span id="mcpCodeLabel">${isAnon ? "json · 免 Token 匿名 MCP 配置" : "json · 管理员 MCP 配置"}</span>
          <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-mcp">复制</button>
        </div>
        <pre id="code-mcp">${escapeHtml(isAnon ? anonMcpSnippet : adminMcpSnippet)}</pre>
      </div>
      <div class="tool-grid">
        <div class="tool-item">
          <div class="tool-name">publish_html</div>
          <div class="tool-desc">发布单页完整 HTML 为 <code>index.html</code>（支持 slug / title / ttl / password / editToken）。</div>
        </div>
        <div class="tool-item">
          <div class="tool-name">publish_files</div>
          <div class="tool-desc">批量发布多文件、Markdown 或图片（支持 <code>utf8</code> / <code>base64</code> 与自定义 <code>entry</code>）。</div>
        </div>
        <div class="tool-item">
          <div class="tool-name">list_demos</div>
          <div class="tool-desc">列出已发布 Demo（仅限管理员 <code>API_TOKEN</code>）。</div>
        </div>
        <div class="tool-item">
          <div class="tool-name">delete_demo</div>
          <div class="tool-desc">按 <code>slug</code> 删除 Demo 及 R2 文件（匿名凭对应 <code>editToken</code> 删除）。</div>
        </div>
      </div>
    </section>

    <!-- CLI & Skill (Single Deduplicated Block) -->
    <section class="card" aria-labelledby="cliTitle">
      <div class="card-head">
        <div class="card-title-row">
          <span class="badge badge-brand">CLI &amp; Skill</span>
          <h2 id="cliTitle">零依赖 CLI（Node.js &gt;= 20）与 Agent Skill</h2>
        </div>
        <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-skill">复制 Skill 安装命令</button>
      </div>
      <p>支持直接发布 HTML、静态目录、<code>.md</code> 文档与图片；安装全局 Skill（<code id="code-skill">npx skills add zkl2333/demo-share --skill demo-share -g</code>）后 Coding Agent 会自动先查慢 CDN 再发布。</p>
      <div class="code-wrap">
        <div class="code-bar">
          <span>bash · CLI 速查</span>
          <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-cli">复制</button>
        </div>
        <pre id="code-cli">${escapeHtml(cliSnippet)}</pre>
      </div>
    </section>

    <!-- 3-Minute Self-Host -->
    <section class="card" aria-labelledby="selfHostTitle">
      <div class="card-head">
        <div class="card-title-row">
          <span class="badge badge-brand">Self-Host</span>
          <h2 id="selfHostTitle">3 分钟自建到你的 Cloudflare</h2>
        </div>
        <span class="badge">Cloudflare Free Tier $0 起步</span>
      </div>
      <p>前置条件：Node.js &gt;= 20、已开通 R2 且托管自定义域名的 Cloudflare 账号、以及 <code>npx wrangler login</code>。</p>
      <div class="grid-3">
        <div class="step-box">
          <span class="step-num">1</span>
          <h3>克隆仓库</h3>
          <p><code>zkl2333/demo-share</code>（MIT 开源，Worker 与 CLI 零运行时依赖）。</p>
        </div>
        <div class="step-box">
          <span class="step-num">2</span>
          <h3>交互式初始化</h3>
          <p><code>npm run setup</code> 自动选匿名/私有模式、建 R2 桶、写入安全密钥并部署。</p>
        </div>
        <div class="step-box">
          <span class="step-num">3</span>
          <h3>发布验证</h3>
          <p>运行示例命令即可出链；想先零副作用预览计划可加 <code>--dry-run</code>。</p>
        </div>
      </div>
      <div class="code-wrap">
        <div class="code-bar">
          <span>bash · 3 分钟自建命令</span>
          <button class="btn btn-sm copy-code-btn" type="button" data-copy-target="code-deploy">复制</button>
        </div>
        <pre id="code-deploy">git clone https://github.com/zkl2333/demo-share.git
cd demo-share
npm run setup
demo-share ./examples/hello.html --slug hello --title "Hello demo-share"</pre>
      </div>
      ${
        isAnon
          ? '<div class="callout">安全隔离：匿名发布强制分配随机 slug，仅在 R2 存储 <code>editToken</code> 的加盐 SHA-256 哈希；无法覆盖管理员或他人页面，也无法调用列表接口。</div>'
          : ""
      }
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
      const AI_PROMPT = ${JSON.stringify(aiPrompt).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e")};
      const MCP_CONFIGS = {
        anon: ${JSON.stringify(anonMcpSnippet).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e")},
        admin: ${JSON.stringify(adminMcpSnippet).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e")}
      };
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
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("show"), 1700);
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
          if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
          try {
            await copyText(AI_PROMPT);
            showToast("已复制 AI 读链提示词 ✓");
            btn.textContent = "已复制 ✓";
            clearTimeout(btn._t);
            btn._t = setTimeout(() => { btn.innerHTML = btn.dataset.origHtml; }, 1400);
          } catch {
            showToast("剪贴板不可用，请手动复制");
          }
        });
      });

      document.querySelectorAll(".copy-code-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const el = document.getElementById(btn.getAttribute("data-copy-target") || "");
          if (!el) return;
          if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
          try {
            await copyText(el.textContent || "");
            btn.textContent = "已复制 ✓";
            showToast("已复制 ✓");
            clearTimeout(btn._t);
            btn._t = setTimeout(() => { btn.textContent = btn.dataset.origText; }, 1400);
          } catch {
            showToast("请手动选择复制");
          }
        });
      });

      // MCP mode tabs (only rendered when anonymous mode is enabled)
      const mcpPre = document.getElementById("code-mcp");
      const mcpLabel = document.getElementById("mcpCodeLabel");
      const mcpHint = document.getElementById("mcpHint");
      document.querySelectorAll("[data-mcp-mode]").forEach((tab) => {
        tab.addEventListener("click", () => {
          const mode = tab.getAttribute("data-mcp-mode");
          if (!mode || !MCP_CONFIGS[mode] || !mcpPre) return;
          document.querySelectorAll("[data-mcp-mode]").forEach((t) => {
            const active = t === tab;
            t.classList.toggle("active", active);
            t.setAttribute("aria-selected", String(active));
          });
          mcpPre.textContent = MCP_CONFIGS[mode];
          if (mcpLabel) {
            mcpLabel.textContent = mode === "anon" ? "json · 免 Token 匿名 MCP 配置" : "json · 管理员 MCP 配置";
          }
          if (mcpHint) {
            mcpHint.innerHTML =
              mode === "anon"
                ? "匿名模式免鉴权直连，创建后返回单条 <code>editToken</code> 用于原地更新/删除；切换「管理员」可解锁自定义 slug、完整配额与 <code>list_demos</code>。"
                : "填入管理员 <code>API_TOKEN</code> 可使用自定义 slug、更长 TTL、完整上传配额以及 <code>list_demos</code> 管理工具。";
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
        return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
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
        if (saved === "dark" || saved === "light") document.documentElement.setAttribute("data-theme", saved);
      } catch {}
      renderThemeIcon();
      if (themeBtn) {
        themeBtn.addEventListener("click", () => {
          const next = getEffectiveTheme() === "dark" ? "light" : "dark";
          document.documentElement.setAttribute("data-theme", next);
          try { localStorage.setItem("demo-share-theme", next); } catch {}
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
      if (healthPill) healthPill.addEventListener("click", checkHealth);
      checkHealth();
    })();
  </script>
</body>
</html>`;
}
