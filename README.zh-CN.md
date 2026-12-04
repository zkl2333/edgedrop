# EdgeDrop

[English](./README.md) | 简体中文

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Cloudflare Workers + R2](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20R2-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/)
[![MCP Ready](https://img.shields.io/badge/MCP-Streamable%20HTTP-6366F1)](https://modelcontextprotocol.io/)
[![Zero-Dep CLI](https://img.shields.io/badge/CLI-Node.js%20%3E%3D20%20零依赖-339933?logo=node.js&logoColor=white)](#cli-命令速查)

**EdgeDrop 是基于 Cloudflare Workers + R2 的 MIT 开源零密钥 AI 产物即时发布站——通过 CLI、Agent Skill、REST API 或原生 Remote MCP，将 HTML 原型、静态目录、Markdown 文档与图片一键变成在线 HTTPS 链接。**

无需账号、无需维护全局密钥、无需新建 Git 仓库或等待 CI。每次发布自动分配不可猜测的随机短链与一次性 `editToken`，支持原地更新、单页密码门禁、Markdown 与图片自动预览，以及到期自动物理回收。

---

## 架构概览

```mermaid
flowchart LR
    Agent["AI Agent<br/>(Claude / Cursor / Antigravity)"] -->|Remote MCP /mcp| Worker
    Agent -->|Agent Skill| CLI["零依赖 CLI<br/>(edgedrop)"]
    Dev["开发者"] --> CLI
    CLI -->|REST API /api/*| Worker["Cloudflare Worker<br/>(自动预览 · 密码门禁 · 聚合统计 · MCP)"]
    Worker <--> R2[("Cloudflare R2<br/>demos/&lt;slug&gt;/_meta.json<br/>demos/&lt;slug&gt;/files/*<br/>system/stats.json")]
    Viewer["访问者浏览器"] -->|HTTPS GET /:slug/| Worker
```

### 目录结构

```text
edgedrop/
├── web/                        # 官网首页（React 19 + Tailwind CSS v4 + shadcn/ui Base UI + Lucide）
│   ├── src/
│   │   ├── components/         # InteractiveShowcase、FeaturesSection、FaqSection、StatusStatsStrip、HelpTip
│   │   ├── lib/                # 首屏注入配置读取与格式化工具
│   │   └── App.tsx             # 首页主布局
│   ├── vite.config.ts          # 静态资源打包至 dist/_home/*
│   └── package.json
├── worker/                     # Cloudflare Worker（TypeScript，零运行时依赖，零全局密钥）
│   ├── src/
│   │   ├── index.ts            # 路由分发：/、/_home/*、/api/stats、/llms.txt、Edge Cache、自动预览、/api/*、/mcp 与 Cron
│   │   ├── stats.ts            # 隐私安全的聚合统计（60s 边缘缓存 + R2 system/stats.json）
│   │   ├── llms.ts             # 原生 GET /llms.txt（AI Agent 直读 Markdown 规范端点）
│   │   ├── viewer.ts           # 纯内联防 XSS 的 Markdown 阅读页与图片画布预览（?raw=1 直出原文件）
│   │   ├── cache.ts            # Cloudflare caches.default 规范键与主动失效
│   │   ├── rateLimit.ts        # 基于 caches.default 的单 POP 轻量级 IP 每小时限频
│   │   ├── storage.ts          # R2 读写、editToken 所有权隔离、配额上限、TTL 与清理
│   │   ├── mcp.ts              # Streamable HTTP JSON-RPC 2.0 MCP 服务（publish_html / publish_files / delete_demo）
│   │   ├── crypto.ts           # editToken（ede_*）、单页独立 sessionSecret 与 HMAC-SHA256 解锁 Cookie
│   │   ├── pages.ts            # 内置 400 / 404 / 410 / 密码输入页（无外链纯内联）
│   │   ├── utils.ts            # MIME 推断、内容协商、路径防护、TTL 解析、慢 CDN 扫描
│   │   └── types.ts            # 类型定义
│   ├── wrangler.example.toml   # Wrangler 配置模板（真实 wrangler.toml 已加入 .gitignore）
│   └── package.json
├── cli/
│   └── edgedrop.mjs            # 纯 Node.js >= 20 ESM 零依赖 CLI
├── scripts/
│   └── setup.mjs               # 交互式一键部署脚本（支持 --dry-run）
├── skills/
│   └── edgedrop/
│       └── SKILL.md            # 标准 Agent Skill 定义
├── examples/
│   └── hello.html              # 零外链轻量交互示例页
└── package.json
```

---

## 3 分钟一键部署

### 前置条件

- **Node.js >= 20**
- 一个已开通 R2 且托管自定义域名的 **Cloudflare 账号**
- 本地已登录 Wrangler（`cd worker && npm install && npx wrangler login`）

### 交互式初始化

```bash
git clone https://github.com/zkl2333/edgedrop.git
cd edgedrop
npm run setup
```

`npm run setup` 会自动构建首页、生成 gitignored 的 `worker/wrangler.toml`、创建 R2 存储桶、部署 Worker、将服务地址写入 `~/.config/edgedrop/config.json`，并按需安装 `~/.local/bin/edgedrop` 与 `~/.agents/skills/edgedrop/SKILL.md`。全程零全局密钥。

> 零副作用演练执行计划：
> ```bash
> node scripts/setup.mjs --dry-run --yes --domain drop.example.com
> ```

---

## CLI 命令速查

```bash
# 发布 HTML / Markdown / 图片 / 静态目录
# 一次性 editToken 会自动保存在 ~/.config/edgedrop/drops.json（权限 0600）
edgedrop ./prototype.html --url https://drop.example.com
edgedrop ./report.md --title "架构评审纪要" --ttl 7d
edgedrop ./mockup.png
edgedrop ./dist --entry index.html

# 原地更新、密码门禁、慢 CDN 预检、查看本机发布记录与删除
edgedrop ./prototype.html --slug <returned-slug>
edgedrop ./secret.html --password "your-passphrase"
edgedrop ./secret.html --slug <returned-slug> --clear-password
edgedrop check ./dist
edgedrop list
edgedrop delete <returned-slug>
```

---

## Remote MCP 接入

Worker 在 `POST https://drop.example.com/mcp` 暴露标准 **Streamable HTTP MCP** 接口：

```json
{
  "mcpServers": {
    "edgedrop": {
      "type": "http",
      "url": "https://drop.example.com/mcp"
    }
  }
}
```

| 工具名 | 说明 |
| --- | --- |
| `publish_html` | 发布单页完整 HTML 为 `index.html`，返回短链与一次性 `editToken` |
| `publish_files` | 批量发布多文件目录、Markdown 或图片（支持 `utf8`/`base64` 与自定义 `entry`） |
| `delete_demo` | 凭 `slug` 与 `editToken` 删除页面并清理 R2 对象 |

---

## Agent Skill 安装

```bash
npx skills add zkl2333/edgedrop --skill edgedrop -g
```

Skill 源码位于 [`skills/edgedrop/SKILL.md`](./skills/edgedrop/SKILL.md)。

---

## REST 接口与配置

| 接口 | 方法 | 说明 |
| --- | --- | --- |
| `/` | `GET` / `HEAD` | 首页（`Accept: text/markdown` 直出 `/llms.txt`） |
| `/llms.txt` | `GET` / `HEAD` | 动态注入当前域名、配额与有效期的 AI Agent 规范文档 |
| `/health` | `GET` / `HEAD` | 健康检查、边缘节点 `colo`、清理计划与实例配额 |
| `/api/stats` | `GET` / `HEAD` | 公开聚合计数与字节数（60s 缓存；`PUBLIC_STATS="false"` 返回 `404`） |
| `/api/publish` | `POST` | 新建页面，或携带 `slug` 与 `editToken` 原地更新 |
| `/api/demos/:slug` | `DELETE` | 携带 `X-Edit-Token` 删除页面并清理 R2 对象 |

### Worker 环境变量（`worker/wrangler.toml [vars]`）

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DEFAULT_TTL` | `"24h"` | 未传 `ttl` 时的默认保留时长 |
| `MAX_TTL` | `"7d"` | 允许设置的最长保留时长 |
| `MAX_DEMO_BYTES` | `"5242880"`（5 MiB） | 单页解码总大小上限 |
| `MAX_FILE_BYTES` | `"2097152"`（2 MiB） | 单文件解码大小上限 |
| `MAX_FILES` | `"50"` | 单页最大文件数 |
| `MAX_REQUEST_BYTES` | `"6291452"`（6 MiB） | `/api/publish` 与 `/mcp` 请求体上限 |
| `RATE_LIMIT_PER_HOUR` | `"30"` | 按 IP 每小时发布次数上限（`0` 关闭） |
| `PUBLIC_STATS` | `"true"` | `"true"` 开启 `/api/stats` 与底部统计条；`"false"` 返回 `404` |

---

## 安全与隐私

- **无服务端列表**：全站不存在遍历他人页面的接口；`/api/stats` 仅暴露汇总计数与字节数；`/robots.txt` 返回 `Disallow: /`。
- **单页 `editToken` 隔离**：每次发布分配随机 8 位短链与一次性 `editToken`（`ede_...`，R2 仅存加盐 SHA-256 哈希）。
- **单页独立密码门禁**：加盐 SHA-256 密码哈希 + 每页独立随机 `sessionSecret` 签发 `HttpOnly; Secure; SameSite=Lax; Path=/<slug>/` Cookie。
- **防 XSS Markdown 渲染**：转义所有原始 HTML，严格校验链接协议。
- **自动物理回收**：过期链接立即返回 `410 Gone`，每日 `0 3 * * *` UTC Cron 从 R2 彻底清理。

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
