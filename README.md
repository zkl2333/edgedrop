# EdgeDrop

English | [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Cloudflare Workers + R2](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20R2-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/)
[![MCP Ready](https://img.shields.io/badge/MCP-Streamable%20HTTP-6366F1)](https://modelcontextprotocol.io/)
[![Zero-Dep CLI](https://img.shields.io/badge/CLI-Node.js%20%3E%3D20%20Zero--Dep-339933?logo=node.js&logoColor=white)](#cli-cheat-sheet)

**EdgeDrop is an MIT-licensed, zero-secret AI artifact publisher on Cloudflare Workers + R2 — turn HTML prototypes, static builds, Markdown docs, and images into instant HTTPS links via CLI, Agent Skill, REST API, or Remote MCP.**

No accounts, no global API tokens, no Git repo or CI wait. Every published page gets an unguessable random short URL, a one-time scoped `editToken` for in-place updates or deletion, optional single-page password protection, and automatic TTL expiration.

---

## Architecture

```mermaid
flowchart LR
    Agent["AI Agent<br/>(Claude / Cursor / Antigravity)"] -->|Remote MCP /mcp| Worker
    Agent -->|Agent Skill| CLI["Zero-Dep CLI<br/>(edgedrop)"]
    Dev["Developer"] --> CLI
    CLI -->|REST API /api/*| Worker["Cloudflare Worker<br/>(Auto-Viewer · Password Gate · Stats · MCP)"]
    Worker <--> R2[("Cloudflare R2<br/>demos/&lt;slug&gt;/_meta.json<br/>demos/&lt;slug&gt;/files/*<br/>system/stats.json")]
    Viewer["Browser Visitor"] -->|HTTPS GET /:slug/| Worker
```

### Repository Structure

```text
edgedrop/
├── web/                        # Homepage app (React 19 + Tailwind CSS v4 + shadcn/ui Base UI + Lucide)
│   ├── src/
│   │   ├── components/         # InteractiveShowcase, FeaturesSection, FaqSection, StatusStatsStrip, HelpTip
│   │   ├── lib/                # Boot payload reader & formatting helpers
│   │   └── App.tsx             # Landing page layout
│   ├── vite.config.ts          # Builds static assets into dist/_home/*
│   └── package.json
├── worker/                     # Cloudflare Worker (TypeScript, zero runtime deps, zero secrets)
│   ├── src/
│   │   ├── index.ts            # Router: /, /_home/*, /api/stats, /llms.txt, Edge Cache, Auto-Viewer, /api/*, /mcp, Cron
│   │   ├── stats.ts            # Privacy-safe aggregate stats (60s edge cache + R2 system/stats.json)
│   │   ├── llms.ts             # Native GET /llms.txt Markdown guide for AI agents
│   │   ├── viewer.ts           # Inline XSS-safe Markdown reader & interactive image viewer (?raw=1)
│   │   ├── cache.ts            # Cloudflare caches.default canonical keys & active purge
│   │   ├── rateLimit.ts        # Lightweight per-POP IP hourly rate limiter via caches.default
│   │   ├── storage.ts          # R2 read/write, editToken ownership isolation, quotas, TTL & cleanup
│   │   ├── mcp.ts              # Streamable HTTP JSON-RPC 2.0 MCP server (publish_html, publish_files, delete_demo)
│   │   ├── crypto.ts           # editToken (ede_*), per-page sessionSecret & HMAC-SHA256 unlock cookies
│   │   ├── pages.ts            # Built-in 400 / 404 / 410 / unlock pages (zero external CDN)
│   │   ├── utils.ts            # MIME detection, content negotiation, path guard, TTL parser, slow CDN scan
│   │   └── types.ts            # Shared TypeScript interfaces
│   ├── wrangler.example.toml   # Clean Wrangler config template (wrangler.toml is gitignored)
│   └── package.json
├── cli/
│   └── edgedrop.mjs            # Zero-dependency Node.js >= 20 ESM CLI
├── scripts/
│   └── setup.mjs               # Interactive setup script (supports --dry-run)
├── skills/
│   └── edgedrop/
│       └── SKILL.md            # Standard Agent Skill definition
├── examples/
│   └── hello.html              # Lightweight zero-CDN interactive sample
└── package.json
```

---

## 3-Minute Quick Start

### Prerequisites

- **Node.js >= 20**
- A **Cloudflare account** with R2 enabled and a custom domain zone managed by Cloudflare
- Authenticated Wrangler CLI (`cd worker && npm install && npx wrangler login`)

### Interactive Setup

```bash
git clone https://github.com/zkl2333/edgedrop.git
cd edgedrop
npm run setup
```

`npm run setup` builds the homepage assets, generates your gitignored `worker/wrangler.toml`, creates the R2 bucket, deploys the Worker, saves your default service URL to `~/.config/edgedrop/config.json`, and optionally installs `~/.local/bin/edgedrop` and `~/.agents/skills/edgedrop/SKILL.md`. No secrets to manage.

> Preview without modifying files or touching Cloudflare:
> ```bash
> node scripts/setup.mjs --dry-run --yes --domain drop.example.com
> ```

---

## CLI Cheat Sheet

```bash
# Publish HTML, Markdown, image, or build directory
# One-time editToken is auto-saved to ~/.config/edgedrop/drops.json (0600)
edgedrop ./prototype.html --url https://drop.example.com
edgedrop ./report.md --title "Architecture Review" --ttl 7d
edgedrop ./mockup.png
edgedrop ./dist --entry index.html

# Update in place, password-gate, pre-flight slow CDN check, local list, delete
edgedrop ./prototype.html --slug <returned-slug>
edgedrop ./secret.html --password "your-passphrase"
edgedrop ./secret.html --slug <returned-slug> --clear-password
edgedrop check ./dist
edgedrop list
edgedrop delete <returned-slug>
```

---

## Remote MCP Integration

Standard **Streamable HTTP MCP** at `POST https://drop.example.com/mcp`:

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

| Tool | Description |
| --- | --- |
| `publish_html` | Publish a standalone HTML string as `index.html` and return URL + one-time `editToken` |
| `publish_files` | Publish a multi-file bundle, Markdown doc, or image (`utf8`/`base64`, optional `entry`) |
| `delete_demo` | Delete a published page and all R2 objects using `slug` + `editToken` |

---

## Agent Skill

```bash
npx skills add zkl2333/edgedrop --skill edgedrop -g
```

Skill definition: [`skills/edgedrop/SKILL.md`](./skills/edgedrop/SKILL.md).

---

## REST API & Configuration

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/` | `GET` / `HEAD` | Homepage (`Accept: text/markdown` returns `/llms.txt`) |
| `/llms.txt` | `GET` / `HEAD` | Compact AI Agent guide with live origin, limits, and TTL |
| `/health` | `GET` / `HEAD` | Public health, edge `colo`, cleanup schedule, limits & TTL |
| `/api/stats` | `GET` / `HEAD` | Public aggregate counts & bytes (60s cache; `404` if `PUBLIC_STATS="false"`) |
| `/api/publish` | `POST` | Publish a new page or update an existing one with `editToken` |
| `/api/demos/:slug` | `DELETE` | Delete a page and its R2 objects with `X-Edit-Token` |

### Worker Variables (`worker/wrangler.toml [vars]`)

| Variable | Default | Description |
| --- | --- | --- |
| `DEFAULT_TTL` | `"24h"` | Default expiration when `ttl` is omitted |
| `MAX_TTL` | `"7d"` | Maximum allowed `ttl` duration |
| `MAX_DEMO_BYTES` | `"5242880"` (5 MiB) | Max decoded total size per page |
| `MAX_FILE_BYTES` | `"2097152"` (2 MiB) | Max decoded size per file |
| `MAX_FILES` | `"50"` | Max file count per page |
| `MAX_REQUEST_BYTES` | `"6291452"` (6 MiB) | `Content-Length` ceiling for `/api/publish` & `/mcp` |
| `RATE_LIMIT_PER_HOUR` | `"30"` | Per-IP hourly publish limit via `caches.default` (`0` disables) |
| `PUBLIC_STATS` | `"true"` | `"true"` enables `/api/stats` & footer telemetry; `"false"` returns `404` |

---

## Security & Privacy

- **Zero enumeration**: No server listing endpoint exists; `/api/stats` only exposes aggregate counts and bytes; `/robots.txt` returns `Disallow: /`.
- **Per-page `editToken` isolation**: Each page gets a random 8-character slug and one-time `editToken` (`ede_...`) stored as a salted SHA-256 hash.
- **Per-page password gate**: Salted SHA-256 password hash + per-page random `sessionSecret` signing `HttpOnly; Secure; SameSite=Lax; Path=/<slug>/` cookies.
- **XSS-safe Markdown viewer**: Escapes all raw HTML and restricts URLs to safe protocols.
- **Scheduled R2 cleanup**: Expired pages immediately return `410 Gone` and are purged daily (`0 3 * * *` UTC).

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
