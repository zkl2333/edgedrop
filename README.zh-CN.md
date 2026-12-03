# demo-share

[English](./README.md) | 简体中文

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Cloudflare Workers + R2](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20R2-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/)
[![MCP Ready](https://img.shields.io/badge/MCP-Streamable%20HTTP-6366F1)](https://modelcontextprotocol.io/)
[![Zero-Dep CLI](https://img.shields.io/badge/CLI-Node.js%20%3E%3D20%20零依赖-339933?logo=node.js&logoColor=white)](#cli-命令速查)

**基于 Cloudflare Workers + R2 的自托管 AI HTML 原型与静态成品发布服务，原生集成 Remote MCP、零依赖本地 CLI 与标准 Agent Skill。**

一条命令或一次 Agent 工具调用，即可把单文件 HTML 原型、可视化报告或多文件前端产物发布为可分享的 HTTPS 链接——无需新建 Git 仓库、无需等待 CI 构建。

---

## 为什么选择 `demo-share`？

| 能力 | `demo-share` | GitHub Pages / Vercel | 在线代码片段 / Gist |
| --- | --- | --- | --- |
| 一条命令 / AI 直接出链 | **支持（< 1 秒）** | 需建仓 + 构建部署 | 仅单文件 |
| 多文件目录发布（`dist/`） | **支持（自动推断 MIME 与二进制编码）** | 支持 | 不支持 |
| 原地更新同一链接（`--slug`） | **支持（自动清理已删除旧文件）** | 支持 | 通常会换新链接 |
| 自动过期（`--ttl 7d` → `410 Gone`） | **支持** | 不支持 | 少见 |
| 单页密码门禁（`--password`） | **支持（加盐 SHA-256 + HMAC Cookie）** | 付费套餐 | 不支持 |
| 原生 Remote MCP（`/mcp`） | **支持（Streamable HTTP，支持免 Token 匿名或管理员模式）** | 不支持 | 不支持 |
| 免 Token 匿名 / 暗号试用模式 | **支持（24h 短 TTL · 2 MiB · 单条 `editToken` · IP 限频）** | 不支持 | 有限支持 |
| 标准 Agent Skill（`npx skills add`） | **支持** | 不支持 | 不支持 |
| 原生人机双用首页 `/` 与 `/llms.txt` | **支持（人类引导页 + AI Markdown 端点 + `Accept` 协商）** | 不支持 | 不支持 |
| 海外慢 CDN 外链预检提醒 | **支持（本地 + 服务端双检查）** | 不支持 | 不支持 |
| 托管成本 | **Cloudflare 免费额度 $0 起步** | 免费 / 付费 | 免费 |

---

## 架构概览

```mermaid
flowchart LR
    Agent["AI Agent<br/>(Claude / Cursor / Antigravity)"] -->|Remote MCP /mcp| Worker
    Agent -->|Agent Skill| CLI["零依赖 CLI<br/>(demo-share)"]
    Dev["开发者"] --> CLI
    CLI -->|REST API /api/*| Worker["Cloudflare Worker<br/>(鉴权 · 路由 · 密码门禁 · MCP)"]
    Worker <--> R2[("Cloudflare R2<br/>demos/&lt;slug&gt;/_meta.json<br/>demos/&lt;slug&gt;/files/*")]
    Viewer["访问者浏览器"] -->|HTTPS GET /:slug/| Worker
```

### 目录结构

```text
demo-share/
├── worker/                     # Cloudflare Worker（TypeScript，零运行时依赖）
│   ├── src/
│   │   ├── index.ts            # 路由分发：/、/llms.txt、Edge Cache、公开访问、密码解锁、/api/*、/mcp 与定时清理
│   │   ├── homePage.ts         # 原生人机引导首页 GET /（零外链，服务端直出当前域名/限额/TTL 策略）
│   │   ├── llms.ts             # 原生 GET /llms.txt（AI Agent 直读 Markdown 规范端点）
│   │   ├── cache.ts            # Cloudflare caches.default 规范键与主动失效
│   │   ├── rateLimit.ts        # 基于 caches.default 的单 POP 轻量级 IP 每小时限频
│   │   ├── storage.ts          # R2 读写、管理员/匿名隔离、上传大小硬上限、过期对象清理
│   │   ├── mcp.ts              # Streamable HTTP JSON-RPC 2.0 MCP 服务（支持匿名与管理员模式）
│   │   ├── crypto.ts           # 恒定时间鉴权、editToken 与加盐 SHA-256、HMAC-SHA256 Cookie 签名
│   │   ├── pages.ts            # 内置 400 / 404 / 410 / 密码输入页（无外链纯内联）
│   │   ├── utils.ts            # MIME 推断、内容协商、路径穿越防护、TTL 解析、慢 CDN 扫描
│   │   └── types.ts            # 类型定义
│   ├── wrangler.example.toml   # Wrangler 配置模板（真实 wrangler.toml 已加入 .gitignore）
│   ├── package.json
│   └── tsconfig.json
├── cli/
│   └── demo-share.mjs          # 纯 Node.js >= 20 ESM 零依赖 CLI
├── scripts/
│   └── setup.mjs               # 一键交互式部署脚本（支持 --dry-run）
├── skills/
│   └── demo-share/
│       └── SKILL.md            # 标准 Agent Skill 定义
├── examples/
│   └── hello.html              # 零外链轻量交互示例页（~4.5 KB）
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
git clone https://github.com/zkl2333/demo-share.git
cd demo-share
npm run setup
```

`npm run setup` 会自动完成以下步骤：
1. 引导输入自定义子域名（如 `demo.example.com`）、R2 桶名与 Worker 名称
2. 基于 `worker/wrangler.example.toml` 生成本地 `worker/wrangler.toml`（已被 `.gitignore` 忽略）
3. 创建 R2 存储桶（若已存在则幂等跳过）
4. 生成 32 字节随机 hex `API_TOKEN`，通过 stdin 写入 `wrangler secret put API_TOKEN` 并以 `0600` 权限写入 `~/.config/demo-share/config.json`（全程不打印明文 Token）
5. 部署 Cloudflare Worker
6. 按需安装本地 CLI 软链（`~/.local/bin/demo-share`）与 Agent Skill（`~/.agents/skills/demo-share/SKILL.md`）

> 想先演练一遍而不改动任何真实文件或 Cloudflare 配置？
> ```bash
> node scripts/setup.mjs --dry-run
> ```

### 访问原生首页 `/` 与 `/llms.txt`，并发布第一个示例页

部署完成后，直接访问 `https://demo.example.com/` 即可看到 Worker 原生渲染的**人机双用引导页**（绝不暴露已发布 Demo 列表），内置当前实例限额、TTL 策略与一键「复制给 AI」按钮（只复制一句指向 `https://demo.example.com/llms.txt` 的精简提示词，发给任意 AI 即可读懂并自动接入）。

- **浏览器 / 人类访问**：`https://demo.example.com/`
- **AI Agent 直读**：`https://demo.example.com/llms.txt`（也支持 `GET /` 携带 `Accept: text/markdown` 内容协商直出）

用自带的轻量示例测试发布链路：

```bash
demo-share ./examples/hello.html --slug hello --title "Hello demo-share"
```

在浏览器打开 `https://demo.example.com/hello/` 即可看到零外链交互示例页。

---

## CLI 命令速查

```bash
# 免 Token 零配置匿名发布（当服务端 PUBLIC_UPLOAD="anonymous" 时）
# editToken 会自动保存到 ~/.config/demo-share/edit-tokens.json（0600），后续更新/删除自动附带
demo-share ./prototype.html --url https://demo.example.com
demo-share ./prototype.html --url https://demo.example.com --slug <returned-slug>
demo-share delete <returned-slug> --url https://demo.example.com

# 若实例设置了暗号，或需要显式指定 editToken
demo-share ./prototype.html --url https://demo.example.com --passcode <passcode>
demo-share delete <returned-slug> --url https://demo.example.com --edit-token <dse_...>

# 使用管理员配置发布单个 HTML（自动生成随机 slug；非 index.html 自动映射为 index.html）
demo-share ./prototype.html --title "交互原型"

# 指定可读 slug 发布，或复用同一 slug 原地更新（链接不变，自动清理已移除的旧文件）
demo-share ./prototype.html --slug my-proto --title "交互原型 v2"

# 发布整个静态目录（自动跳过 .git / node_modules / .DS_Store，二进制文件自动 base64 上传）
demo-share ./dist --slug dashboard-poc --entry index.html

# 设置自动过期时间（支持 s / m / h / d / never；未传时套用服务端 DEFAULT_TTL，默认 30d；过期后返回 HTTP 410 Gone）
demo-share ./preview.html --slug sprint-review --ttl 7d

# 设置 / 清除访问密码
demo-share ./secret.html --slug client-preview --password "your-passphrase"
demo-share ./secret.html --slug client-preview --clear-password

# 仅在本地检测海外慢 CDN 外链（不上传）
demo-share check ./dist

# 列出与删除已发布的 Demo
demo-share list
demo-share delete my-proto

# 任意命令追加 --json 获取结构化输出
demo-share list --json
```

### 配置查找优先级

CLI 原生兼容隔离 `$HOME` 的 Agent 沙箱运行环境，按以下顺序读取配置：

1. 命令行参数：`--url`、`--edit-token`、`--passcode`
2. 环境变量：`DEMO_SHARE_URL`、`DEMO_SHARE_TOKEN`、`DEMO_SHARE_PASSCODE`
3. 环境变量 `DEMO_SHARE_CONFIG` 指定的 JSON 文件路径
4. `os.homedir()` → `~/.config/demo-share/config.json`（匿名 `editToken` 自动保存在 `~/.config/demo-share/edit-tokens.json`，权限 `0600`）
5. 回退 `os.userInfo().homedir` → `<真实用户目录>/.config/demo-share/`（当 `$HOME` 被沙箱改写时自动兜底）

若未配置 `token` 但通过 `--url` 指定了开放匿名发布的实例，CLI 将直接以匿名模式发布并自动持久化该条 Demo 的 `editToken`，后续原地更新或删除无需手动拷贝令牌。

配置文件格式（权限 `0600`）：

```json
{
  "url": "https://demo.example.com",
  "token": "<YOUR_API_TOKEN>"
}
```

---

## 国内访问建议与海外慢 CDN 外链提醒

如果分享对象主要在国内，除了选用国内直连较稳定的域名外，**最容易导致页面白屏或加载极慢的原因往往是 HTML 里引用了海外公共 CDN**。

`demo-share` 在 **CLI 本地预检**（`demo-share check`）和 **Worker 上传接口** 两端均内置了非阻塞外链扫描，检测到以下域名会自动返回提醒：

- `fonts.googleapis.com` / `fonts.gstatic.com`
- `unpkg.com`
- `cdn.tailwindcss.com`
- `ajax.googleapis.com`

**推荐最佳实践**：
- 单页原型优先采用 **纯内联 CSS + 内联 JS**（参考 [`examples/hello.html`](./examples/hello.html)），零外链依赖、秒开；
- 字体优先使用系统无衬线字体栈：`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`；
- 如使用 React / Vue / Tailwind / ECharts 等前端框架，建议先本地打包为 `dist/` 再用 `demo-share ./dist` 整目录上传，所有静态资源均随 R2 同源直出。

---

## Remote MCP 接入

部署后的 Worker 在 `POST https://demo.example.com/mcp` 暴露标准 **Streamable HTTP MCP** 接口：

- 当 `PUBLIC_UPLOAD = "anonymous"`（默认）时，**无需配置任何 `Authorization` 请求头**即可匿名直连发布 24h / 2 MiB 体验页并获得单条 `editToken`（`list_demos` 保持仅限管理员）。
- 当 `PUBLIC_UPLOAD = "off"`，或需要管理员配额（30d / 20 MiB / 自定义 slug / 列表 / 清理）时，传入 `Authorization: Bearer <YOUR_API_TOKEN>`。

| 工具名 | 说明 |
| --- | --- |
| `publish_html` | 直接提交完整 HTML 文本发布为 `index.html`（支持 `slug`、`title`、`ttl`、`password`、`clearPassword`、`editToken`、`passcode`） |
| `publish_files` | 提交多文件数组（支持 `utf8` 与 `base64` 编码、指定 `entry`、`editToken`、`passcode`） |
| `list_demos` | 按最近更新时间倒序列出全部已发布 Demo（**仅限管理员 `API_TOKEN`**，匿名模式拒绝访问） |
| `delete_demo` | 按 `slug` 删除指定 Demo 及其 R2 下的全部对象（管理员 Token，或匿名模式下传入对应的 `editToken`） |

### 客户端通用配置（Claude / Cursor / Antigravity 等）

**免 Token 匿名直连配置**（服务端开启 `PUBLIC_UPLOAD = "anonymous"` 时无需 `headers`）：

```json
{
  "mcpServers": {
    "demo-share": {
      "type": "http",
      "url": "https://demo.example.com/mcp"
    }
  }
}
```

**管理员完整权限配置**（将 `demo.example.com` 替换为你的域名，`<YOUR_API_TOKEN>` 替换为 `~/.config/demo-share/config.json` 中的 token）：

```json
{
  "mcpServers": {
    "demo-share": {
      "type": "http",
      "url": "https://demo.example.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_API_TOKEN>"
      }
    }
  }
}
```

---

## Agent Skill 安装

安装标准 Agent Skill 后，支持 Skill 的编码 Agent 会自动按规范检查慢 CDN 并调用本地 `demo-share` CLI 发布成品：

```bash
npx skills add zkl2333/demo-share --skill demo-share -g
```

Skill 源码位于 [`skills/demo-share/SKILL.md`](./skills/demo-share/SKILL.md)。

---

## 免 Token 匿名 / 暗号发布模式（`v0.5.0`）

支持在不暴露管理员 `API_TOKEN` 的前提下，让访客或任意 AI Agent 零配置体验发布，同时严格隔离管理员 Demo 并防止滥用。在 `worker/wrangler.toml` 的 `[vars]` 中可配置：

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PUBLIC_UPLOAD` | `"anonymous"` | `"anonymous"` 开启免 Token 匿名发布；改为 `"off"` 即可一键切回纯私有管理员模式（未鉴权调用 `/api/*` 与 `/mcp` 全部返回 `401`）。 |
| `ANON_PASSCODE` | _(未设置)_ | 可选暗号（可用 `[vars]` 或 `wrangler secret put ANON_PASSCODE`）；配置后匿名发布与删除必须携带匹配的 `X-Passcode` 头或 `passcode` 参数（恒定时间比对）。 |
| `ANON_MAX_TTL` | `"24h"` | 匿名发布的默认 TTL 与最大 TTL 上限，传 `never` 或超过此值在写 R2 前直接返回 `400` 拒绝。 |
| `ANON_MAX_DEMO_BYTES` | `"2097152"`（2 MiB） | 匿名单次 Demo 解码总大小上限（超限返回 `413`）。 |
| `ANON_MAX_FILE_BYTES` | `"1048576"`（1 MiB） | 匿名单文件解码大小上限（超限返回 `413`）。 |
| `ANON_MAX_FILES` | `"30"` | 匿名单 Demo 最大文件数上限（超限返回 `413`）。 |
| `ANON_MAX_REQUEST_BYTES` | `"3145728"`（3 MiB） | 匿名 `/api/publish` 与 `/mcp` 请求体 `Content-Length` 前置上限（超限返回 `413`）。 |
| `ANON_RATE_LIMIT_PER_HOUR` | `"20"` | 按客户端 IP 每小时最多匿名发布/更新次数（基于单 POP `caches.default`，零额外 KV/DO 费用；超限返回 `429` + `Retry-After`；设为 `0` 关闭）。 |

**单条 `editToken` 权限隔离**：
- 匿名创建（不传 `slug`）强制分配随机 8 位 `slug`，并签发一次性高熵 `editToken`（`dse_` + 32 字节随机 hex）；R2 `_meta.json` 仅存加盐 SHA-256 哈希 `editTokenHash`，绝不明文存储。
- 匿名请求不允许指定自定义不存在的 `slug`，也不允许覆盖或删除管理员及其他人的 Demo（一律返回 `403`）；`GET /api/demos`、`POST /api/cleanup` 与 MCP `list_demos` 一律返回 `401` 拒绝。
- 携带匹配的 `editToken`（`X-Edit-Token`、`Authorization: Bearer <editToken>` 或参数 `editToken`）即可原地更新或删除该单条匿名 Demo（更新仍受 `ANON_*` 配额与 24h TTL 上限约束）。

---

## TTL 生命周期策略配置

在 `worker/wrangler.toml` 的 `[vars]` 中可配置全局默认过期时间、是否允许永久留存、最大 TTL 上限与白名单永久 slug：

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DEFAULT_TTL` | `"30d"` | 新建 Demo（或更新已过期 Demo）未传 `--ttl` 时自动套用的过期时长，支持 `<int>(s\|m\|h\|d)` 或 `"never"`（需允许永久）；若超过 `MAX_TTL` 会自动截断到 `MAX_TTL`。 |
| `ALLOW_PERMANENT` | `"true"` | 设为 `"false"`（或 `"0"` / `"no"` / `"off"`）后，非白名单 slug 显式传 `--ttl never` 会在写 R2 前直接返回 HTTP `400` 拒绝。 |
| `MAX_TTL` | `"365d"` | 显式传入 `--ttl` 的最大时长上限，超过上限会在写 R2 前直接返回 HTTP `400` 拒绝。 |
| `PINNED_SLUGS` | `""` | 逗号分隔的小写 slug 白名单（如 `"hello,docs"`），即使 `ALLOW_PERMANENT = "false"` 也允许这些 slug 永久留存。 |

### 私用默认 vs. 公域/严格自毁配置对比

| 场景方案 | `DEFAULT_TTL` | `ALLOW_PERMANENT` | `MAX_TTL` | `PINNED_SLUGS` | 适用场景 |
| --- | --- | --- | --- | --- | --- |
| **个人私用（开源默认模板）** | `"30d"` | `"true"` | `"365d"` | _(可选)_ | 个人自建实例，默认 30 天自动清理，需要长期留存时可随时显式 `--ttl never` |
| **公域 / 团队共享（防堆积）** | `"30d"` | `"false"` | `"365d"` | _(可选)_ | 防止 R2 长期堆积无主旧页（首页 `/` 与 `/llms.txt` 均由 Worker 原生提供，不占 R2 空间） |

**未传 `--ttl` 时的行为约定**：
- 新建 Demo：自动套用 `DEFAULT_TTL`（仅当 `DEFAULT_TTL = "never"` 且允许永久时为 `null`）。
- 原地更新已有 Demo：已有未过期的 `expiresAt` 会原样保留；原有 `expiresAt: null` 仅在允许永久或命中 `PINNED_SLUGS` 时继续保留，否则按 `DEFAULT_TTL` 重新计算过期时间，防止策略收紧后旧页永久滞留。

**通过 `GET /health` 查询当前实例策略**：
`GET /health` 会公开返回安全摘要 `ttlPolicy`：

```json
{
  "ok": true,
  "service": "demo-share",
  "version": "0.5.0",
  "limits": {
    "maxDemoBytes": 20971520,
    "maxFileBytes": 10485760,
    "maxFiles": 500,
    "maxRequestBytes": 31457280
  },
  "ttlPolicy": {
    "defaultTtl": "30d",
    "maxTtl": "365d",
    "allowPermanent": true,
    "pinnedSlugsCount": 0
  },
  "publicUpload": {
    "mode": "anonymous",
    "requiresPasscode": false,
    "maxTtl": "24h",
    "maxDemoBytes": 2097152,
    "maxFileBytes": 1048576,
    "maxFiles": 30,
    "rateLimitPerHour": 20
  }
}
```

> 出于隐私安全考虑，`/health` 仅返回 `pinnedSlugsCount` 数量，**不会**枚举 `PINNED_SLUGS` 中的具体名称。

---

## 安全设计

- **默认不公开索引**：根路径 `/` 不暴露任何已发布列表，`/robots.txt` 默认返回 `Disallow: /`。
- **恒定时间鉴权比对**：管理 API 与 `/mcp` 均对 `API_TOKEN` 进行 SHA-256 恒定时间比对，避免时序侧信道泄露。
- **独立密码门禁**：每个 Demo 密码均使用随机盐值 SHA-256 存储，解锁后签发绑定 `slug + passwordHash` 的 `HMAC-SHA256` Cookie（`HttpOnly; Secure; SameSite=Lax; Path=/<slug>/`），改密后旧 Cookie 自动失效。
- **路径穿越防护**：原始 URL 与上传相对路径双重拦截 `..`、反斜杠、空字节及内部保留路径（`_meta.json`、`_unlock`）。
- **边缘缓存（Edge Cache）**：公开非加密 Demo 的 `GET`/`HEAD` 请求自动走 Cloudflare `caches.default`（规范化 URL 忽略无关 query 防穿透，最长缓存 60s，响应头返回 `X-Demo-Cache: HIT | MISS | BYPASS`）。加密 Demo 与剩余不足 5 秒的 Demo 一律 `BYPASS` 不入缓存；原地更新、加密码或删除时同步主动失效对应缓存。
- **上传大小硬上限（`413 Payload Too Large`）**：支持通过环境变量配置 `MAX_REQUEST_BYTES`（默认 30 MiB，在 `/api/publish` 与 `/mcp` 前置检查 `Content-Length`）、`MAX_DEMO_BYTES`（默认 20 MiB 单次解码总大小）、`MAX_FILE_BYTES`（默认 10 MiB 单文件大小）与 `MAX_FILES`（默认 500 文件），全部在写 R2 前拦截，`GET /health` 会同步返回当前 `limits` 配额。
- **可配置 TTL 生命周期防线（`400 Bad Request`）**：支持 `DEFAULT_TTL`、`ALLOW_PERMANENT`、`MAX_TTL` 与 `PINNED_SLUGS`，所有策略校验均在写入 R2 前完成，被拦截的请求绝不产生脏对象。
- **过期对象自动物理回收**：内置每日 Cron Trigger（`0 3 * * *` UTC）扫描并物理删除已过期的 `demos/<slug>/*` R2 对象；同时提供鉴权管理接口 `POST /api/cleanup` 支持按需手动立即回收。
- **凭据隔离**：`worker/wrangler.toml` 默认被 `.gitignore` 忽略，本地配置强制 `0600` 权限。

---

## 本地开发

```bash
npm run typecheck   # Worker TypeScript 类型检查
npm run dev         # 启动本地 Wrangler 开发服务
npm run deploy      # 部署 Worker 至 Cloudflare
```

## 开源协议

[MIT](./LICENSE) © 2026 zkl2333
