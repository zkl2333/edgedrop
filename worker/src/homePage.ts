import { buildCopyForAiPrompt } from "./llms";
import type { PublicUploadSummary, TtlPolicySummary, UploadLimits } from "./types";
import { escapeHtml, formatBytes, SERVICE_NAME, SERVICE_VERSION } from "./utils";

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");
}

function extractHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  }
}

export function renderHomePage(
  origin: string,
  limits: UploadLimits,
  ttlPolicy: TtlPolicySummary,
  publicUpload: PublicUploadSummary,
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const host = extractHost(cleanOrigin);
  const safeHost = escapeHtml(host);
  const isAnon = publicUpload.mode === "anonymous";
  const aiPrompt = buildCopyForAiPrompt(cleanOrigin, publicUpload);

  const allowText = ttlPolicy.allowPermanent ? "允许永久" : "禁止永久";
  const pinnedNote =
    ttlPolicy.pinnedSlugsCount > 0 ? ` · 白名单 ${ttlPolicy.pinnedSlugsCount} 项` : "";
  const adminPolicyLine = `默认 ${ttlPolicy.defaultTtl} · ${allowText} · 最长 ${ttlPolicy.maxTtl}${pinnedNote}`;

  const maxFileText = formatBytes(limits.maxFileBytes);
  const maxDemoText = formatBytes(limits.maxDemoBytes);
  const anonMaxFileText = formatBytes(publicUpload.maxFileBytes);
  const anonMaxDemoText = formatBytes(publicUpload.maxDemoBytes);
  const anonRateText =
    publicUpload.rateLimitPerHour > 0 ? `${publicUpload.rateLimitPerHour} 次/小时/IP` : "不限频";
  const anonPassText = publicUpload.requiresPasscode ? "需暗号" : "免暗号";

  const statusPillText = isAnon
    ? `${publicUpload.requiresPasscode ? "匿名发布已开启（需暗号）" : "免 Token 匿名已开启"} · ${publicUpload.maxTtl} / ${anonMaxDemoText}`
    : `私有模式 · 需 API Token · ${ttlPolicy.defaultTtl} / ${maxDemoText}`;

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
          "# 免 Token 匿名发布（自动保存 editToken 至本地，支持原地更新与删除）",
          `demo-share ./prototype.html --url ${cleanOrigin}${publicUpload.requiresPasscode ? " --passcode <PASSCODE>" : ""}`,
          `demo-share ./prototype.html --url ${cleanOrigin} --slug <returned-slug>`,
          `demo-share delete <returned-slug> --url ${cleanOrigin}`,
          "",
        ]
      : []),
    "# 管理员发布（单文件 HTML / 静态构建目录 / Markdown / 图片）",
    'demo-share ./prototype.html --slug my-proto --title "交互原型"',
    "demo-share ./dist --slug app-v1 --entry index.html",
    'demo-share ./report.md --title "评审纪要"',
    "demo-share ./mockup.png --ttl 7d",
    "",
    "# 慢 CDN 检查 / 密码门禁 / 列表管理",
    "demo-share check ./dist",
    'demo-share ./secret.html --slug client-view --password "8888" --ttl 7d',
    "demo-share list --json",
    "demo-share delete my-proto",
  ].join("\n");

  const skillSnippet = [
    "# 安装全局 Agent Skill（兼容 Claude Code / Cursor / Codex / Antigravity / Gemini CLI）",
    "npx skills add zkl2333/demo-share --skill demo-share -g",
    "",
    "# 安装后，Coding Agent 会自动先运行 slow CDN 检查再发布到你的实例。",
  ].join("\n");

  const devSubTabsHtml = isAnon
    ? `<button class="dev-tab is-active" type="button" role="tab" aria-selected="true" data-dev-tab="mcp-anon">MCP（免 Token）</button>
       <button class="dev-tab" type="button" role="tab" aria-selected="false" data-dev-tab="mcp-admin">MCP（管理员）</button>
       <button class="dev-tab" type="button" role="tab" aria-selected="false" data-dev-tab="cli">CLI 速查</button>
       <button class="dev-tab" type="button" role="tab" aria-selected="false" data-dev-tab="skill">Agent Skill</button>`
    : `<button class="dev-tab is-active" type="button" role="tab" aria-selected="true" data-dev-tab="mcp-admin">MCP（管理员）</button>
       <button class="dev-tab" type="button" role="tab" aria-selected="false" data-dev-tab="cli">CLI 速查</button>
       <button class="dev-tab" type="button" role="tab" aria-selected="false" data-dev-tab="skill">Agent Skill</button>`;

  const initialDevCode = isAnon ? anonMcpSnippet : adminMcpSnippet;
  const initialDevLabel = isAnon
    ? "json · Remote MCP（免 Token 匿名直连）"
    : "json · Remote MCP（管理员 API_TOKEN）";

  const heroWords = ["HTML 原型", "交互 Demo", "Markdown", "数据看板", "设计稿", "静态站点"];

  const faqItems = [
    {
      q: "demo-share 是什么？跟 here.now 有什么区别？",
      a: "demo-share 是一套 MIT 协议全栈开源的自托管 AI 产物分享站，运行在你自己的 Cloudflare Workers + R2 与自有域名上（Cloudflare 免费额度 $0 起步）。除了极简出链体验，它原生自带 Remote MCP、单页 HMAC 密码门禁、Markdown/图片自动阅读器以及面向国内访问的慢 CDN 体检。",
    },
    {
      q: "不登录、不填 Token 真的能直接发吗？",
      a: isAnon
        ? `可以。当前实例已开启免 Token 匿名发布（${anonPassText}）：无需注册或配置 API Token，即可生成随机 8 位短链；单次上限 ${anonMaxDemoText} / 单文件 ${anonMaxFileText} / 最多 ${publicUpload.maxFiles} 个文件 / 最长保留 ${publicUpload.maxTtl}（限频 ${anonRateText}），并返回一次性 editToken 用于同设备安全更新或删除。`
        : `当前实例已开启私有管理员模式（PUBLIC_UPLOAD = "off"），所有发布与管理接口均需管理员 API_TOKEN。若需要免 Token 匿名试玩，可在你自建部署的实例中通过环境变量开启 PUBLIC_UPLOAD = "anonymous"。`,
    },
    {
      q: "支持上传哪些类型的文件？",
      a: "支持单文件完整 HTML、多文件前端构建目录（如 Vite/Next 导出的 dist/）、单文件 .md/.markdown（自动渲染防 XSS 排版阅读页），以及 .png/.jpg/.webp/.gif/.svg 图片（自动居中自适应画布）。任何发布文件均可通过 ?raw=1 或直接访问文件名获取原始字节。",
    },
    {
      q: "发上去的页面别人能看到列表吗？",
      a: "绝对不会。首页与所有公开路由都不提供已发布列表，/robots.txt 全局禁止搜索引擎索引；匿名发布强制分配随机 8 位短链，管理员列表接口 /api/demos 始终要求 API_TOKEN；同时支持 --password 单页密码门禁与 --ttl 到期自动物理回收（410 Gone）。",
    },
    {
      q: "怎么 3 分钟部署一套自己的实例？",
      a: "只需准备 Node.js >= 20、已开通 R2 且托管自有域名的 Cloudflare 账号。克隆 zkl2333/demo-share 后运行一行 npm run setup，交互式向导会自动完成 R2 建桶、匿名/私有模式选择、密钥写入、Worker 部署以及本地 CLI 与 Agent Skill 安装。",
    },
  ];

  const devCodePayloads = {
    "mcp-anon": { label: "json · Remote MCP（免 Token 匿名直连）", code: anonMcpSnippet },
    "mcp-admin": { label: "json · Remote MCP（管理员 API_TOKEN）", code: adminMcpSnippet },
    cli: { label: "bash · CLI 速查（Node.js >= 20）", code: cliSnippet },
    skill: { label: "bash · 全局 Agent Skill 安装", code: skillSnippet },
  };

  const demoScenes = {
    html: {
      prompt: `把这个页面发到 ${host}`,
      meta: `Published in 0.6s · ${cleanOrigin}/a7jabr9u/`,
      reply: `已上线：${host}/a7jabr9u/ · 支持原地更新`,
      url: `${host}/a7jabr9u/`,
    },
    md: {
      prompt: `把这份评审纪要发到 ${host}`,
      meta: `Published in 0.4s · ${cleanOrigin}/a7jabr9u/`,
      reply: `已渲染防 XSS 阅读页 · 加 ?raw=1 可取原文件`,
      url: `${host}/a7jabr9u/`,
    },
    img: {
      prompt: `把这张设计稿发到 ${host}`,
      meta: `Published in 0.5s · ${cleanOrigin}/a7jabr9u/`,
      reply: `已生成自适应画布 · 保留原始无损图片`,
      url: `${host}/a7jabr9u/`,
    },
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="description" content="demo-share — Self-hosted instant publisher for AI-generated HTML demos, Markdown, and images on Cloudflare Workers + R2." />
  <link rel="alternate" type="text/markdown" title="LLMs Guide" href="/llms.txt" />
  <title>${escapeHtml(SERVICE_NAME)} — 即时托管 AI 产物，一句话变成在线链接</title>
  <script>
    (function () {
      try {
        var t = localStorage.getItem("demo-share-theme");
        if (t === "dark" || t === "light") document.documentElement.setAttribute("data-theme", t);
      } catch (e) {}
    })();
  </script>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #ffffff;
      --surface: #ffffff;
      --surface-2: #fafafa;
      --subtle: #f4f4f5;
      --subtle-hover: #e4e4e7;
      --topbar-bg: rgba(255, 255, 255, 0.86);
      --fg: #09090b;
      --fg-2: #52525b;
      --muted: #71717a;
      --border: #e4e4e7;
      --border-strong: #d4d4d8;
      --cta-bg: #09090b;
      --cta-fg: #ffffff;
      --ok: #16a34a;
      --ok-soft: rgba(22, 163, 74, 0.1);
      --dot-r: #ff5f57;
      --dot-y: #febc2e;
      --dot-g: #28c840;
      --shadow-sm: 0 1px 2px rgba(9, 9, 11, 0.04);
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #131316;
        --surface: #1c1c21;
        --surface-2: #18181c;
        --subtle: #232329;
        --subtle-hover: #2c2c34;
        --topbar-bg: rgba(19, 19, 22, 0.86);
        --fg: #fafafa;
        --fg-2: #d4d4d8;
        --muted: #a1a1aa;
        --border: #27272a;
        --border-strong: #3f3f46;
        --cta-bg: #fafafa;
        --cta-fg: #09090b;
        --ok: #4ade80;
        --ok-soft: rgba(74, 222, 128, 0.12);
        --dot-r: #c2554f;
        --dot-y: #c29434;
        --dot-g: #37a34a;
        --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.28);
      }
    }
    :root[data-theme="dark"] {
      --bg: #131316;
      --surface: #1c1c21;
      --surface-2: #18181c;
      --subtle: #232329;
      --subtle-hover: #2c2c34;
      --topbar-bg: rgba(19, 19, 22, 0.86);
      --fg: #fafafa;
      --fg-2: #d4d4d8;
      --muted: #a1a1aa;
      --border: #27272a;
      --border-strong: #3f3f46;
      --cta-bg: #fafafa;
      --cta-fg: #09090b;
      --ok: #4ade80;
      --ok-soft: rgba(74, 222, 128, 0.12);
      --dot-r: #c2554f;
      --dot-y: #c29434;
      --dot-g: #37a34a;
      --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.28);
    }

    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--sans);
      font-size: 15px;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }
    a { color: inherit; text-decoration: none; }
    button { font: inherit; color: inherit; }
    code {
      font-family: var(--mono);
      font-size: 0.85em;
      padding: 2px 6px;
      border-radius: 6px;
      background: var(--subtle);
      border: 1px solid var(--border);
    }

    .wrap {
      max-width: 780px;
      margin: 0 auto;
      padding: 0 24px;
    }

    /* Sticky Header */
    .topbar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: var(--topbar-bg);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid transparent;
      transition: border-color 0.2s ease;
    }
    .topbar.is-scrolled { border-bottom-color: var(--border); }
    .topbar-inner {
      max-width: 780px;
      margin: 0 auto;
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .top-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      font-size: 15px;
      letter-spacing: -0.02em;
      white-space: nowrap;
    }
    .brand-mark {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      background: var(--cta-bg);
      color: var(--cta-fg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .sticky-cta {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 0;
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 12.5px;
      font-weight: 600;
      background: var(--cta-bg);
      color: var(--cta-fg);
      cursor: pointer;
      white-space: nowrap;
      opacity: 0;
      transform: translateY(-4px);
      pointer-events: none;
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    .sticky-cta.is-visible {
      opacity: 1;
      transform: translateY(0);
      pointer-events: auto;
    }
    .sticky-cta:hover { opacity: 0.88; }
    .top-nav {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-shrink: 0;
    }
    .nav-link {
      font-size: 13px;
      color: var(--muted);
      transition: color 0.15s ease;
      white-space: nowrap;
    }
    .nav-link:hover { color: var(--fg); }
    .health-pill {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
      padding: 3px 9px;
      border-radius: 999px;
      font-family: var(--mono);
      font-size: 11.5px;
      cursor: pointer;
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
      white-space: nowrap;
    }
    .health-pill:hover { border-color: var(--border-strong); color: var(--fg); }
    .health-pill[data-state="online"] {
      background: var(--ok-soft);
      border-color: transparent;
      color: var(--ok);
    }
    .health-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
      flex-shrink: 0;
    }
    .icon-btn {
      appearance: none;
      width: 30px;
      height: 30px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
    }
    .icon-btn:hover { border-color: var(--border-strong); color: var(--fg); background: var(--subtle); }

    /* Hero */
    .hero {
      padding: clamp(56px, 14vh, 140px) 0 0;
      animation: fadeUp 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 12px;
      border-radius: 999px;
      background: var(--subtle);
      border: 1px solid var(--border);
      font-size: 12.5px;
      color: var(--fg-2);
      margin-bottom: 24px;
    }
    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--ok);
      flex-shrink: 0;
    }
    .hero-title {
      margin: 0;
      font-size: clamp(2.25rem, 6vw, 3.25rem);
      font-weight: 600;
      letter-spacing: -0.03em;
      line-height: 1.12;
      color: var(--fg);
    }
    .hero-line { display: block; }
    .rotator-pill {
      display: inline-flex;
      align-items: center;
      position: relative;
      height: 1.18em;
      padding: 0 0.36em;
      margin: 0 0.06em;
      border-radius: 12px;
      background: var(--subtle);
      border: 1px solid var(--border);
      vertical-align: -0.14em;
      overflow: hidden;
      transition: width 0.35s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .rotator-word {
      display: inline-block;
      white-space: nowrap;
      transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease;
    }
    .rotator-word.is-leaving {
      transform: translateY(-55%);
      opacity: 0;
    }
    .rotator-word.is-entering {
      transform: translateY(55%);
      opacity: 0;
      transition: none;
    }
    .hero-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 18px;
      margin-top: 32px;
    }
    .cta-primary {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 9px;
      border: 0;
      border-radius: 999px;
      padding: 13px 22px;
      font-size: 14.5px;
      font-weight: 600;
      background: var(--cta-bg);
      color: var(--cta-fg);
      cursor: pointer;
      transition: opacity 0.16s ease, transform 0.16s ease;
    }
    .cta-primary:hover { opacity: 0.9; }
    .cta-primary:active { transform: scale(0.985); }
    .cta-primary .check-icon { color: var(--ok); display: none; }
    .cta-primary.is-copied .copy-icon { display: none; }
    .cta-primary.is-copied .check-icon { display: inline-flex; }
    .cta-link {
      font-size: 14px;
      color: var(--muted);
      font-weight: 500;
      transition: color 0.15s ease;
    }
    .cta-link:hover { color: var(--fg); }

    /* Agent Strip */
    .agents-block {
      margin-top: 44px;
      padding-top: 28px;
      border-top: 1px solid var(--border);
    }
    .micro-label {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--muted);
      margin-bottom: 14px;
    }
    .agent-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .agent-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 6px 11px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: color 0.15s ease, border-color 0.15s ease, background 0.15s ease;
    }
    .agent-btn:hover {
      color: var(--fg);
      border-color: var(--border-strong);
      background: var(--subtle);
    }
    .agent-btn svg { flex-shrink: 0; opacity: 0.85; }

    /* Sections */
    .section {
      margin-top: clamp(80px, 11vw, 112px);
    }
    .section-head {
      margin-bottom: 24px;
    }
    .section-title {
      margin: 0;
      font-size: clamp(1.45rem, 3.2vw, 1.95rem);
      font-weight: 600;
      letter-spacing: -0.03em;
      line-height: 1.18;
    }
    .section-sub {
      margin: 8px 0 0;
      font-size: 14.5px;
      color: var(--fg-2);
    }

    /* Signature Interactive Demo */
    .demo-stage {
      display: grid;
      grid-template-columns: 0.96fr 1.04fr;
      gap: 16px;
      align-items: stretch;
    }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: var(--shadow-sm);
      overflow: hidden;
    }
    .chat-panel {
      padding: 18px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 16px;
    }
    .scene-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .scene-pill {
      appearance: none;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .scene-pill:hover { color: var(--fg); border-color: var(--border-strong); }
    .scene-pill.is-active {
      background: var(--cta-bg);
      border-color: var(--cta-bg);
      color: var(--cta-fg);
    }
    .chat-thread {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .chat-bubble-user {
      align-self: flex-end;
      max-width: 90%;
      padding: 10px 14px;
      border-radius: 14px 14px 4px 14px;
      background: var(--subtle);
      border: 1px solid var(--border);
      font-size: 13.5px;
      color: var(--fg);
    }
    .tool-call-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 12px;
      border-radius: 10px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--fg-2);
      word-break: break-all;
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    .tool-call-pill.is-pulsing {
      opacity: 0.45;
      transform: translateY(2px);
    }
    .pulse-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--ok);
      flex-shrink: 0;
      animation: pulse 2s ease-in-out infinite;
    }
    .chat-reply {
      font-size: 13px;
      color: var(--muted);
    }

    /* macOS Browser Window */
    .browser-panel {
      display: flex;
      flex-direction: column;
      background: var(--surface-2);
    }
    .browser-chrome {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 11px 14px;
      border-bottom: 1px solid var(--border);
      background: var(--surface);
    }
    .traffic-lights {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .traffic-lights span {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      display: inline-block;
    }
    .dot-r { background: var(--dot-r); }
    .dot-y { background: var(--dot-y); }
    .dot-g { background: var(--dot-g); }
    .address-bar {
      flex: 1;
      min-width: 0;
      padding: 4px 10px;
      border-radius: 7px;
      background: var(--subtle);
      border: 1px solid var(--border);
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--fg-2);
      text-align: center;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .browser-body {
      padding: 18px;
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 210px;
    }
    .preview-scene {
      width: 100%;
      animation: fadeScene 0.25s ease both;
    }
    .preview-scene[hidden] { display: none; }

    /* Mini preview skeletons */
    .skel-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 14px;
    }
    .skel-nav {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .skel-bar {
      height: 8px;
      border-radius: 999px;
      background: var(--subtle-hover);
    }
    .skel-kpis {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 12px;
    }
    .skel-tile {
      padding: 10px;
      border-radius: 8px;
      background: var(--subtle);
      border: 1px solid var(--border);
    }
    .skel-num {
      font-family: var(--mono);
      font-size: 13px;
      font-weight: 600;
      color: var(--fg);
    }
    .skel-bars {
      display: flex;
      align-items: flex-end;
      gap: 6px;
      height: 46px;
      padding-top: 8px;
    }
    .skel-bars span {
      flex: 1;
      border-radius: 4px 4px 2px 2px;
      background: var(--subtle-hover);
    }
    .skel-bars span.is-hi { background: var(--fg); opacity: 0.78; }

    .md-skel-line {
      height: 7px;
      border-radius: 999px;
      background: var(--subtle-hover);
      margin-top: 8px;
    }
    .md-skel-check {
      display: flex;
      align-items: center;
      gap: 7px;
      margin-top: 9px;
      font-size: 11.5px;
      color: var(--fg-2);
    }
    .md-box {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      border: 1px solid var(--border-strong);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 9px;
      color: var(--ok);
    }
    .img-canvas {
      border-radius: 10px;
      border: 1px solid var(--border);
      background-color: var(--subtle);
      background-image: radial-gradient(var(--border-strong) 1px, transparent 1px);
      background-size: 12px 12px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    .img-frame {
      width: 100%;
      max-width: 210px;
      padding: 14px;
      border-radius: 10px;
      background: var(--surface);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
      align-items: center;
    }
    .img-meta {
      font-family: var(--mono);
      font-size: 10.5px;
      color: var(--muted);
    }

    /* Feature Tabs */
    .feature-tabs {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 4px;
      margin-bottom: 18px;
      scrollbar-width: none;
    }
    .feature-tabs::-webkit-scrollbar { display: none; }
    .feature-tab {
      appearance: none;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.15s ease;
    }
    .feature-tab:hover { color: var(--fg); border-color: var(--border-strong); }
    .feature-tab.is-active {
      background: var(--cta-bg);
      border-color: var(--cta-bg);
      color: var(--cta-fg);
    }
    .feature-panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 24px;
      box-shadow: var(--shadow-sm);
    }
    .feature-panel[hidden] { display: none; }
    .feature-split {
      display: grid;
      grid-template-columns: 1.15fr 0.85fr;
      gap: 24px;
      align-items: start;
    }
    .feature-main h3 {
      margin: 0 0 8px;
      font-size: 18px;
      font-weight: 600;
      letter-spacing: -0.02em;
    }
    .feature-main p {
      margin: 0 0 16px;
      font-size: 14px;
      color: var(--fg-2);
    }
    .quota-list {
      display: grid;
      gap: 8px;
    }
    .quota-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      padding: 9px 12px;
      border-radius: 10px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      font-size: 13px;
    }
    .quota-k { color: var(--muted); }
    .quota-v { font-family: var(--mono); font-size: 12.5px; color: var(--fg); text-align: right; }

    .tell-box {
      padding: 16px;
      border-radius: 12px;
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .tell-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .tell-bubble {
      padding: 9px 12px;
      border-radius: 10px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-size: 13px;
      color: var(--fg-2);
    }

    /* Password Lock Preview Card */
    .lock-card {
      padding: 16px;
      border-radius: 12px;
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .lock-url {
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--muted);
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .lock-form {
      display: flex;
      gap: 8px;
      margin-bottom: 12px;
    }
    .lock-input {
      flex: 1;
      min-width: 0;
      padding: 7px 11px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-family: var(--mono);
      font-size: 13px;
      letter-spacing: 0.14em;
      color: var(--fg);
    }
    .lock-btn {
      appearance: none;
      border: 0;
      border-radius: 8px;
      padding: 7px 14px;
      font-size: 12.5px;
      font-weight: 600;
      background: var(--cta-bg);
      color: var(--cta-fg);
      cursor: pointer;
    }
    .lock-btn:hover { opacity: 0.88; }
    .lock-status {
      font-size: 12px;
      color: var(--muted);
      min-height: 18px;
      margin-bottom: 10px;
    }
    .access-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      font-size: 11.5px;
      padding: 3px 9px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--fg-2);
    }

    /* Single Code Block Area (Tab 4 only) */
    .dev-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 14px;
    }
    .dev-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .dev-tab {
      appearance: none;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      padding: 5px 11px;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .dev-tab:hover { color: var(--fg); border-color: var(--border-strong); }
    .dev-tab.is-active {
      background: var(--subtle);
      border-color: var(--border-strong);
      color: var(--fg);
    }
    .code-box {
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface-2);
      overflow: hidden;
    }
    .code-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 13px;
      border-bottom: 1px solid var(--border);
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--muted);
    }
    .copy-mini {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg-2);
      padding: 3px 10px;
      border-radius: 6px;
      font-family: var(--sans);
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
    }
    .copy-mini:hover { border-color: var(--border-strong); color: var(--fg); }
    pre {
      margin: 0;
      padding: 14px 16px;
      overflow-x: auto;
      font-family: var(--mono);
      font-size: 12.5px;
      line-height: 1.65;
      color: var(--fg);
    }
    .mcp-tools {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      margin-top: 14px;
    }
    .mcp-tool {
      padding: 9px 12px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      font-size: 12.5px;
      color: var(--muted);
    }
    .mcp-tool strong {
      display: block;
      font-family: var(--mono);
      font-size: 12px;
      color: var(--fg);
      margin-bottom: 2px;
    }

    /* Self-Host Steps (No pre block) */
    .step-list {
      display: grid;
      gap: 10px;
    }
    .step-row {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 11px 13px;
      border-radius: 10px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      font-size: 13.5px;
    }
    .step-idx {
      width: 20px;
      height: 20px;
      border-radius: 999px;
      background: var(--cta-bg);
      color: var(--cta-fg);
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }

    /* FAQ Accordion */
    .faq-list {
      border-top: 1px solid var(--border);
    }
    .faq-item {
      border-bottom: 1px solid var(--border);
    }
    .faq-btn {
      appearance: none;
      width: 100%;
      background: transparent;
      border: 0;
      padding: 18px 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      text-align: left;
      font-size: 15.5px;
      font-weight: 500;
      color: var(--fg);
      cursor: pointer;
    }
    .faq-btn:hover { color: var(--fg-2); }
    .faq-plus {
      width: 18px;
      height: 18px;
      flex-shrink: 0;
      color: var(--muted);
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .faq-item.is-open .faq-plus { transform: rotate(45deg); color: var(--fg); }
    .faq-body {
      display: grid;
      grid-template-rows: 0fr;
      transition: grid-template-rows 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .faq-item.is-open .faq-body { grid-template-rows: 1fr; }
    .faq-inner { overflow: hidden; }
    .faq-inner p {
      margin: 0 0 18px;
      font-size: 14px;
      color: var(--fg-2);
      line-height: 1.7;
    }

    /* Closing CTA & Footer */
    .closing {
      text-align: left;
      padding: 32px;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: var(--surface-2);
    }
    .closing h2 {
      margin: 0 0 8px;
      font-size: clamp(1.3rem, 2.8vw, 1.65rem);
      font-weight: 600;
      letter-spacing: -0.025em;
    }
    .closing p {
      margin: 0 0 20px;
      color: var(--fg-2);
      font-size: 14.5px;
    }
    .closing-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }
    .btn-ghost {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 11px 18px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-size: 14px;
      font-weight: 500;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .btn-ghost:hover { border-color: var(--border-strong); background: var(--subtle); }

    footer {
      margin-top: clamp(64px, 9vw, 92px);
      padding: 26px 0 48px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 13px;
      color: var(--muted);
    }
    .footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
    }
    .footer-links a:hover { color: var(--fg); }

    .toast {
      position: fixed;
      left: 50%;
      bottom: 24px;
      transform: translateX(-50%) translateY(12px);
      background: var(--cta-bg);
      color: var(--cta-fg);
      padding: 8px 16px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
      z-index: 80;
    }
    .toast.is-show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }

    @keyframes fadeUp {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes fadeScene {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.4; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
      }
      html { scroll-behavior: auto; }
    }
    @media (max-width: 700px) {
      .wrap, .topbar-inner { padding-left: 18px; padding-right: 18px; }
      .top-nav { gap: 10px; }
      .nav-link { font-size: 12.5px; }
      .demo-stage, .feature-split, .mcp-tools { grid-template-columns: 1fr; }
      .closing { padding: 24px 20px; }
    }
    @media (max-width: 520px) {
      .wrap, .topbar-inner { padding-left: 14px; padding-right: 14px; }
      .top-left { gap: 8px; }
      .top-nav { gap: 8px; }
      .sticky-cta { padding: 4px 10px; font-size: 11.5px; }
      .topbar.has-sticky .brand-text { display: none; }
    }
  </style>
