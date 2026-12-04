# EdgeDrop

[English](./README.md) | 简体中文

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Cloudflare Workers + R2](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20R2-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/)
[![MCP Ready](https://img.shields.io/badge/MCP-Streamable%20HTTP-6366F1)](https://modelcontextprotocol.io/)
[![Zero-Dep CLI](https://img.shields.io/badge/CLI-Node.js%20%3E%3D20%20零依赖-339933?logo=node.js&logoColor=white)](#cli-命令速查)

**EdgeDrop 是基于 Cloudflare Workers + R2 的 MIT 开源自托管 AI 产物即时发布站——通过 CLI、Agent Skill、REST API 或原生 Remote MCP，将 HTML 原型、静态目录、Markdown 文档与图片一键变成可分享链接。**

无需新建 Git 仓库、无需等待 CI 构建，一条命令或一次工具调用即可出链，并在访问 Markdown 或图片时自动呈现清爽的阅读与画布预览页。

---

## 为什么选择 EdgeDrop？

| 能力维度 | EdgeDrop（MIT 开源自托管） | 闭源静态托管 SaaS | Vercel / GitHub Pages |
| --- | --- | --- | --- |
| 开源协议与可控性 | **MIT 开源，100% 运行在自己的 Cloudflare** | 闭源 SaaS | 托管平台（Git / CI 驱动） |
| 自定义域名与成本 | **自有域名 · Cloudflare 免费额度 $0 起步** | 厂商子域（自定义域名通常付费） | 支持自定义域名 |
| 一条命令 / AI 即时出链 | **支持（< 1 秒，CLI / REST / Remote MCP）** | 支持（CLI / Skill / API） | 需建仓 + 构建部署 |
| 超大文件 / 构建产物 | 受 Worker 请求体与单页配额限制（默认 20 MiB） | 部分支持预签名直传超大文件 | 受 Git / 构建上限约束 |
| 站点域隔离 | 同一域名下 `/:slug/` 路径隔离 | 通常为独立子域隔离 | 每个项目独立子域 |
| 原生 Remote MCP（`/mcp`） | **内置 Streamable HTTP（支持免 Token 匿名或管理员）** | 外部 CLI / API 接入 | 不支持 |
| 隐私安全的公开统计（`/api/stats`） | **内置聚合计数、R2 用量条与实时 POP 延迟（零列表泄露）** | 较少提供 | 不支持 |
| Markdown 与图片自动预览 | **内置防 XSS 阅读页与画布预览（`?raw=1` 取原文件）** | 静态文件直出 | 静态文件直出 |
| 单页密码门禁 | **内置（`--password`，加盐 SHA-256 + HMAC Cookie）** | 较少支持 | 付费 / 企业版 |
| 国内慢 CDN 外链体检 | **内置（`edgedrop check` + 服务端提醒）** | 不支持 | 不支持 |
| 过期自毁与 R2 物理回收 | **内置（`--ttl`，`410 Gone`，每日 Cron 清理）** | 固定匿名时效 / 账号持久 | 需手动删除 |

---

## 架构概览

```mermaid
flowchart LR
    Agent["AI Agent<br/>(Claude / Cursor / Antigravity)"] -->|Remote MCP /mcp| Worker
    Agent -->|Agent Skill| CLI["零依赖 CLI<br/>(edgedrop)"]
    Dev["开发者"] --> CLI
    CLI -->|REST API /api/*| Worker["Cloudflare Worker<br/>(鉴权 · 自动预览 · 聚合统计 · 密码门禁 · MCP)"]
    Worker <--> R2[("Cloudflare R2<br/>demos/&lt;slug&gt;/_meta.json<br/>demos/&lt;slug&gt;/files/*<br/>system/stats.json")]
    Viewer["访问者浏览器"] -->|HTTPS GET /:slug/| Worker
```

### 目录结构

```text
edgedrop/
├── web/                        # 官网引导页（React 19 + Tailwind CSS v4 + shadcn/ui Base UI + Lucide）
│   ├── src/
│   │   ├── components/         # 状态统计条、交互演示窗、特性 Tabs、FAQ 手风琴与 UI 基础组件
│   │   ├── lib/                # 首屏注入配置读取与格式化工具
│   │   ├── App.tsx             # 首页主布局与实时状态刷新
│   │   └── index.css           # Tailwind v4 设计变量（零外部字体/CDN）
│   ├── components.json         # shadcn/ui（Base UI + Tailwind v4）配置
│   ├── vite.config.ts          # 静态资源打包至 dist/_home/*
│   └── package.json
├── worker/                     # Cloudflare Worker（TypeScript，零运行时依赖）
│   ├── src/
│   │   ├── index.ts            # 路由分发：/、/_home/* 资产、/api/stats、/llms.txt、Edge Cache、自动预览、/api/*、/mcp 与 Cron
│   │   ├── stats.ts            # 隐私安全的聚合统计（60s 边缘缓存 + R2 system/stats.json 累计计数器）
│   │   ├── llms.ts             # 原生 GET /llms.txt（AI Agent 直读 Markdown 规范端点）
│   │   ├── viewer.ts           # 纯内联防 XSS 的 Markdown 阅读页与图片画布预览（?raw=1 跳过）
│   │   ├── cache.ts            # Cloudflare caches.default 规范键（区分 ?raw=1）与主动失效
│   │   ├── rateLimit.ts        # 基于 caches.default 的单 POP 轻量级 IP 每小时限频
│   │   ├── storage.ts          # R2 读写、管理员/匿名隔离、配额硬上限、TTL 策略与清理
│   │   ├── mcp.ts              # Streamable HTTP JSON-RPC 2.0 MCP 服务（匿名 + 管理员）
│   │   ├── crypto.ts           # 恒定时间鉴权、editToken（ede_*）与加盐 SHA-256、HMAC-SHA256 Cookie
│   │   ├── pages.ts            # 内置 400 / 404 / 410 / 密码输入页（无外链纯内联）
│   │   ├── utils.ts            # MIME 推断、内容协商、路径防护、TTL 解析、慢 CDN 扫描
│   │   └── types.ts            # 类型定义
│   ├── wrangler.example.toml   # Wrangler 配置模板（真实 wrangler.toml 已加入 .gitignore）
│   ├── package.json
│   └── tsconfig.json
├── cli/
│   └── edgedrop.mjs            # 纯 Node.js >= 20 ESM 零依赖 CLI
├── scripts/
│   └── setup.mjs               # 交互式一键部署脚本（支持 --dry-run、--public-upload、--passcode）
├── skills/
│   └── edgedrop/
│       └── SKILL.md            # 标准 Agent Skill 定义
├── examples/
│   └── hello.html              # 零外链轻量交互示例页
├── package.json
└── LICENSE
```

---

## 3 分钟一键部署

### 前置条件

- **Node.js >= 20**
- 一个已开通 R2 且托管了自定义域名的 **Cloudflare 账号**
- 本地已登录 Wrangler（`cd worker && npm install && npx wrangler login`）

### 交互式初始化

```bash
git clone https://github.com/zkl2333/edgedrop.git
cd edgedrop
npm run setup
```

`npm run setup` 会引导完成以下步骤：
1. 输入自定义子域名（如 `drop.example.com`）、R2 存储桶名（默认 `edgedrop`）与 Worker 名称（默认 `edgedrop`）
2. 选择开放模式：`anonymous`（免 Token 24h 试玩，可选设置共享暗号 `ANON_PASSCODE`）或 `off`（纯私有管理员模式）
3. 基于模板生成 gitignored 的 `worker/wrangler.toml` 并创建 R2 存储桶
4. 生成 32 字节随机 hex `API_TOKEN`（及可选 `ANON_PASSCODE`），通过 stdin 管道传给 `wrangler secret put`，并将管理配置以 `0600` 权限写入 `~/.config/edgedrop/config.json`（全程不打印明文密钥）
5. 部署 Worker 与静态首页，并按需安装 `~/.local/bin/edgedrop` 与 `~/.agents/skills/edgedrop/SKILL.md`

> 想先零副作用演练执行计划？
> ```bash
> node scripts/setup.mjs --dry-run --yes --domain drop.example.com
> ```

### 访问首页 `/`、`/api/stats` 与 `/llms.txt`，发布第一个示例页

部署完成后，访问 `https://drop.example.com/` 即可看到原生引导页与实时状态统计栏（边缘 POP 节点、RTT 延迟、累计发布、当前在线、R2 空间进度条与每日清理计划，绝不泄露任何 slug 或页面列表），以及一键「复制指令发给你的 AI」按钮（指向 `https://drop.example.com/llms.txt`）。

```bash
edgedrop ./examples/hello.html --slug hello --title "Hello EdgeDrop"
```

---

## Markdown 与图片自动美观预览（Auto-Viewer）

直接发布单个 `.md` / `.markdown` 文档或图片（`.png`、`.jpg`、`.jpeg`、`.webp`、`.gif`、`.svg`）时，CLI 会保留清理后的原文件名作为 `entry`（单文件 `.html`/`.htm` 仍自动映射为 `index.html`）：

- **访问入口 `GET /:slug/`**：
  - **Markdown**：渲染纯内联零外链、严格防 XSS 的阅读页，支持 H1–H6 标题、GFM 表格、带复制按钮的围栏代码块、有序/无序/任务列表、引用块、链接（仅放行 `http://`、`https://`、`mailto:`、`#`、`/`、`./`，拦截 `javascript:` / `data:`）、图片、明暗主题切换、**「复制 Markdown」**与**「原始文件 (`?raw=1`)」**。
  - **图片**：渲染自适应高清画布，支持图片尺寸展示、明暗切换、透明棋盘格背景开关、适应屏幕 ↔ 100% 原尺寸缩放切换、**「打开原图 (`?raw=1`)」**与**「下载」**。
- **获取原始文件（`GET /:slug/?raw=1` 或 `GET /:slug/<filename>`）**：一律直接返回 R2 原始字节与原始 MIME 类型（`text/markdown`、`image/png`、`image/svg+xml` 等），且 Edge Cache 对 `/:slug/` 与 `/:slug/?raw=1` 使用独立规范缓存键，互不污染。
- **无缝兼容密码门禁**：启用 `--password` 后，预览页壳与 `./<filename>` 共用 `Path=/<slug>/` 解锁 Cookie，未解锁一律返回 `401`。

---

## CLI 命令速查

```bash
# 1. 免 Token 匿名发布（当服务端 PUBLIC_UPLOAD="anonymous" 时）
#    editToken 自动保存至 ~/.config/edgedrop/edit-tokens.json（0600），后续更新/删除自动附带
edgedrop ./prototype.html --url https://drop.example.com
edgedrop ./prototype.html --url https://drop.example.com --slug <returned-slug>
edgedrop delete <returned-slug> --url https://drop.example.com

#    若服务端配置了暗号或需显式指定 editToken
edgedrop ./prototype.html --url https://drop.example.com --passcode <passcode>
edgedrop delete <returned-slug> --url https://drop.example.com --edit-token <ede_...>

# 2. 管理员模式：发布 HTML / Markdown / 图片 / 静态目录
edgedrop ./prototype.html --slug my-proto --title "交互原型"
edgedrop ./report.md --title "架构评审纪要"
edgedrop ./mockup.png --ttl 7d
edgedrop ./dist --slug dashboard-poc --entry index.html

# 3. 有效期与单页密码门禁
edgedrop ./preview.html --slug sprint-review --ttl 7d
edgedrop ./secret.html --slug client-preview --password "your-passphrase"
edgedrop ./secret.html --slug client-preview --clear-password

# 4. 慢 CDN 预检、列表（管理员）、删除、JSON 输出
edgedrop check ./dist
edgedrop list --json
edgedrop delete my-proto
```

### 配置查找优先级

1. 命令行参数：`--url`、`--edit-token`、`--passcode`
2. 环境变量：`EDGEDROP_URL`、`EDGEDROP_TOKEN`、`EDGEDROP_PASSCODE`
3. `EDGEDROP_CONFIG` 指定的 JSON 文件路径
4. `os.homedir()` → `~/.config/edgedrop/config.json`（与 `edit-tokens.json`，权限 `0600`）
5. 回退 `os.userInfo().homedir` → `<真实用户目录>/.config/edgedrop/`（兼容隔离 `$HOME` 的 Agent 沙箱）

---

## Remote MCP 接入

Worker 在 `POST https://drop.example.com/mcp` 暴露标准 **Streamable HTTP MCP** 接口：

- 开启 `PUBLIC_UPLOAD = "anonymous"` 时可免 `Authorization` 头直接匿名试用（返回单条 `editToken`，`list_demos` 仅限管理员）。
- 传入 `Authorization: Bearer <YOUR_API_TOKEN>` 可解锁管理员配额、自定义 slug、更长 TTL 与 `list_demos`。

| 工具名 | 说明 |
| --- | --- |
| `publish_html` | 发布单页完整 HTML 为 `index.html`（支持 `slug`、`title`、`ttl`、`password`、`clearPassword`、`editToken`、`passcode`） |
| `publish_files` | 批量发布多文件、Markdown 或图片（支持 `utf8`/`base64`、指定 `entry`、`editToken`、`passcode`） |
| `list_demos` | 列出所有已发布页面（**仅限管理员 `API_TOKEN`**） |
| `delete_demo` | 按 `slug` 删除页面及 R2 对象（管理员 Token 或匿名模式下对应的 `editToken`） |

```json
{
  "mcpServers": {
    "edgedrop": {
      "type": "http",
      "url": "https://drop.example.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_API_TOKEN>"
      }
    }
  }
}
```

_（在开放 `PUBLIC_UPLOAD = "anonymous"` 的实例上匿名试用时可省略 `headers`，若启用了暗号则传 `"X-Passcode": "<PASSCODE>"`。）_

---

## Agent Skill 安装

```bash
npx skills add zkl2333/edgedrop --skill edgedrop -g
```

Skill 源码位于 [`skills/edgedrop/SKILL.md`](./skills/edgedrop/SKILL.md)。

---

## REST 管理接口

| 接口 | 方法 | 说明 |
| --- | --- | --- |
| `/` | `GET` / `HEAD` | 原生人机引导首页（`Accept: text/markdown` 返回 `/llms.txt`；不列页面） |
| `/llms.txt` | `GET` / `HEAD` | 动态注入当前域名、配额与策略的 AI Agent 规范文档 |
| `/health` | `GET` / `HEAD` | 公开健康检查、边缘节点 `colo`、清理计划与实时策略摘要 |
| `/api/stats` | `GET` / `HEAD` | 公开聚合统计（`totalPublishes`、`activeDemos`、`totalFiles`、`totalBytes`、`colo`，60s 边缘缓存；`PUBLIC_STATS="false"` 时返回 `404`） |
| `/api/publish` | `POST` | 发布或原地更新（`files`，可选 `slug`、`title`、`entry`、`ttl`、`password`、`clearPassword`、`editToken`、`passcode`） |
| `/api/demos` | `GET` | **仅限管理员**：列出全部已发布页面元信息 |
| `/api/demos/:slug` | `DELETE` | 删除页面及 R2 对象（管理员 `API_TOKEN` 或匿名匹配的 `editToken`） |
| `/api/cleanup` | `POST` | **仅限管理员**：手动物理清理所有已过期页面 |

---

## 权限模式、统计开关、配额与 TTL 策略（`worker/wrangler.toml [vars]`）

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PUBLIC_STATS` | `"true"` | `"true"` 开放 `/api/stats` 与首页聚合统计条（绝不暴露任何 slug 或标题）；设为 `"false"` 关闭公开统计（返回 `404`）。 |
| `PUBLIC_UPLOAD` | `"anonymous"` | `"anonymous"` 开启免 Token 匿名试用；`"off"` 切回纯私有管理员模式。 |
| `ANON_PASSCODE` | _(未设置)_ | 可选匿名共享暗号（可用 `wrangler secret put ANON_PASSCODE`），恒定时间校验。 |
| `ANON_MAX_TTL` | `"24h"` | 匿名默认及最大 TTL 上限（传 `never` 或超时直接返回 `400`）。 |
| `ANON_MAX_DEMO_BYTES` | `"2097152"`（2 MiB） | 匿名单次页面解码总大小上限（超限返回 `413`）。 |
| `ANON_MAX_FILE_BYTES` | `"1048576"`（1 MiB） | 匿名单文件解码大小上限。 |
| `ANON_MAX_FILES` | `"30"` | 匿名单页最大文件数。 |
| `ANON_MAX_REQUEST_BYTES` | `"3145728"`（3 MiB） | 匿名 `/api/publish` 与 `/mcp` 请求体 `Content-Length` 前置上限。 |
| `ANON_RATE_LIMIT_PER_HOUR` | `"20"` | 按客户端 IP 每小时发布/更新次数上限（`caches.default`，`0` 关闭）。 |
| `DEFAULT_TTL` | `"30d"` | 管理员新建（或更新已过期）页面未传 `--ttl` 时的默认过期时长。 |
| `ALLOW_PERMANENT` | `"true"` | 设为 `"false"` 时仅 `PINNED_SLUGS` 白名单允许 `--ttl never`。 |
| `MAX_TTL` | `"365d"` | 管理员显式 `--ttl` 的最大时长上限。 |
| `PINNED_SLUGS` | `""` | 逗号分隔的小写永久 slug 白名单（`/health` 仅暴露数量 `pinnedSlugsCount`，不泄露具体名称）。 |
| `MAX_DEMO_BYTES` | `"20971520"`（20 MiB） | 管理员单次页面解码总大小上限。 |
| `MAX_FILE_BYTES` | `"10485760"`（10 MiB） | 管理员单文件解码大小上限。 |
| `MAX_FILES` | `"500"` | 管理员单页最大文件数。 |
| `MAX_REQUEST_BYTES` | `"31457280"`（30 MiB） | 管理员 `/api/publish` 与 `/mcp` 请求体上限。 |

`GET /api/stats` 返回示例：

```json
{
  "ok": true,
  "service": "edgedrop",
  "version": "1.0.0",
  "status": "operational",
  "colo": "HKG",
  "cleanupSchedule": "0 3 * * * UTC",
  "statsEnabled": true,
  "stats": {
    "totalPublishes": 12,
    "activeDemos": 3,
    "totalFiles": 9,
    "totalBytes": 184320,
    "storageQuotaBytes": 10737418240,
    "cached": false,
    "updatedAt": "2026-12-04T09:00:00.000Z"
  }
}
```

---

## 安全设计

- **默认不公开索引**：首页 `/` 与 `/api/stats` 绝不暴露任何 slug、标题、文件名或密码状态，`/robots.txt` 返回 `Disallow: /`。
- **恒定时间鉴权与 `editToken` 隔离**：令牌与暗号均采用 SHA-256 恒定时间比对；匿名发布强制随机 8 位 slug 并签发一次性 `editToken`（`ede_...`，R2 仅存加盐 SHA-256 哈希）。
- **单页密码门禁**：加盐 SHA-256 密码 + 绑定 `slug + passwordHash` 的 HMAC-SHA256 `HttpOnly; Secure; SameSite=Lax` Cookie（`ed_auth_<slug>`）。
- **防 XSS Markdown 渲染**：转义所有原始 HTML，链接与图片仅放行 `http://`、`https://`、`mailto:`、`#`、`/`、`./` 协议/路径。
- **路径穿越防护**：拦截 `..`、反斜杠、空字节及保留路径 `_meta.json`、`_unlock`。
- **边缘缓存与主动失效**：公开非加密页面与 `/api/stats` 走 `caches.default`（最长 60s，`X-EdgeDrop-Cache`），发布、更新、删除或清理时同步失效缓存。
- **过期对象物理回收**：每日 Cron Trigger（`0 3 * * *` UTC）与 `POST /api/cleanup` 自动清理过期 R2 对象。

---

## 本地开发

```bash
npm run typecheck   # 同时校验 web 与 Worker TypeScript 类型
npm run build:web   # 构建首页静态资源到 web/dist/_home/*
npm run dev         # 启动本地 Wrangler 开发服务
npm run dev:web     # 启动首页 Vite 本地开发预览
npm run deploy      # 构建前端资产并部署 Worker 至 Cloudflare
```

## 开源协议

[MIT](./LICENSE) © 2026 zkl2333
