# demo-share

English | [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Cloudflare Workers + R2](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20R2-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/)
[![MCP Ready](https://img.shields.io/badge/MCP-Streamable%20HTTP-6366F1)](https://modelcontextprotocol.io/)
[![Zero-Dep CLI](https://img.shields.io/badge/CLI-Node.js%20%3E%3D20%20Zero--Dep-339933?logo=node.js&logoColor=white)](#cli-cheat-sheet)

**Open-source, self-hosted AI artifact publisher on Cloudflare Workers + R2 — turn HTML prototypes, static builds, Markdown docs, and images into instant HTTPS links via CLI, Agent Skill, REST API, or Remote MCP.**

Publish a single file or an entire static build folder in under a second without creating a Git repo or waiting on CI. Built for AI-assisted prototyping, instant design reviews, and sharing readable Markdown/image artifacts on your own domain.

---

## Why `demo-share`?

| Capability | `demo-share` (MIT Self-Hosted) | `here.now` (Hosted SaaS) | Vercel / GitHub Pages |
| --- | --- | --- | --- |
| Licensing & ownership | **MIT open-source; 100% self-hosted on your Cloudflare** | Closed-source hosted SaaS | Hosted platform (CI/Git driven) |
| Custom domain & cost | **Your own Cloudflare domain · $0 on Free Tier** | `*.here.now` (custom domain paid) | Custom domain supported |
| Instant single-command / AI publish | **Yes (< 1s, CLI / REST / Remote MCP)** | Yes (CLI / Skill / API) | Requires repo + build pipeline |
| Large binary & asset uploads | Up to Worker/R2 body limits (default 20 MiB / demo) | **Presigned R2 direct uploads for very large bundles** | Git / build output size limits |
| Origin isolation | Path-scoped `/:slug/` on your domain | **Isolated per-site subdomain** | Isolated per-project subdomain |
| Built-in Remote MCP (`/mcp`) | **Native Streamable HTTP (tokenless anonymous or admin)** | External CLI / API integration | No |
| Markdown & image auto-viewer | **Built-in XSS-safe reader & canvas (`?raw=1` for raw)** | Static asset hosting | Static asset hosting |
| Per-demo password gate | **Built-in (`--password`, salted SHA-256 + HMAC cookie)** | No | Paid / Enterprise |
| Slow overseas CDN pre-flight check | **Built-in (`demo-share check` + server warnings)** | No | No |
| TTL auto-expiry & R2 GC | **Built-in (`--ttl`, `410 Gone`, daily Cron purge)** | Anonymous 24h / account persistence | Manual deletion |

---

## Architecture

```mermaid
flowchart LR
    Agent["AI Agent<br/>(Claude / Cursor / Antigravity)"] -->|Remote MCP /mcp| Worker
    Agent -->|Agent Skill| CLI["Zero-Dep CLI<br/>(demo-share)"]
    Dev["Developer"] --> CLI
    CLI -->|REST API /api/*| Worker["Cloudflare Worker<br/>(Auth · Auto-Viewer · Password Gate · MCP)"]
    Worker <--> R2[("Cloudflare R2<br/>demos/&lt;slug&gt;/_meta.json<br/>demos/&lt;slug&gt;/files/*")]
    Viewer["Browser Visitor"] -->|HTTPS GET /:slug/| Worker
```

### Repository Structure

```text
demo-share/
├── web/                        # Homepage app (React 19 + Tailwind CSS v4 + shadcn/ui Base UI + Lucide)
│   ├── src/
│   │   ├── components/         # Interactive showcase, feature tabs, FAQ accordion & UI primitives
│   │   ├── lib/                # Boot payload reader & formatting helpers
│   │   ├── App.tsx             # Landing page layout & interactions
│   │   └── index.css           # Tailwind v4 design tokens (zero external fonts/CDNs)
│   ├── components.json         # shadcn/ui (Base UI + Tailwind v4) config
│   ├── vite.config.ts          # Builds static assets into dist/_home/*
│   └── package.json
├── worker/                     # Cloudflare Worker (TypeScript, zero runtime deps)
│   ├── src/
│   │   ├── index.ts            # Router: /, /_home/* assets, /llms.txt, Edge Cache, Auto-Viewer, /api/*, /mcp, Cron
│   │   ├── llms.ts             # Native GET /llms.txt Markdown guide for AI agents (dynamic origin/limits/TTL)
│   │   ├── viewer.ts           # Inline XSS-safe Markdown reader & interactive image previewer (?raw=1 bypass)
│   │   ├── cache.ts            # Cloudflare caches.default canonical keys (incl. ?raw=1) & active purge
│   │   ├── rateLimit.ts        # Lightweight per-POP IP hourly rate limiter via caches.default
│   │   ├── storage.ts          # R2 read/write, admin/anon isolation, size limits, TTL policy & cleanup
│   │   ├── mcp.ts              # Streamable HTTP JSON-RPC 2.0 MCP server (anonymous + admin)
│   │   ├── crypto.ts           # Constant-time auth, editToken & salted SHA-256, HMAC-SHA256 cookies
│   │   ├── pages.ts            # Built-in 400 / 404 / 410 / unlock pages (zero external CDN)
│   │   ├── utils.ts            # MIME detection, content negotiation, path guard, TTL parser, slow CDN scan
│   │   └── types.ts            # Shared TypeScript interfaces
│   ├── wrangler.example.toml   # Clean Wrangler config template (wrangler.toml is gitignored)
│   ├── package.json
│   └── tsconfig.json
├── cli/
│   └── demo-share.mjs          # Zero-dependency Node.js >= 20 ESM CLI
├── scripts/
│   └── setup.mjs               # Interactive setup script (supports --dry-run, --public-upload, --passcode)
├── skills/
│   └── demo-share/
│       └── SKILL.md            # Standard Agent Skill definition
├── examples/
│   └── hello.html              # Lightweight zero-CDN interactive sample demo
├── package.json
└── LICENSE
```

---

## 3-Minute Quick Start

### Prerequisites

- **Node.js >= 20**
- A **Cloudflare account** with R2 enabled and a custom domain zone managed by Cloudflare
- Authenticated Wrangler CLI (`cd worker && npm install && npx wrangler login`)

### Interactive Setup

```bash
git clone https://github.com/zkl2333/demo-share.git
cd demo-share
npm run setup
```

`npm run setup` guides you through:
1. Choosing your custom subdomain (e.g. `demo.example.com`), R2 bucket name, and Worker name
2. Selecting the public access mode (`anonymous` for tokenless 24h try-outs with optional shared `ANON_PASSCODE`, or `off` for private admin-only)
3. Generating your gitignored `worker/wrangler.toml` from `worker/wrangler.example.toml` and creating the R2 bucket
4. Generating a 32-byte random hex `API_TOKEN` (plus optional `ANON_PASSCODE`) uploaded via stdin to `wrangler secret put` and saving `~/.config/demo-share/config.json` with mode `0600` (secrets are never printed)
5. Deploying the Worker and optionally installing `~/.local/bin/demo-share` and `~/.agents/skills/demo-share/SKILL.md`

> Preview without touching any files or Cloudflare:
> ```bash
> node scripts/setup.mjs --dry-run --yes --domain demo.example.com
> ```

### Explore `/` & `/llms.txt` and Publish Your First Demo

Once deployed, `https://demo.example.com/` serves a **native Human & AI Guide** (never enumerating published demos) with live limits, TTL policy, a single tabbed Remote MCP config, and a **"Copy for AI"** button pointing any AI to `https://demo.example.com/llms.txt` (also served at `GET /` when `Accept: text/markdown` is preferred).

```bash
demo-share ./examples/hello.html --slug hello --title "Hello demo-share"
```

---

## Markdown & Image Auto-Viewer

Publishing a single `.md` / `.markdown` document or image (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`) preserves its original filename as `entry` instead of renaming it to `index.html`:

- **Formatted view (`GET /:slug/`)**:
  - **Markdown**: Renders an inline, zero-CDN, XSS-sanitized reader supporting H1–H6 headings, GFM tables, fenced code blocks with copy buttons, ordered/unordered/task lists, blockquotes, links (`http://`, `https://`, `mailto:`, `#`, `/`, `./` only; `javascript:` / `data:` blocked), images, light/dark toggle, and **"Copy Markdown"**.
  - **Images**: Renders an interactive canvas with natural dimensions, light/dark toggle, transparent checkerboard toggle, 100% zoom toggle, and direct download.
- **Raw file (`GET /:slug/?raw=1` or `GET /:slug/<filename>`)**: Always returns the original R2 bytes and native MIME type (`text/markdown`, `image/png`, `image/svg+xml`, etc.), cached under a separate Edge Cache key from the HTML viewer.
- **Password compatibility**: When `--password` is enabled, both the viewer shell and `./<filename>` share the `Path=/<slug>/` unlock cookie seamlessly.

---

## CLI Cheat Sheet

```bash
# 1. Tokenless anonymous publish (no API_TOKEN needed when PUBLIC_UPLOAD="anonymous")
#    editToken is auto-saved to ~/.config/demo-share/edit-tokens.json (0600)
demo-share ./prototype.html --url https://demo.example.com
demo-share ./prototype.html --url https://demo.example.com --slug <returned-slug>
demo-share delete <returned-slug> --url https://demo.example.com

#    Optional anonymous passcode or explicit editToken
demo-share ./prototype.html --url https://demo.example.com --passcode <passcode>
demo-share delete <returned-slug> --url https://demo.example.com --edit-token <dse_...>

# 2. Admin publish: HTML, Markdown, Images, or static directories
demo-share ./prototype.html --slug my-proto --title "My Prototype"
demo-share ./report.md --title "Architecture Review"
demo-share ./mockup.png --ttl 7d
demo-share ./dist --slug dashboard-poc --entry index.html

# 3. TTL expiration & password protection
demo-share ./preview.html --slug sprint-review --ttl 7d
demo-share ./secret.html --slug client-preview --password "your-passphrase"
demo-share ./secret.html --slug client-preview --clear-password

# 4. Pre-flight slow CDN check, list (admin), delete, JSON output
demo-share check ./dist
demo-share list --json
demo-share delete my-proto
```

### Configuration Lookup Priority

1. CLI flags: `--url`, `--edit-token`, `--passcode`
2. Environment variables: `DEMO_SHARE_URL`, `DEMO_SHARE_TOKEN`, `DEMO_SHARE_PASSCODE`
3. Explicit config file path in `DEMO_SHARE_CONFIG`
4. `os.homedir()` → `~/.config/demo-share/config.json` (and `~/.config/demo-share/edit-tokens.json`, mode `0600`)
5. Fallback `os.userInfo().homedir` → `<real-user-home>/.config/demo-share/` (handles sandboxed Agent `$HOME`)

---

## Remote MCP Integration

Your Worker exposes a standard **Streamable HTTP MCP** endpoint at `POST https://demo.example.com/mcp`:

- When `PUBLIC_UPLOAD = "anonymous"` (default), clients can connect without `Authorization` to publish short-lived demos with scoped `editToken` isolation (`list_demos` remains admin-only).
- Pass `Authorization: Bearer <YOUR_API_TOKEN>` for full admin quotas, custom slugs, longer TTLs, and `list_demos`.

| Tool | Description |
| --- | --- |
| `publish_html` | Publish a standalone HTML string as `index.html` (`slug`, `title`, `ttl`, `password`, `clearPassword`, `editToken`, `passcode`) |
| `publish_files` | Publish a multi-file bundle, Markdown doc, or image (`utf8`/`base64`, optional `entry`, `editToken`, `passcode`) |
| `list_demos` | List all published demos sorted by updated time (**Admin `API_TOKEN` only**) |
| `delete_demo` | Delete a demo and all R2 objects by `slug` (Admin `API_TOKEN` or matching anonymous `editToken`) |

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

_(Omit `headers` when connecting anonymously to an open `PUBLIC_UPLOAD = "anonymous"` instance, or set `"X-Passcode": "<PASSCODE>"` if passcode-gated.)_

---

## Agent Skill

```bash
npx skills add zkl2333/demo-share --skill demo-share -g
```

Skill definition: [`skills/demo-share/SKILL.md`](./skills/demo-share/SKILL.md).

---

## REST Management API

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/` | `GET` / `HEAD` | Native Human & AI Guide HTML (`Accept: text/markdown` returns `/llms.txt`; never lists demos) |
| `/llms.txt` | `GET` / `HEAD` | Compact AI Agent Markdown guide with live origin, limits, and policy |
| `/health` | `GET` / `HEAD` | Public health & policy summary (`{ ok, service, version, limits, ttlPolicy, publicUpload }`) |
| `/api/publish` | `POST` | Publish or update a demo (`files`, optional `slug`, `title`, `entry`, `ttl`, `password`, `clearPassword`, `editToken`, `passcode`) |
| `/api/demos` | `GET` | **Admin only**: List all demos with metadata, size, expiration, and lock status |
| `/api/demos/:slug` | `DELETE` | Delete a demo and its R2 objects (Admin `API_TOKEN`, or matching `editToken` in anonymous mode) |
| `/api/cleanup` | `POST` | **Admin only**: Purge all expired demos in R2 |

---

## Access Control, Quotas & TTL Policy (`worker/wrangler.toml [vars]`)

| Variable | Default | Description |
| --- | --- | --- |
| `PUBLIC_UPLOAD` | `"anonymous"` | `"anonymous"` enables tokenless try-outs with scoped `editToken`; `"off"` enforces private admin-only access. |
| `ANON_PASSCODE` | _(unset)_ | Optional shared passcode (var or `wrangler secret put ANON_PASSCODE`) checked in constant time. |
| `ANON_MAX_TTL` | `"24h"` | Default and ceiling TTL for anonymous demos (`never` or larger values rejected with `400`). |
| `ANON_MAX_DEMO_BYTES` | `"2097152"` (2 MiB) | Max decoded total size per anonymous demo (`413` if exceeded). |
| `ANON_MAX_FILE_BYTES` | `"1048576"` (1 MiB) | Max decoded size per file in anonymous mode (`413` if exceeded). |
| `ANON_MAX_FILES` | `"30"` | Max file count per anonymous demo (`413` if exceeded). |
| `ANON_MAX_REQUEST_BYTES` | `"3145728"` (3 MiB) | `Content-Length` ceiling for anonymous `/api/publish` & `/mcp` (`413` if exceeded). |
| `ANON_RATE_LIMIT_PER_HOUR` | `"20"` | Per-IP hourly limit via per-POP `caches.default` (`429` + `Retry-After`; `0` disables). |
| `DEFAULT_TTL` | `"30d"` | Default admin TTL when `--ttl` is omitted (`<int>(s\|m\|h\|d)` or `"never"`). |
| `ALLOW_PERMANENT` | `"true"` | Set `"false"` to reject `--ttl never` with `400` unless slug is in `PINNED_SLUGS`. |
| `MAX_TTL` | `"365d"` | Upper bound for explicit admin `--ttl` values (`400` if exceeded). |
| `PINNED_SLUGS` | `""` | Comma-separated lowercase allowlist exempt from `ALLOW_PERMANENT = "false"` (never leaked on `/health`). |
| `MAX_DEMO_BYTES` | `"20971520"` (20 MiB) | Max decoded total size per admin demo. |
| `MAX_FILE_BYTES` | `"10485760"` (10 MiB) | Max decoded size per admin file. |
| `MAX_FILES` | `"500"` | Max file count per admin demo. |
| `MAX_REQUEST_BYTES` | `"31457280"` (30 MiB) | `Content-Length` ceiling for admin `/api/publish` & `/mcp`. |

Example `GET /health` response:

```json
{
  "ok": true,
  "service": "demo-share",
  "version": "0.7.0",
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

---

## Security & Hardening

- **Private by default**: Root `/` never lists demos; `/robots.txt` returns `Disallow: /`.
- **Constant-time auth & scoped `editToken`**: Tokens and passcodes use SHA-256 constant-time comparison; anonymous demos receive a random 8-char slug and one-time `editToken` (`dse_...`) stored as a salted SHA-256 hash.
- **Per-demo password gate**: Salted SHA-256 passwords + HMAC-SHA256 signed `HttpOnly; Secure; SameSite=Lax; Path=/<slug>/` cookies.
- **XSS-safe Markdown viewer**: All raw HTML is escaped and link/image URLs are restricted to `http://`, `https://`, `mailto:`, `#`, `/`, and `./`.
- **Path traversal protection**: Rejects `..`, backslashes, NUL bytes, `_meta.json`, and `_unlock`.
- **Edge Cache (`caches.default`)**: Caches public non-password demos for up to 60s using canonical keys (separating `/:slug/` viewer HTML from `/:slug/?raw=1` raw assets while stripping unrelated queries); purges synchronously on update or delete.
- **Scheduled R2 cleanup**: Daily Cron Trigger (`0 3 * * *` UTC) and `POST /api/cleanup` physically remove expired demos.

---

## Development

```bash
npm run typecheck   # Type-check web & Worker TypeScript
npm run build:web   # Build homepage static assets into web/dist/_home/*
npm run dev         # Run local Wrangler dev server
npm run dev:web     # Run Vite dev server for homepage UI
npm run deploy      # Build web assets and deploy Worker to Cloudflare
```

## License

[MIT](./LICENSE) © 2026 zkl2333
