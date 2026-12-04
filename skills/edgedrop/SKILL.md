---
name: edgedrop
description: Publish and manage static HTML, Markdown (.md), images, or multi-file web demos on an EdgeDrop instance via the local edgedrop CLI (supporting both admin API_TOKEN mode and tokenless anonymous/passcode mode with scoped editToken). Use whenever the user wants to share an interactive prototype, HTML page, Markdown report, image, or frontend build as a live HTTPS link.
---

# EdgeDrop

Use the `edgedrop` CLI (`~/.local/bin/edgedrop` or `edgedrop` in `PATH`) to publish HTML files, Markdown documents, images, or static directories to a Cloudflare Workers + R2 EdgeDrop instance (e.g. `https://drop.example.com/<slug>/`).

## When to Use

- The user asks to share, host, or send a live link for an HTML prototype, interactive visualization, Markdown report/notes (`.md` / `.markdown`), image (`.png` / `.jpg` / `.jpeg` / `.webp` / `.gif` / `.svg`), or static frontend build folder.
- You want to update a previously shared artifact in place without changing its URL (`--slug`).
- You need a temporary link (`--ttl`) or a password-gated link (`--password`).
- You want a quick tokenless anonymous publish to a public EdgeDrop instance (`--url <instance-url>`).

## Auto-Viewer for Markdown & Images

- Single `.html` / `.htm` files are mapped to `index.html` and served directly.
- Single `.md` / `.markdown` files and images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`) preserve their sanitized original filename as `entry`.
- Visiting `GET /:slug/` automatically renders an inline, XSS-safe Markdown reader or interactive image canvas; appending `?raw=1` (or fetching `GET /:slug/<filename>`) always returns the raw file bytes with its original MIME type.

## Pre-Publish Checklist (Especially for Visitors in China)

Before publishing an HTML demo meant for visitors in restricted or high-latency network environments:

1. **Avoid slow or blocked overseas CDNs**:
   - Do **not** depend on `fonts.googleapis.com`, `fonts.gstatic.com`, `unpkg.com`, `cdn.tailwindcss.com`, or `ajax.googleapis.com`.
   - Prefer **inline CSS and inline JS**, system font stacks (`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`), and local bundled assets inside the upload directory.
2. Run `edgedrop check <file.html | dir>` first if unsure—the server will also return non-blocking `warnings` on upload if slow CDN URLs are detected.

## Common CLI Commands

```bash
# 1. Tokenless anonymous publish (no API_TOKEN required when server has PUBLIC_UPLOAD="anonymous")
#    Auto-assigns a random 8-char slug (24h max TTL, 2 MiB max demo, 30 files) and saves the
#    one-time editToken to ~/.config/edgedrop/edit-tokens.json (mode 0600).
edgedrop ./demo.html --url https://drop.example.com --title "Quick Prototype"

#    Update or delete that anonymous page later (auto-attaches saved editToken):
edgedrop ./demo.html --url https://drop.example.com --slug <returned-slug>
edgedrop delete <returned-slug> --url https://drop.example.com

#    Optional passcode or explicit editToken:
edgedrop ./demo.html --url https://drop.example.com --passcode <passcode>
edgedrop delete <returned-slug> --url https://drop.example.com --edit-token <ede_...>

# 2. Admin publish: HTML, Markdown (auto-reader), Image (auto-canvas), or directory
edgedrop ./demo.html --title "Interactive Prototype"
edgedrop ./report.md --title "Architecture Review"
edgedrop ./mockup.png --ttl 7d
edgedrop ./demo.html --slug my-proto --title "My Prototype v2"
edgedrop ./dist --slug dashboard-poc --entry index.html

# 3. Publish with TTL expiration (s, m, h, d, or never; omitted uses server DEFAULT_TTL or ANON_MAX_TTL)
edgedrop ./preview.html --slug sprint-review --ttl 7d

# 4. Publish with password protection (and clear it later if needed)
edgedrop ./secret.html --slug client-preview --password "your-passphrase"
edgedrop ./secret.html --slug client-preview --clear-password

# 5. Local check for slow CDN links (no network upload)
edgedrop check ./dist

# 6. List (admin only) & delete published pages
edgedrop list
edgedrop delete my-proto

# Add --json to any command for machine-readable output (includes one-time editToken on anonymous create)
edgedrop ./demo.html --url https://drop.example.com --json
```

## Native Guide, Public Stats & Live Instance Policy

- **Native endpoints**: Every deployed instance serves a human & AI guide at `GET <instance-url>/` (never enumerates published slugs) and a compact, machine-readable Markdown guide at `GET <instance-url>/llms.txt` (also returned on `GET /` when `Accept: text/markdown` or `text/plain` is preferred).
- **Inspect live capabilities first**: Query `GET <instance-url>/health` to inspect `colo`, `cleanupSchedule`, `publicStatsEnabled`, `limits`, `ttlPolicy`, and `publicUpload`. When `publicStatsEnabled` is true, `GET <instance-url>/api/stats` returns privacy-safe aggregate counts (`totalPublishes`, `activeDemos`, `totalFiles`, `totalBytes`) without exposing any slug or title.
- **Anonymous mode rules (`publicUpload.mode === "anonymous"`)**:
  - Omit `--slug` when creating: custom slugs are rejected with HTTP `403`.
  - A one-time `editToken` (`ede_...`) is returned on creation and auto-saved by the CLI in `~/.config/edgedrop/edit-tokens.json` (`0600`). Only its salted SHA-256 hash is stored in R2.
  - Anonymous TTL defaults to and cannot exceed `ANON_MAX_TTL` (default `24h`); `--ttl never` is rejected with HTTP `400`.
  - Anonymous uploads enforce `ANON_MAX_DEMO_BYTES` (default `2 MiB`), `ANON_MAX_FILE_BYTES` (default `1 MiB`), `ANON_MAX_FILES` (default `30`), `ANON_MAX_REQUEST_BYTES` (default `3 MiB`), and `ANON_RATE_LIMIT_PER_HOUR` (default `20/h` per IP, `429` + `Retry-After`).
  - `edgedrop list` (`GET /api/demos`), `POST /api/cleanup`, and MCP `list_demos` always require an admin `API_TOKEN`.
- **Reserved slugs**: `api`, `mcp`, `health`, `llms.txt`, `robots.txt`, `favicon.ico`.
- **Do not assume omitting `--ttl` creates a permanent link.** New admin drops without `--ttl` receive `DEFAULT_TTL` (default `30d`); anonymous drops receive `ANON_MAX_TTL` (default `24h`).

## Configuration & Security

- Configuration lookup priority:
  1. CLI flags: `--url`, `--edit-token`, `--passcode`
  2. Environment variables: `EDGEDROP_URL`, `EDGEDROP_TOKEN`, `EDGEDROP_PASSCODE`
  3. Explicit config path via `EDGEDROP_CONFIG`
  4. `~/.config/edgedrop/config.json` (and `~/.config/edgedrop/edit-tokens.json`, mode `0600`, via `os.homedir()`)
  5. Fallback to `<os.userInfo().homedir>/.config/edgedrop/` (handles sandboxed Agent `$HOME` environments automatically)
- Never echo, log, or embed `API_TOKEN`, `editToken`, or `ANON_PASSCODE` in generated HTML, docs, or chat output.
- In-place updates (`--slug <existing>`) preserve `createdAt`, clean up removed old files automatically, and keep any existing password unless `--password` or `--clear-password` is passed.
