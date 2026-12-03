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
| Built-in Remote MCP (`/mcp`) | **Yes (Streamable HTTP)** | No | No |
| Agent Skill (`npx skills add`) | **Yes** | No | No |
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
│   │   ├── index.ts            # Router: Edge Cache, public serving, password unlock, /api/*, /mcp, Cron
│   │   ├── cache.ts            # Cloudflare caches.default canonical keys & active purge
│   │   ├── storage.ts          # R2 read/write, size limits, stale-file & expired demo cleanup
│   │   ├── mcp.ts              # Streamable HTTP JSON-RPC 2.0 MCP server
│   │   ├── crypto.ts           # Constant-time auth, salted SHA-256, HMAC-SHA256 cookies
│   │   ├── pages.ts            # Built-in landing / 404 / 410 / unlock pages (zero external CDN)
│   │   ├── utils.ts            # MIME detection, path traversal guard, TTL parser, slow CDN scan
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
│   └── hello.html              # Zero-CDN interactive sample page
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

### Publish Your First Demo

```bash
demo-share ./examples/hello.html --slug hello --title "Hello demo-share"
```

Open `https://demo.example.com/hello/` in your browser!

---

## CLI Cheat Sheet

```bash
# Publish a single HTML file (random slug; non-index.html is mapped to index.html)
demo-share ./prototype.html --title "Interactive Prototype"

# Publish with a custom slug, or update the same URL in place later
demo-share ./prototype.html --slug my-proto --title "My Prototype v2"

# Publish a multi-file static directory (skips .git, node_modules, .DS_Store; auto base64 for binaries)
demo-share ./dist --slug dashboard-poc --entry index.html

# Set automatic expiration (s / m / h / d / never; expired demos return HTTP 410 Gone)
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

1. Environment variables: `DEMO_SHARE_URL` and `DEMO_SHARE_TOKEN`
2. Explicit config file path in `DEMO_SHARE_CONFIG`
3. `os.homedir()` → `~/.config/demo-share/config.json`
4. Fallback `os.userInfo().homedir` → `<real-user-home>/.config/demo-share/config.json` (when `$HOME` is isolated)

Config file format (`chmod 600`):

```json
{
  "url": "https://demo.example.com",
  "token": "<YOUR_API_TOKEN>"
}
```

---

## Remote MCP Integration

Your deployed Worker exposes a standard **Streamable HTTP MCP** endpoint at `POST https://demo.example.com/mcp` (authenticated with `Authorization: Bearer <YOUR_API_TOKEN>`).

### Exposed MCP Tools

| Tool | Description |
| --- | --- |
| `publish_html` | Publish a standalone HTML string directly as `index.html` (supports `slug`, `title`, `ttl`, `password`, `clearPassword`) |
| `publish_files` | Publish a multi-file bundle (`utf8` or `base64` encoded files + optional `entry`) |
| `list_demos` | List all published demos sorted by most recently updated |
| `delete_demo` | Delete a demo and all its stored R2 objects by `slug` |

### Client Configuration (Claude / Cursor / Antigravity / MCP Clients)

Replace `demo.example.com` with your domain and `<YOUR_API_TOKEN>` with the token from `~/.config/demo-share/config.json`:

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

All `/api/*` routes require `Authorization: Bearer <YOUR_API_TOKEN>`.

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/health` | `GET` | Public health check (`{ ok, service, version, limits }`) |
| `/api/publish` | `POST` | Publish or update a demo (`files`, optional `slug`, `title`, `entry`, `ttl`, `password`, `clearPassword`) |
| `/api/demos` | `GET` | List all demos with metadata, size, expiration, and lock status |
| `/api/demos/:slug` | `DELETE` | Delete a demo and remove all R2 objects under `demos/<slug>/` |
| `/api/cleanup` | `POST` | Manually trigger physical deletion of all expired demos in R2 (`{ ok, scannedDemos, expiredSlugs, deletedObjects }`) |

---

## Security & Hardening

- **Private by default**: The root `/` landing page never lists published demos, and `/robots.txt` serves `Disallow: /`.
- **Constant-time token comparison**: Bearer tokens are compared with a SHA-256 digest constant-time comparison to prevent timing side-channels.
- **Per-demo password gate**: Passwords are stored as salted SHA-256 hashes (`sha256:<salt>:<digest>`); unlocking issues an HMAC-SHA256 signed cookie (`HttpOnly; Secure; SameSite=Lax; Path=/<slug>/`) bound to both the slug and current password hash.
- **Path traversal protection**: Both raw URLs and uploaded relative file paths reject `..`, backslashes, NUL bytes, and reserved internal paths (`_meta.json`, `_unlock`).
- **Edge Cache (`caches.default`)**: Public non-password demos (`GET`/`HEAD`) are cached at the Cloudflare edge for up to 60s using query-stripped canonical URLs (preventing query-string cache-busting) with `X-Demo-Cache: HIT | MISS | BYPASS`. Password-protected demos and demos expiring within 5 seconds always return `BYPASS` and are never cached; in-place updates, password additions, and deletions synchronously purge cached URLs.
- **Hard upload size limits (`413 Payload Too Large`)**: Enforces configurable env vars `MAX_REQUEST_BYTES` (default 30 MiB, pre-checked via `Content-Length` on `/api/publish` and `/mcp`), `MAX_DEMO_BYTES` (default 20 MiB total decoded size), `MAX_FILE_BYTES` (default 10 MiB per file), and `MAX_FILES` (default 500) before writing anything to R2. Current limits are exposed on `GET /health`.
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