</head>
<body>
  <!-- 1. Minimal Sticky Header -->
  <header class="topbar" id="topbar">
    <div class="topbar-inner">
      <div class="top-left">
        <a class="brand" href="/">
          <span class="brand-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
              <path d="M2.5 4.4 8 1.6l5.5 2.8v7.2L8 14.4l-5.5-2.8V4.4Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
              <path d="M8 7.6v6.8M2.5 4.4 8 7.6l5.5-3.2" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
            </svg>
          </span>
          <span class="brand-text">${escapeHtml(SERVICE_NAME)}</span>
        </a>
        <button class="sticky-cta copy-ai-trigger" id="stickyCopyBtn" type="button" data-default-label="复制给 AI" data-copied-label="已复制 ✓">复制给 AI</button>
      </div>
      <nav class="top-nav" aria-label="顶部导航">
        <a class="nav-link" href="/llms.txt">/llms.txt</a>
        <button class="health-pill" id="healthPill" type="button" data-state="checking" title="点击复测 /health 延迟">
          <span class="health-dot" aria-hidden="true"></span>
          <span id="healthText">checking</span>
        </button>
        <a class="nav-link" href="https://github.com/zkl2333/demo-share" target="_blank" rel="noopener noreferrer">GitHub</a>
        <button class="icon-btn" id="themeBtn" type="button" title="切换明暗主题" aria-label="切换明暗主题">
          <svg id="themeIcon" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"></svg>
        </button>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <!-- 2. Hero Section -->
    <section class="hero">
      <div class="status-pill">
        <span class="status-dot" aria-hidden="true"></span>
        <span>${escapeHtml(statusPillText)}</span>
      </div>

      <h1 class="hero-title">
        <span class="hero-line">即时托管</span>
        <span class="hero-line">你的 AI 做的每一个<span class="rotator-pill" id="rotatorPill" aria-live="polite"><span class="rotator-word" id="rotatorWord">${escapeHtml(heroWords[0])}</span></span></span>
        <span class="hero-line">一句话变成在线链接</span>
      </h1>

      <div class="hero-actions" id="heroCta">
        <button class="cta-primary copy-ai-trigger" id="heroCopyBtn" type="button" data-default-label="复制指令发给你的 AI" data-copied-label="去粘贴给你的 Agent ✓">
          <span class="copy-icon" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <rect x="5.2" y="5.2" width="8.3" height="8.3" rx="1.8" stroke="currentColor" stroke-width="1.4"/>
              <path d="M10.8 5.2V3.9A1.4 1.4 0 0 0 9.4 2.5H3.9A1.4 1.4 0 0 0 2.5 3.9v5.5a1.4 1.4 0 0 0 1.4 1.4h1.3" stroke="currentColor" stroke-width="1.4"/>
            </svg>
          </span>
          <span class="check-icon" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <path d="M3.2 8.4 6.5 11.7 13 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </span>
          <span class="cta-label">复制指令发给你的 AI</span>
        </button>
        <a class="cta-link" href="/llms.txt">查看 /llms.txt →</a>
      </div>

      <div class="agents-block">
        <div class="micro-label">WORKS WITH EVERY AGENT</div>
        <div class="agent-row">
          <button class="agent-btn" type="button" data-agent="Claude Code">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.8v12.4M2.6 4.9l10.8 6.2M13.4 4.9 2.6 11.1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
            <span>Claude Code</span>
          </button>
          <button class="agent-btn" type="button" data-agent="Cursor">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 2.5 13 8l-4.6 1.2L7 13.5 3 2.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
            <span>Cursor</span>
          </button>
          <button class="agent-btn" type="button" data-agent="Codex">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2.2" y="2.8" width="11.6" height="10.4" rx="2.4" stroke="currentColor" stroke-width="1.4"/><path d="M5 6.4 6.8 8 5 9.6M8.2 9.8H11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>Codex</span>
          </button>
          <button class="agent-btn" type="button" data-agent="Antigravity">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.2 12.8 13 8 10.6 3.2 13 8 2.2Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
            <span>Antigravity</span>
          </button>
          <button class="agent-btn" type="button" data-agent="OpenClaw">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.2" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 6.8c1-1.2 4-1.2 5 0M6 10.2h4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
            <span>OpenClaw</span>
          </button>
          <button class="agent-btn" type="button" data-agent="Gemini CLI">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2c.7 3.2 2.8 5.3 6 6-3.2.7-5.3 2.8-6 6-.7-3.2-2.8-5.3-6-6 3.2-.7 5.3-2.8 6-6Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>
            <span>Gemini CLI</span>
          </button>
          <button class="agent-btn" type="button" data-agent="Pi">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.2 4.5h9.6M5.8 4.5v7M10.2 4.5v5.6c0 1 .6 1.5 1.4 1.5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/></svg>
            <span>Pi</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 3. Signature Interactive Demo -->
    <section class="section" aria-labelledby="demoHeading">
      <div class="section-head">
        <h2 class="section-title" id="demoHeading">让你的 AI 直接发到 ${safeHost}</h2>
        <p class="section-sub">不需要打开控制台或拖拽上传，告诉你的 Agent 一句话即可出链。</p>
      </div>

      <div class="demo-stage">
        <div class="panel chat-panel">
          <div class="scene-pills" role="tablist" aria-label="演示场景">
            <button class="scene-pill is-active" type="button" role="tab" aria-selected="true" data-scene="html">HTML 原型</button>
            <button class="scene-pill" type="button" role="tab" aria-selected="false" data-scene="md">Markdown 文档</button>
            <button class="scene-pill" type="button" role="tab" aria-selected="false" data-scene="img">图片设计稿</button>
          </div>

          <div class="chat-thread">
            <div class="chat-bubble-user" id="demoPromptText">“${escapeHtml(demoScenes.html.prompt)}”</div>
            <div class="tool-call-pill" id="demoToolPill">
              <span class="pulse-dot" aria-hidden="true"></span>
              <span id="demoMetaText">${escapeHtml(demoScenes.html.meta)}</span>
            </div>
          </div>

          <div class="chat-reply" id="demoReplyText">${escapeHtml(demoScenes.html.reply)}</div>
        </div>

        <div class="panel browser-panel">
          <div class="browser-chrome">
            <div class="traffic-lights" aria-hidden="true">
              <span class="dot-r"></span>
              <span class="dot-y"></span>
              <span class="dot-g"></span>
            </div>
            <div class="address-bar" id="demoBrowserUrl">${escapeHtml(demoScenes.html.url)}</div>
          </div>
          <div class="browser-body">
            <!-- Scene 1: HTML Prototype -->
            <div class="preview-scene" data-preview="html">
              <div class="skel-card">
                <div class="skel-nav">
                  <div class="skel-bar" style="width:72px"></div>
                  <div class="skel-bar" style="width:36px"></div>
                </div>
                <div class="skel-kpis">
                  <div class="skel-tile">
                    <div class="skel-num">98.4%</div>
                    <div class="skel-bar" style="width:52px;margin-top:5px"></div>
                  </div>
                  <div class="skel-tile">
                    <div class="skel-num">0.6s</div>
                    <div class="skel-bar" style="width:44px;margin-top:5px"></div>
                  </div>
                </div>
                <div class="skel-bars" aria-hidden="true">
                  <span style="height:38%"></span>
                  <span style="height:64%"></span>
                  <span style="height:52%"></span>
                  <span class="is-hi" style="height:92%"></span>
                  <span style="height:70%"></span>
                  <span style="height:48%"></span>
                </div>
              </div>
            </div>

            <!-- Scene 2: Markdown Document -->
            <div class="preview-scene" data-preview="md" hidden>
              <div class="skel-card">
                <div class="skel-bar" style="width:58%;height:10px;background:var(--fg);opacity:0.8"></div>
                <div class="md-skel-line" style="width:94%;margin-top:14px"></div>
                <div class="md-skel-line" style="width:82%"></div>
                <div class="md-skel-line" style="width:74%"></div>
                <div class="md-skel-check"><span class="md-box">✓</span><span>自动防 XSS 排版与代码块高亮</span></div>
                <div class="md-skel-check"><span class="md-box">✓</span><span>支持 <code>?raw=1</code> 直取原文</span></div>
              </div>
            </div>

            <!-- Scene 3: Image Design -->
            <div class="preview-scene" data-preview="img" hidden>
              <div class="img-canvas">
                <div class="img-frame">
                  <svg width="46" height="34" viewBox="0 0 46 34" fill="none" aria-hidden="true">
                    <rect x="1" y="1" width="44" height="32" rx="6" stroke="currentColor" stroke-width="1.5" opacity="0.35"/>
                    <circle cx="14" cy="12" r="3.5" fill="currentColor" opacity="0.35"/>
                    <path d="M7 27l9.5-9.5 6.5 6 6-7.5 10 11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>
                  </svg>
                  <div class="skel-bar" style="width:68%"></div>
                </div>
                <div class="img-meta">1440 × 900 · ?raw=1</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 4. Interactive Feature Tabs -->
    <section class="section" aria-labelledby="featuresHeading">
      <div class="section-head">
        <h2 class="section-title" id="featuresHeading">不止一个链接，开箱即用</h2>
        <p class="section-sub">从匿名试玩、密码访问、Markdown 自动阅读到 Remote MCP 与自托管，一套全齐。</p>
      </div>

      <div class="feature-tabs" role="tablist" aria-label="核心特性">
        <button class="feature-tab is-active" type="button" role="tab" aria-selected="true" data-ftab="auth">${isAnon ? "免 Token 匿名" : "管理员专属"}</button>
        <button class="feature-tab" type="button" role="tab" aria-selected="false" data-ftab="access">密码与过期</button>
        <button class="feature-tab" type="button" role="tab" aria-selected="false" data-ftab="viewer">Markdown &amp; 图片</button>
        <button class="feature-tab" type="button" role="tab" aria-selected="false" data-ftab="dev">MCP &amp; CLI</button>
        <button class="feature-tab" type="button" role="tab" aria-selected="false" data-ftab="selfhost">3 分钟自建 ($0)</button>
      </div>

      <!-- Tab 1: Auth / Quotas -->
      <div class="feature-panel" data-fpanel="auth">
        <div class="feature-split">
          <div class="feature-main">
            <h3>${isAnon ? "免 Token 匿名发布，零门槛即发即用" : "私有管理员模式，全接口 API_TOKEN 鉴权"}</h3>
            <p>${
              isAnon
                ? "当前实例已开放匿名通道，无需申请账号或 Token，每次创建自动签发一次性 editToken（仅存加盐 SHA-256 哈希），安全隔离。"
                : "当前实例已关闭匿名发布（PUBLIC_UPLOAD = off），所有上传与列表接口均由管理员 API_TOKEN 守护。"
            }</p>
            <div class="quota-list">
              ${
                isAnon
                  ? `<div class="quota-row"><span class="quota-k">匿名有效期</span><span class="quota-v">${escapeHtml(publicUpload.maxTtl)} 自动回收</span></div>
                     <div class="quota-row"><span class="quota-k">容量与文件数</span><span class="quota-v">${escapeHtml(anonMaxDemoText)} / 单文件 ${escapeHtml(anonMaxFileText)} / ${publicUpload.maxFiles} 文件</span></div>
                     <div class="quota-row"><span class="quota-k">防刷与准入</span><span class="quota-v">${escapeHtml(anonRateText)} · ${escapeHtml(anonPassText)}</span></div>
                     <div class="quota-row"><span class="quota-k">更新隔离</span><span class="quota-v">随机 8 位 slug + editToken 原地更新</span></div>`
                  : `<div class="quota-row"><span class="quota-k">管理员配额</span><span class="quota-v">${escapeHtml(maxDemoText)} / 单文件 ${escapeHtml(maxFileText)} / ${limits.maxFiles} 文件</span></div>
                     <div class="quota-row"><span class="quota-k">TTL 策略</span><span class="quota-v">${escapeHtml(adminPolicyLine)}</span></div>
                     <div class="quota-row"><span class="quota-k">匿名试玩</span><span class="quota-v">已关闭（可在自建实例一键开启）</span></div>`
              }
            </div>
          </div>
          <div class="tell-box">
            <div class="micro-label">TELL YOUR AGENT</div>
            <div class="tell-list">
              <div class="tell-bubble">“把这个 HTML 原型发到 ${safeHost}”</div>
              <div class="tell-bubble">“用刚才返回的 editToken 原地更新这个链接”</div>
              <div class="tell-bubble">“帮我删掉刚才那个临时预览页面”</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Tab 2: Access Control -->
      <div class="feature-panel" data-fpanel="access" hidden>
        <div class="feature-split">
          <div class="feature-main">
            <h3>单页密码门禁与 TTL 到期物理销毁</h3>
            <p>支持随时为单个链接加上访问密码（服务端 HMAC Cookie 会话校验），也可设定精确有效期，到期后自动返回 410 并由 Cron 清理 R2 文件。</p>
            <div class="lock-card">
              <div class="lock-url">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.8" rx="1.6" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" stroke-width="1.4"/></svg>
                <span>${safeHost}/client-view/</span>
              </div>
              <div class="lock-form">
                <input class="lock-input" id="demoLockInput" type="password" value="888888" aria-label="演示密码输入框" readonly />
                <button class="lock-btn" id="demoUnlockBtn" type="button">Unlock</button>
              </div>
              <div class="lock-status" id="demoLockStatus">此页面已开启密码保护（HMAC HttpOnly Cookie）</div>
              <div class="access-chips">
                <span class="chip">公开访问</span>
                <span class="chip">密码门禁</span>
                <span class="chip">TTL 到期 410</span>
              </div>
            </div>
          </div>
          <div class="tell-box">
            <div class="micro-label">TELL YOUR AGENT</div>
            <div class="tell-list">
              <div class="tell-bubble">“给这个原型加个访问密码 8888”</div>
              <div class="tell-bubble">“设置 24 小时后自动失效”</div>
              <div class="tell-bubble">“清除密码，改成公开访问”</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Tab 3: Auto-Viewer -->
      <div class="feature-panel" data-fpanel="viewer" hidden>
        <div class="feature-split">
          <div class="feature-main">
            <h3>Markdown 与图片上传即渲染，无需写 HTML</h3>
            <p>单独发布 <code>.md</code> 或图片文件时，Worker 会在边缘侧自动套用干净无外链的阅读器或居中画布，并在同一地址保留原文件直出通道。</p>
            <div class="quota-list">
              <div class="quota-row"><span class="quota-k">.md / .markdown</span><span class="quota-v">防 XSS 排版阅读页（表格/任务/代码块）</span></div>
              <div class="quota-row"><span class="quota-k">PNG / JPG / SVG / WebP</span><span class="quota-v">自适应居中画布 + 缩放预览</span></div>
              <div class="quota-row"><span class="quota-k">?raw=1 或 /文件名</span><span class="quota-v">独立缓存直出原始字节与 MIME 类型</span></div>
            </div>
          </div>
          <div class="tell-box">
            <div class="micro-label">TELL YOUR AGENT</div>
            <div class="tell-list">
              <div class="tell-bubble">“把这份 report.md 发成在线阅读页”</div>
              <div class="tell-bubble">“把设计稿 mockup.png 发个临时链接”</div>
              <div class="tell-bubble">“给我这张图的 ?raw=1 原图直链”</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Tab 4: MCP & CLI (ONLY code block area on the page) -->
      <div class="feature-panel" data-fpanel="dev" hidden>
        <div class="dev-header">
          <div class="dev-tabs" role="tablist" aria-label="开发者接入方式">
            ${devSubTabsHtml}
          </div>
          <span class="chip">Streamable HTTP · Node.js &gt;= 20</span>
        </div>
        <div class="code-box">
          <div class="code-bar">
            <span id="devCodeLabel">${escapeHtml(initialDevLabel)}</span>
            <button class="copy-mini" id="devCopyBtn" type="button">复制</button>
          </div>
          <pre id="devCodeBody">${escapeHtml(initialDevCode)}</pre>
        </div>
        <div class="mcp-tools">
          <div class="mcp-tool"><strong>publish_html</strong>发布单页完整 HTML 为 <code>index.html</code></div>
          <div class="mcp-tool"><strong>publish_files</strong>批量发布目录、Markdown 或图片（支持 <code>base64</code>）</div>
          <div class="mcp-tool"><strong>list_demos</strong>列出全部已发布链接（仅限管理员 <code>API_TOKEN</code>）</div>
          <div class="mcp-tool"><strong>delete_demo</strong>按 <code>slug</code> 删除并清理 R2 对象</div>
        </div>
      </div>

      <!-- Tab 5: Self-Host in 3 Minutes -->
      <div class="feature-panel" data-fpanel="selfhost" hidden>
        <div class="feature-split">
          <div class="feature-main">
            <h3>MIT 开源，3 分钟部署到自己的 Cloudflare</h3>
            <p>零运行时依赖，跑在 Cloudflare Workers + R2 免费额度上即可长期 $0 运行，还内置海外慢 CDN 预检告警。</p>
            <div class="step-list">
              <div class="step-row">
                <span class="step-idx">1</span>
                <div>克隆仓库：<code>git clone https://github.com/zkl2333/demo-share.git</code></div>
              </div>
              <div class="step-row">
                <span class="step-idx">2</span>
                <div>一键初始化：运行 <code>npm run setup</code>，交互式完成域名绑定、R2 建桶、匿名/私有模式选择与密钥部署。</div>
              </div>
              <div class="step-row">
                <span class="step-idx">3</span>
                <div>国内秒开体检：发布前跑 <code>demo-share check</code> 自动拦截 <code>fonts.googleapis.com</code> 等慢外链，保证微信与国内访问流畅。</div>
              </div>
            </div>
          </div>
          <div class="tell-box">
            <div class="micro-label">TELL YOUR AGENT</div>
            <div class="tell-list">
              <div class="tell-bubble">“克隆 demo-share 并引导我运行 npm run setup”</div>
              <div class="tell-bubble">“发布 dist 目录前先用 demo-share check 体检外链”</div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 5. Minimal Accordion FAQ -->
    <section class="section" aria-labelledby="faqHeading">
      <div class="section-head">
        <h2 class="section-title" id="faqHeading">常见问题</h2>
      </div>
      <div class="faq-list">
        ${faqItems
          .map(
            (item) => `<div class="faq-item">
          <button class="faq-btn" type="button" aria-expanded="false">
            <span>${escapeHtml(item.q)}</span>
            <svg class="faq-plus" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </button>
          <div class="faq-body">
            <div class="faq-inner"><p>${escapeHtml(item.a)}</p></div>
          </div>
        </div>`,
          )
          .join("\n        ")}
      </div>
    </section>

    <!-- 6. Closing CTA -->
    <section class="section">
      <div class="closing">
        <h2>把下一个想法，直接变成在线链接。</h2>
        <p>复制给你的任意 Coding Agent，几秒钟后即可在手机、微信或浏览器里直接打开。</p>
        <div class="closing-actions">
          <button class="cta-primary copy-ai-trigger" type="button" data-default-label="复制指令发给你的 AI" data-copied-label="去粘贴给你的 Agent ✓">
            <span class="copy-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                <rect x="5.2" y="5.2" width="8.3" height="8.3" rx="1.8" stroke="currentColor" stroke-width="1.4"/>
                <path d="M10.8 5.2V3.9A1.4 1.4 0 0 0 9.4 2.5H3.9A1.4 1.4 0 0 0 2.5 3.9v5.5a1.4 1.4 0 0 0 1.4 1.4h1.3" stroke="currentColor" stroke-width="1.4"/>
              </svg>
            </span>
            <span class="check-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                <path d="M3.2 8.4 6.5 11.7 13 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </span>
            <span class="cta-label">复制指令发给你的 AI</span>
          </button>
          <a class="btn-ghost" href="https://github.com/zkl2333/demo-share" target="_blank" rel="noopener noreferrer">GitHub (MIT) ↗</a>
        </div>
      </div>
    </section>

    <!-- 7. Footer -->
    <footer>
      <span>${escapeHtml(SERVICE_NAME)} v${escapeHtml(SERVICE_VERSION)} · MIT License</span>
      <div class="footer-links">
        <a href="/llms.txt">/llms.txt</a>
        <a href="/health">/health</a>
        <a href="https://github.com/zkl2333/demo-share" target="_blank" rel="noopener noreferrer">GitHub</a>
      </div>
    </footer>
  </main>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>

  <script>
    (function () {
      var AI_PROMPT = ${safeJsonForScript(aiPrompt)};
      var HERO_WORDS = ${safeJsonForScript(heroWords)};
      var DEMO_SCENES = ${safeJsonForScript(demoScenes)};
      var DEV_CODE_MAP = ${safeJsonForScript(devCodePayloads)};

      var toast = document.getElementById("toast");
      var topbar = document.getElementById("topbar");
      var stickyCopyBtn = document.getElementById("stickyCopyBtn");
      var heroCta = document.getElementById("heroCta");
      var themeBtn = document.getElementById("themeBtn");
      var themeIcon = document.getElementById("themeIcon");
      var healthPill = document.getElementById("healthPill");
      var healthText = document.getElementById("healthText");

      var toastTimer = null;
      function showToast(msg) {
        if (!toast) return;
        toast.textContent = msg;
        toast.classList.add("is-show");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
          toast.classList.remove("is-show");
        }, 2000);
      }

      function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
          return navigator.clipboard.writeText(text);
        }
        return new Promise(function (resolve, reject) {
          var ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          var ok = false;
          try { ok = document.execCommand("copy"); } catch (e) {}
          document.body.removeChild(ta);
          if (ok) resolve(); else reject(new Error("Copy failed"));
        });
      }

      // Copy for AI CTA buttons
      document.querySelectorAll(".copy-ai-trigger").forEach(function (btn) {
        btn.addEventListener("click", function () {
          copyText(AI_PROMPT).then(function () {
            var labelEl = btn.querySelector(".cta-label");
            var defLabel = btn.getAttribute("data-default-label") || "";
            var copiedLabel = btn.getAttribute("data-copied-label") || "已复制 ✓";
            btn.classList.add("is-copied");
            if (labelEl) labelEl.textContent = copiedLabel;
            else btn.textContent = copiedLabel;
            showToast("已复制，直接粘贴给你的 Agent 即可");
            clearTimeout(btn._copyTimer);
            btn._copyTimer = setTimeout(function () {
              btn.classList.remove("is-copied");
              if (labelEl) labelEl.textContent = defLabel;
              else btn.textContent = defLabel;
            }, 2200);
          }).catch(function () {
            showToast("剪贴板不可用，请打开 /llms.txt 复制");
          });
        });
      });

      // Agent strip buttons
      document.querySelectorAll("[data-agent]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var agentName = btn.getAttribute("data-agent") || "Agent";
          copyText(AI_PROMPT).then(function () {
            showToast("已复制，粘贴到 " + agentName + " 即可");
          }).catch(function () {
            showToast("剪贴板不可用，请打开 /llms.txt 复制");
          });
        });
      });

      // Sticky header CTA visibility on scroll
      function syncSticky() {
        var scrolled = window.scrollY > 12;
        if (topbar) topbar.classList.toggle("is-scrolled", scrolled);
        if (heroCta && stickyCopyBtn) {
          var rect = heroCta.getBoundingClientRect();
          var showSticky = rect.bottom < 56;
          stickyCopyBtn.classList.toggle("is-visible", showSticky);
          if (topbar) topbar.classList.toggle("has-sticky", showSticky);
        }
      }
      window.addEventListener("scroll", syncSticky, { passive: true });
      syncSticky();

      // Hero rotating pill word (every 2.4s)
      var rotatorPill = document.getElementById("rotatorPill");
      var rotatorWord = document.getElementById("rotatorWord");
      var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (rotatorPill && rotatorWord && HERO_WORDS.length > 1) {
        var wordIdx = 0;
        var measureWordWidth = function (txt) {
          var probe = document.createElement("span");
          probe.style.cssText = "position:fixed;visibility:hidden;white-space:nowrap;pointer-events:none;";
          probe.style.font = getComputedStyle(rotatorWord).font;
          probe.textContent = txt;
          document.body.appendChild(probe);
          var w = Math.ceil(probe.getBoundingClientRect().width);
          document.body.removeChild(probe);
          var cs = getComputedStyle(rotatorPill);
          return w + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2;
        };
        rotatorPill.style.width = measureWordWidth(HERO_WORDS[0]) + "px";
        setInterval(function () {
          wordIdx = (wordIdx + 1) % HERO_WORDS.length;
          var nextWord = HERO_WORDS[wordIdx];
          if (reducedMotion) {
            rotatorWord.textContent = nextWord;
            rotatorPill.style.width = measureWordWidth(nextWord) + "px";
            return;
          }
          rotatorWord.classList.add("is-leaving");
          rotatorPill.style.width = measureWordWidth(nextWord) + "px";
          setTimeout(function () {
            rotatorWord.classList.remove("is-leaving");
            rotatorWord.classList.add("is-entering");
            rotatorWord.textContent = nextWord;
            void rotatorWord.offsetWidth;
            rotatorWord.classList.remove("is-entering");
          }, 260);
        }, 2400);
      }

      // Signature interactive demo switcher
      var demoPromptText = document.getElementById("demoPromptText");
      var demoMetaText = document.getElementById("demoMetaText");
      var demoReplyText = document.getElementById("demoReplyText");
      var demoBrowserUrl = document.getElementById("demoBrowserUrl");
      var demoToolPill = document.getElementById("demoToolPill");
      document.querySelectorAll("[data-scene]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = btn.getAttribute("data-scene");
          var scene = key && DEMO_SCENES[key];
          if (!scene) return;
          document.querySelectorAll("[data-scene]").forEach(function (b) {
            var active = b === btn;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-selected", String(active));
          });
          if (demoToolPill) {
            demoToolPill.classList.add("is-pulsing");
            setTimeout(function () { demoToolPill.classList.remove("is-pulsing"); }, 160);
          }
          if (demoPromptText) demoPromptText.textContent = "“" + scene.prompt + "”";
          if (demoMetaText) demoMetaText.textContent = scene.meta;
          if (demoReplyText) demoReplyText.textContent = scene.reply;
          if (demoBrowserUrl) demoBrowserUrl.textContent = scene.url;
          document.querySelectorAll("[data-preview]").forEach(function (el) {
            el.hidden = el.getAttribute("data-preview") !== key;
          });
        });
      });

      // 5 Feature Tabs
      document.querySelectorAll("[data-ftab]").forEach(function (tab) {
        tab.addEventListener("click", function () {
          var key = tab.getAttribute("data-ftab");
          if (!key) return;
          document.querySelectorAll("[data-ftab]").forEach(function (t) {
            var active = t === tab;
            t.classList.toggle("is-active", active);
            t.setAttribute("aria-selected", String(active));
          });
          document.querySelectorAll("[data-fpanel]").forEach(function (panel) {
            panel.hidden = panel.getAttribute("data-fpanel") !== key;
          });
        });
      });

      // Interactive mini password preview in Tab 2
      var demoUnlockBtn = document.getElementById("demoUnlockBtn");
      var demoLockStatus = document.getElementById("demoLockStatus");
      var demoLockInput = document.getElementById("demoLockInput");
      if (demoUnlockBtn && demoLockStatus && demoLockInput) {
        var demoUnlocked = false;
        demoUnlockBtn.addEventListener("click", function () {
          demoUnlocked = !demoUnlocked;
          if (demoUnlocked) {
            demoUnlockBtn.textContent = "Locked ↺";
            demoLockInput.type = "text";
            demoLockInput.value = "unlocked";
            demoLockStatus.textContent = "已签名下发 HttpOnly Cookie · 校验通过 ✓";
            demoLockStatus.style.color = "var(--ok)";
          } else {
            demoUnlockBtn.textContent = "Unlock";
            demoLockInput.type = "password";
            demoLockInput.value = "888888";
            demoLockStatus.textContent = "此页面已开启密码保护（HMAC HttpOnly Cookie）";
            demoLockStatus.style.color = "";
          }
        });
      }

      // Single code block switcher (Tab 4)
      var devCodeLabel = document.getElementById("devCodeLabel");
      var devCodeBody = document.getElementById("devCodeBody");
      var devCopyBtn = document.getElementById("devCopyBtn");
      document.querySelectorAll("[data-dev-tab]").forEach(function (tab) {
        tab.addEventListener("click", function () {
          var key = tab.getAttribute("data-dev-tab");
          var item = key && DEV_CODE_MAP[key];
          if (!item || !devCodeBody || !devCodeLabel) return;
          document.querySelectorAll("[data-dev-tab]").forEach(function (t) {
            var active = t === tab;
            t.classList.toggle("is-active", active);
            t.setAttribute("aria-selected", String(active));
          });
          devCodeLabel.textContent = item.label;
          devCodeBody.textContent = item.code;
        });
      });
      if (devCopyBtn && devCodeBody) {
        devCopyBtn.addEventListener("click", function () {
          copyText(devCodeBody.textContent || "").then(function () {
            devCopyBtn.textContent = "已复制 ✓";
            showToast("代码已复制");
            clearTimeout(devCopyBtn._t);
            devCopyBtn._t = setTimeout(function () { devCopyBtn.textContent = "复制"; }, 1800);
          }).catch(function () {
            showToast("请手动选择复制");
          });
        });
      }

      // FAQ Accordion
      document.querySelectorAll(".faq-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var item = btn.closest(".faq-item");
          if (!item) return;
          var willOpen = !item.classList.contains("is-open");
          item.classList.toggle("is-open", willOpen);
          btn.setAttribute("aria-expanded", String(willOpen));
        });
      });

      // Theme Toggle
      function getEffectiveTheme() {
        var explicit = document.documentElement.getAttribute("data-theme");
        if (explicit === "dark" || explicit === "light") return explicit;
        return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      }
      function renderThemeIcon() {
        if (!themeIcon) return;
        var dark = getEffectiveTheme() === "dark";
        themeIcon.innerHTML = dark
          ? '<path d="M12.8 10A5.4 5.4 0 0 1 6 3.2a5.5 5.5 0 1 0 6.8 6.8Z" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"/>'
          : '<circle cx="8" cy="8" r="3.1" stroke="currentColor" stroke-width="1.45"/><path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M12.5 3.5l-1 1M4.5 11.5l-1 1" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>';
      }
      renderThemeIcon();
      if (themeBtn) {
        themeBtn.addEventListener("click", function () {
          var next = getEffectiveTheme() === "dark" ? "light" : "dark";
          document.documentElement.setAttribute("data-theme", next);
          try { localStorage.setItem("demo-share-theme", next); } catch (e) {}
          renderThemeIcon();
        });
      }

      // Live /health latency probe
      function checkHealth() {
        if (!healthPill || !healthText) return;
        healthPill.setAttribute("data-state", "checking");
        healthText.textContent = "ping…";
        var t0 = performance.now();
        fetch("/health", { cache: "no-store" })
          .then(function (res) {
            var ms = Math.max(1, Math.round(performance.now() - t0));
            if (!res.ok) throw new Error("HTTP " + res.status);
            return res.json().then(function () { return ms; });
          })
          .then(function (ms) {
            healthPill.setAttribute("data-state", "online");
            healthText.textContent = "Online · " + ms + "ms";
          })
          .catch(function () {
            healthPill.setAttribute("data-state", "offline");
            healthText.textContent = "offline";
          });
      }
      if (healthPill) healthPill.addEventListener("click", checkHealth);
      checkHealth();
    })();
  </script>
</body>
</html>`;
}
