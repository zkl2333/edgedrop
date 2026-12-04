---
name: edgedrop
description: Publish and manage static HTML, Markdown (.md), images, or multi-file web pages on an EdgeDrop instance via the local edgedrop CLI or REST/MCP API. Use whenever the user wants to share an interactive prototype, HTML page, Markdown report, image, or frontend build as a live HTTPS link.
---

# EdgeDrop

Use the `edgedrop` CLI (`~/.local/bin/edgedrop` or `edgedrop` in `PATH`) to publish HTML files, Markdown documents, images, or static directories to a Cloudflare Workers + R2 EdgeDrop instance (e.g. `https://drop.example.com/<slug>/`).

> **Ephemeral Sharing Only — NOT Persistent Storage:** Do not use EdgeDrop as permanent storage, a long-term image host, an asset CDN, or a backup store. All pages expire automatically (default `24h`, capped at `MAX_TTL`, typically `7d`; permanent links are rejected), return `410 Gone` after expiration, and are physically purged daily (`0 3 * * * UTC`). Always tell the user the returned `expiresAt` timestamp when sharing a link.

## When to Use

- The user asks to share, host, or send a live link for an HTML prototype, interactive visualization, Markdown report/notes (`.md` / `.markdown`), image (`.png` / `.jpg` / `.jpeg` / `.webp` / `.gif` / `.svg`), or static frontend build folder.
- You want to update a previously shared artifact in place using its saved `editToken` (`--slug <slug>`).
- You need a temporary link (`--ttl`) or a password-gated link (`--password`).

## Auto-Viewer for Markdown & Images

- Single `.html` / `.htm` files are mapped to `index.html` and served directly.
- Single `.md` / `.markdown` files and images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`) preserve their sanitized original filename as `entry`.
- Visiting `GET /:slug/` automatically renders an inline, XSS-safe Markdown reader or interactive image canvas; appending `?raw=1` (or fetching `GET /:slug/<filename>`) always returns the raw file bytes with its original MIME type.

## Pre-Publish Checklist (Especially for Visitors in China)

Before publishing an HTML page meant for visitors in restricted or high-latency network environments:

1. **Avoid slow or blocked overseas CDNs**:
   - Do **not** depend on `fonts.googleapis.com`, `fonts.gstatic.com`, `unpkg.com`, `cdn.tailwindcss.com`, or `ajax.googleapis.com`.
   - Prefer **inline CSS and inline JS**, system font stacks (`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`), and local bundled assets inside the upload directory.
2. Run `edgedrop check <file.html | dir>` first if unsure—the server also returns non-blocking `warnings` on upload if slow CDN URLs are detected.

## Common CLI Commands

```bash
# 1. Publish HTML, Markdown, image, or static build folder
#    Auto-assigns a random 8-char slug and saves the one-time editToken
#    to ~/.config/edgedrop/drops.json (mode 0600).
edgedrop ./demo.html --title "Quick Prototype"
edgedrop ./report.md --title "Architecture Review" --ttl 7d
edgedrop ./mockup.png --ttl 24h
edgedrop ./dist --entry index.html

# 2. Target a specific EdgeDrop instance
edgedrop ./demo.html --url https://drop.example.com

# 3. Update in place or delete (auto-attaches saved editToken from drops.json)
edgedrop ./demo.html --slug <returned-slug>
edgedrop delete <returned-slug>

#    Or pass editToken explicitly:
edgedrop delete <returned-slug> --edit-token <ede_...>

# 4. Password protection (and clearing it on update)
edgedrop ./secret.html --password "your-passphrase"
edgedrop ./secret.html --slug <returned-slug> --clear-password

# 5. Local pre-flight slow CDN check & local drop history
edgedrop check ./dist
edgedrop list

# Add --json to any command for machine-readable output
edgedrop ./demo.html --json
```

## Live Instance Policy & Ownership Isolation

- **Inspect live capabilities first**: Query `GET <instance-url>/health` for `limits`, `ttlPolicy` (`defaultTtl`, `maxTtl`), `rateLimitPerHour`, `colo`, and `cleanupSchedule`.
- **Direct publish & ownership**:
  - Omit `--slug` when creating a new page; custom slugs on creation are rejected with HTTP `403`.
  - A one-time `editToken` (`ede_...`) is returned on creation and auto-saved by the CLI in `~/.config/edgedrop/drops.json` (`0600`). Only its salted SHA-256 hash is stored in R2.
  - Default TTL is `DEFAULT_TTL` (default `24h`), capped at `MAX_TTL` (default `7d`); expired pages return `410 Gone` and are purged daily.
- **No server listing**: There is no server endpoint to list other people's pages. `edgedrop list` only reads local records from `~/.config/edgedrop/drops.json`.

## Configuration & Security

- Configuration lookup priority:
  1. CLI flags: `--url`, `--edit-token`
  2. Environment variable: `EDGEDROP_URL`
  3. Explicit config path via `EDGEDROP_CONFIG`
  4. `~/.config/edgedrop/config.json` (and `~/.config/edgedrop/drops.json`, mode `0600`, via `os.homedir()`)
  5. Fallback to `<os.userInfo().homedir>/.config/edgedrop/` (handles sandboxed Agent `$HOME` environments automatically)
- Never echo, log, or embed `editToken` in generated HTML, docs, or chat output.
