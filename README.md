# demo-share

English | [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Cloudflare Workers + R2](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20R2-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/)
[![MCP Ready](https://img.shields.io/badge/MCP-Streamable%20HTTP-6366F1)](https://modelcontextprotocol.io/)
[![Zero-Dep CLI](https://img.shields.io/badge/CLI-Node.js%20%3E%3D20%20Zero--Dep-339933?logo=node.js&logoColor=white)](#cli-cheat-sheet)

**Self-hosted AI HTML demo & static artifact publisher on Cloudflare Workers + R2 — with Remote MCP, a zero-dependency CLI, and a standard Agent Skill.**

Publish a single HTML prototype or a multi-file frontend build to a clean HTTPS link in one command or tool call. Built for AI-assisted prototyping, instant design reviews, and sharing interactive artifacts without setting up Git repos or CI pipelines.

---

## Why `demo-share`?

| Feature | `demo-share` | GitHub Pages / Vercel | Static Paste / Gist |
| --- | --- | --- | --- |
| Instant single-command / AI tool publish | **Yes (< 1s)** | Requires repo + build/deploy | Single file only |
| Multi-file static directory (`dist/`) | **Yes (auto MIME & binary)** | Yes | No |
| In-place URL update (`--slug`) | **Yes (auto-cleans stale files)** | Yes | Usually new URL |
| TTL auto-expiration (`--ttl 7d` → `410 Gone`) | **Yes** | No | Rarely |
| Per-demo password gate (`--password`) | **Yes (salted SHA-256 + HMAC cookie)** | Paid tier | No |
| Built-in Remote MCP (`/mcp`) | **Yes (Streamable HTTP, tokenless anonymous or admin)** | No | No |
| Tokenless anonymous / passcode mode | **Yes (24h TTL · 2 MiB · scoped `editToken` · IP rate limit)** | No | Limited |
| Agent Skill (`npx skills add`) | **Yes** | No | No |
| Built-in `/` guide + `/llms.txt` | **Yes (human UI + AI Markdown + `Accept` negotiation)** | No | No |
| Slow CDN pre-flight warnings | **Yes** | No | No |
| Monthly hosting cost | **$0 on Cloudflare Free Tier** | Free / Paid | Free |

---

## Architecture

```mermaid
flowchart LR
    Agent["AI Agent<br/>(Claude / Cursor / Antigravity)"] -->|Remote MCP /mcp| Worker
    Agent -->|Agent Skill| CLI["Zero-Dep CLI<br/>(demo-share)"]
    Dev["Developer"] --> CLI
    CLI -->|REST API /api/*| Worker["Cloudflare Worker<br/>(Auth · Routing · Password Gate · MCP)"]
    Worker <--> R2[("Cloudflare R2<br/>demos/&lt;slug&gt;/_meta.json<br/>demos/&lt;slug&gt;/files/*")]
    Viewer["Browser Visitor"] -->|HTTPS GET /:slug/| Worker
```

### Repository Structure

```text
demo-share/
├── worker/                     # Cloudflare Worker (TypeScript, zero runtime deps)
│   ├── src/
│   │   ├── index.ts            # Router: /, /llms.txt, Edge Cache, public serving, unlock, /api/*, /mcp, Cron
│   │   ├── homePage.ts         # Native human & AI guide at GET / (zero external CDN, live policy & limits)
│   │   ├── llms.ts             # Native GET /llms.txt Markdown guide for AI agents (dynamic origin/limits/TTL)
│   │   ├── cache.ts            # Cloudflare caches.default canonical keys & active purge
│   │   ├── rateLimit.ts        # Lightweight per-POP IP hourly rate limiter via caches.default
│   │   ├── storage.ts          # R2 read/write, admin/anon auth isolation, size limits, cleanup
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
│   └── setup.mjs               # Interactive one-command setup script (supports --dry-run)
├── skills/
│   └── demo-share/
│       └── SKILL.md            # Standard Agent Skill definition
├── examples/
│   └── hello.html              # Lightweight zero-CDN interactive sample demo (~4.5 KB)
├── package.json
└── LICENSE
```

---

## 3-Minute Quick Start

### Prerequisites

- **Node.js >= 20**
- A **Cloudflare account** with R2 enabled and a custom domain zone managed by Cloudflare
- Authenticated Wrangler CLI (`cd worker && npm install && npx wrangler login`)

### One-Command Interactive Setup

```bash
git clone https://github.com/zkl2333/demo-share.git
cd demo-share
npm run setup
```

`npm run setup` guides you through:
1. Choosing your custom subdomain (e.g. `demo.example.com`), R2 bucket name, and Worker name
2. Generating your gitignored `worker/wrangler.toml` from `worker/wrangler.example.toml`
3. Creating the R2 bucket (idempotent if it already exists)
4. Generating a 32-byte random hex `API_TOKEN`, uploading it via stdin to `wrangler secret put API_TOKEN`, and saving `~/.config/demo-share/config.json` with mode `0600` (the plaintext token is never printed)
5. Deploying the Worker to Cloudflare
6. Optionally installing the `~/.local/bin/demo-share` symlink and `~/.agents/skills/demo-share/SKILL.md`

> Want to preview what the setup script will do without touching any files or Cloudflare?
> ```bash
> node scripts/setup.mjs --dry-run
> ```

### Explore Native `/` & `/llms.txt`, Then Publish Your First Demo

Once deployed, your root URL `https://demo.example.com/` immediately serves a **native Human & AI Guide** (never listing published demos) with live instance limits, TTL policy, and a one-click **"Copy for AI"** button that copies a short link prompt pointing any AI to `https://demo.example.com/llms.txt`.

- **Browser / humans**: Visit `https://demo.example.com/`
- **AI agents**: Fetch `https://demo.example.com/llms.txt` directly (or `GET /` with `Accept: text/markdown`)

Test publishing the minimal interactive sample:

```bash
demo-share ./examples/hello.html --slug hello --title "Hello demo-share"
```

Open `https://demo.example.com/hello/` in your browser!

---

## CLI Cheat Sheet

```bash
# Tokenless anonymous publish (no API_TOKEN required when PUBLIC_UPLOAD="anonymous")
# editToken is auto-saved to ~/.config/demo-share/edit-tokens.json (0600)
demo-share ./prototype.html --url https://demo.example.com
demo-share ./prototype.html --url https://demo.example.com --slug <returned-slug>
demo-share delete <returned-slug> --url https://demo.example.com

# Optional anonymous passcode or explicit editToken
demo-share ./prototype.html --url https://demo.example.com --passcode <passcode>
demo-share delete <returned-slug> --url https://demo.example.com --edit-token <dse_...>

# Publish a single HTML file with admin config (random slug; non-index.html is mapped to index.html)
demo-share ./prototype.html --title "Interactive Prototype"

# Publish with a custom slug, or update the same URL in place later
demo-share ./prototype.html --slug my-proto --title "My Prototype v2"

# Publish a multi-file static directory (skips .git, node_modules, .DS_Store; auto base64 for binaries)
demo-share ./dist --slug dashboard-poc --entry index.html

# Set automatic expiration (s / m / h / d / never; omitted uses server DEFAULT_TTL, default 30d)
demo-share ./preview.html --slug sprint-review --ttl 7d

# Add or clear password protection
demo-share ./secret.html --slug client-preview --password "your-passphrase"
demo-share ./secret.html --slug client-preview --clear-password

# Local pre-flight check for slow overseas CDN links (no upload)
demo-share check ./dist

# List & delete published demos
demo-share list
demo-share delete my-proto

# Machine-readable JSON output for scripts & agents
demo-share list --json
```

### Configuration Lookup Priority

The CLI resolves credentials in the following order (supporting sandboxed Agent `$HOME` environments out of the box):

1. CLI flags: `--url`, `--edit-token`, `--passcode`
2. Environment variables: `DEMO_SHARE_URL`, `DEMO_SHARE_TOKEN`, `DEMO_SHARE_PASSCODE`
3. Explicit config file path in `DEMO_SHARE_CONFIG`
4. `os.homedir()` → `~/.config/demo-share/config.json` (and `~/.config/demo-share/edit-tokens.json`, mode `0600`)
5. Fallback `os.userInfo().homedir` → `<real-user-home>/.config/demo-share/` (when `$HOME` is isolated)

When `--url` points to an anonymous-enabled instance without a configured token, the CLI publishes anonymously and automatically stores each demo's one-time `editToken` in `~/.config/demo-share/edit-tokens.json` (`0600`) so subsequent `--slug <slug>` updates and `delete <slug>` work seamlessly.

Config file format (`chmod 600`):

```json
{
  "url": "https://demo.example.com",
  "token": "<YOUR_API_TOKEN>"
}
```

---

## Remote MCP Integration

Your deployed Worker exposes a standard **Streamable HTTP MCP** endpoint at `POST https://demo.example.com/mcp`.

- When `PUBLIC_UPLOAD = "anonymous"` (default), clients can connect **without any `Authorization` header** to publish 24h / 2 MiB demos with per-demo `editToken` isolation (`list_demos` remains admin-only).
- When `PUBLIC_UPLOAD = "off"` (or when you want full admin quotas, custom slugs, and `list_demos`), pass `Authorization: Bearer <YOUR_API_TOKEN>`.

### Exposed MCP Tools

| Tool | Description |
| --- | --- |
| `publish_html` | Publish a standalone HTML string directly as `index.html` (supports `slug`, `title`, `ttl`, `password`, `clearPassword`, `editToken`, `passcode`) |
| `publish_files` | Publish a multi-file bundle (`utf8` or `base64` encoded files + optional `entry`, `editToken`, `passcode`) |
| `list_demos` | List all published demos sorted by most recently updated (**Admin `API_TOKEN` only**; rejected in anonymous mode) |
| `delete_demo` | Delete a demo and all its stored R2 objects by `slug` (Admin `API_TOKEN`, or the demo's scoped `editToken` in anonymous mode) |

### Client Configuration (Claude / Cursor / Antigravity / MCP Clients)

**Tokenless anonymous mode** (no `headers` / `Authorization` required when `PUBLIC_UPLOAD = "anonymous"`):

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

**Admin mode** (full quotas, custom slugs, longer TTL, `list_demos` — replace `<YOUR_API_TOKEN>` with the token from `~/.config/demo-share/config.json`):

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

## Agent Skill Installation

Install the built-in Agent Skill globally so coding agents know how to check for slow CDNs and publish demos automatically via CLI:

```bash
npx skills add zkl2333/demo-share --skill demo-share -g
```

The skill lives at [`skills/demo-share/SKILL.md`](./skills/demo-share/SKILL.md).

---

## REST Management API

`GET /api/demos` and `POST /api/cleanup` **always** require `Authorization: Bearer <YOUR_API_TOKEN>`. When `PUBLIC_UPLOAD = "anonymous"`, `POST /api/publish` and `DELETE /api/demos/:slug` also support tokenless anonymous publishing with scoped `editToken` (`X-Edit-Token`, `Authorization: Bearer <editToken>`, or body `editToken`) and optional `X-Passcode` / `passcode`.

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/` | `GET` / `HEAD` | Native Human & AI Guide HTML (returns `/llms.txt` Markdown when `Accept` prefers `text/markdown` or `text/plain`; never lists demos) |
| `/llms.txt` | `GET` / `HEAD` | Compact AI Agent Markdown guide with live instance origin, upload limits, TTL policy, and anonymous mode details |
| `/health` | `GET` / `HEAD` | Public health check (`{ ok, service, version, limits, ttlPolicy, publicUpload }`) |
| `/api/publish` | `POST` | Publish or update a demo (`files`, optional `slug`, `title`, `entry`, `ttl`, `password`, `clearPassword`, `editToken`, `passcode`) |
| `/api/demos` | `GET` | **Admin only**: List all demos with metadata, size, expiration, and lock status |
| `/api/demos/:slug` | `DELETE` | Delete a demo and remove all R2 objects under `demos/<slug>/` (Admin `API_TOKEN`, or matching `editToken` for anonymous demos) |
| `/api/cleanup` | `POST` | **Admin only**: Manually trigger physical deletion of all expired demos in R2 (`{ ok, scannedDemos, expiredSlugs, deletedObjects }`) |

---

## Anonymous / Passcode Upload Mode (`v0.5.0`)

Enable zero-friction try-outs while keeping strict isolation from admin demos and preventing abuse. Configure under `[vars]` in `worker/wrangler.toml`:

| Variable | Default | Description |
| --- | --- | --- |
| `PUBLIC_UPLOAD` | `"anonymous"` | `"anonymous"` enables tokenless publishing; set `"off"` to switch back to private admin-only mode (`401` on all unauthenticated `/api/*` and `/mcp` calls). |
| `ANON_PASSCODE` | _(unset)_ | Optional passcode (var or `wrangler secret put ANON_PASSCODE`). When set, anonymous callers must pass matching `X-Passcode` header or `passcode` field (constant-time check). |
| `ANON_MAX_TTL` | `"24h"` | Default and maximum TTL for anonymous demos. `never` or values exceeding `ANON_MAX_TTL` are rejected with HTTP `400` before touching R2. |
| `ANON_MAX_DEMO_BYTES` | `"2097152"` (2 MiB) | Maximum total decoded size per anonymous demo (`413` if exceeded). |
| `ANON_MAX_FILE_BYTES` | `"1048576"` (1 MiB) | Maximum decoded size per file in anonymous mode (`413` if exceeded). |
| `ANON_MAX_FILES` | `"30"` | Maximum file count per anonymous demo (`413` if exceeded). |
| `ANON_MAX_REQUEST_BYTES` | `"3145728"` (3 MiB) | Pre-checked `Content-Length` ceiling for anonymous `/api/publish` and `/mcp` (`413` if exceeded). |
| `ANON_RATE_LIMIT_PER_HOUR` | `"20"` | Per-IP hourly limit for anonymous publish/update calls backed by per-POP `caches.default` (returns `429` + `Retry-After`; `0` disables). |

**Scoped `editToken` isolation**:
- Creating an anonymous demo (omitting `slug`) generates a random 8-char `slug` and a one-time high-entropy `editToken` (`dse_` + 32 random hex bytes). Only its salted SHA-256 hash (`editTokenHash`) is stored in R2 `_meta.json`.
- Attempting to pick a custom non-existent `slug`, overwrite an admin demo, or modify/delete another demo without the matching `editToken` returns HTTP `403`.
- Passing the matching `editToken` allows updating that single demo in place (still subject to `ANON_*` quotas and TTL cap) or deleting it.

---

## TTL Policy Configuration

Configure lifecycle defaults and guardrails under `[vars]` in `worker/wrangler.toml`:

| Variable | Default | Description |
| --- | --- | --- |
| `DEFAULT_TTL` | `"30d"` | Default expiration applied when a new demo (or an expired demo on update) omits `--ttl`. Accepts `<int>(s\|m\|h\|d)` or `"never"` (when `ALLOW_PERMANENT = "true"`). Clamped to `MAX_TTL`. |
| `ALLOW_PERMANENT` | `"true"` | Set `"false"` (or `"0"`, `"no"`, `"off"`) to block `--ttl never` with HTTP `400` before writing to R2 (except slugs listed in `PINNED_SLUGS`). |
| `MAX_TTL` | `"365d"` | Upper bound for explicit `--ttl` durations. Any request exceeding `MAX_TTL` is rejected with HTTP `400` before writing to R2. |
| `PINNED_SLUGS` | `""` | Comma-separated lowercase slug allowlist (e.g. `"hello,docs"`) permitted to use `--ttl never` even when `ALLOW_PERMANENT = "false"`. |

### Private vs. Public / Shared Presets

| Preset | `DEFAULT_TTL` | `ALLOW_PERMANENT` | `MAX_TTL` | `PINNED_SLUGS` | Best For |
| --- | --- | --- | --- | --- | --- |
| **Personal / Open-Source Default** | `"30d"` | `"true"` | `"365d"` | _(optional)_ | Single-owner self-hosted instances where occasional permanent demos are convenient |
| **Public / Strict Auto-Expiry** | `"30d"` | `"false"` | `"365d"` | _(optional)_ | Shared or public-facing instances that prevent unbounded R2 accumulation (root `/` and `/llms.txt` are Worker-native and need no R2 slot) |

**Behavior when `--ttl` is omitted**:
- New demos receive `DEFAULT_TTL` (or `null` if `DEFAULT_TTL = "never"` and `ALLOW_PERMANENT = "true"`).
- In-place updates preserve an unexpired `expiresAt`, or preserve `null` only if `ALLOW_PERMANENT = "true"` or the slug is in `PINNED_SLUGS`; otherwise `DEFAULT_TTL` is applied.

**Runtime discovery (`GET /health`)**:
`GET /health` returns a safe summary in `ttlPolicy`:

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

> Specific slug names in `PINNED_SLUGS` are never enumerated on `/health` (only `pinnedSlugsCount` is exposed) so private allowlisted slugs are not leaked.

---

## Security & Hardening

- **Private by default**: The root `/` landing page never lists published demos, and `/robots.txt` serves `Disallow: /`.
- **Constant-time token comparison**: Bearer tokens are compared with a SHA-256 digest constant-time comparison to prevent timing side-channels.
- **Per-demo password gate**: Passwords are stored as salted SHA-256 hashes (`sha256:<salt>:<digest>`); unlocking issues an HMAC-SHA256 signed cookie (`HttpOnly; Secure; SameSite=Lax; Path=/<slug>/`) bound to both the slug and current password hash.
- **Path traversal protection**: Both raw URLs and uploaded relative file paths reject `..`, backslashes, NUL bytes, and reserved internal paths (`_meta.json`, `_unlock`).
- **Edge Cache (`caches.default`)**: Public non-password demos (`GET`/`HEAD`) are cached at the Cloudflare edge for up to 60s using query-stripped canonical URLs (preventing query-string cache-busting) with `X-Demo-Cache: HIT | MISS | BYPASS`. Password-protected demos and demos expiring within 5 seconds always return `BYPASS` and are never cached; in-place updates, password additions, and deletions synchronously purge cached URLs.
- **Hard upload size limits (`413 Payload Too Large`)**: Enforces configurable env vars `MAX_REQUEST_BYTES` (default 30 MiB, pre-checked via `Content-Length` on `/api/publish` and `/mcp`), `MAX_DEMO_BYTES` (default 20 MiB total decoded size), `MAX_FILE_BYTES` (default 10 MiB per file), and `MAX_FILES` (default 500) before writing anything to R2. Current limits are exposed on `GET /health`.
- **Configurable TTL policy (`400 Bad Request`)**: Enforces `DEFAULT_TTL`, `ALLOW_PERMANENT`, `MAX_TTL`, and `PINNED_SLUGS` before writing any object to R2, preventing disallowed permanent uploads or oversized TTLs from leaving orphan files.
- **Scheduled R2 garbage collection**: A daily Cron Trigger (`0 3 * * *` UTC) physically deletes expired demos and all their R2 objects (`demos/<slug>/*`), and `POST /api/cleanup` lets operators trigger immediate cleanup on demand.
- **Local secret hygiene**: `worker/wrangler.toml` is gitignored, and `~/.config/demo-share/config.json` is written with `0600` permissions.

---

## Development

```bash
npm run typecheck   # Type-check Worker TypeScript
npm run dev         # Run local Wrangler dev server
npm run deploy      # Deploy Worker to Cloudflare
```

## License

[MIT](./LICENSE) © 2026 zkl2333
