---
name: demo-share
description: Publish and manage static HTML, Markdown (.md), images, or multi-file web demos on a demo-share instance via the local demo-share CLI (supporting both admin API_TOKEN mode and tokenless anonymous/passcode mode with scoped editToken). Use whenever the user wants to share an interactive prototype, HTML page, Markdown report, image, or frontend build as a live HTTPS link.
---

# demo-share

Use the `demo-share` CLI (`~/.local/bin/demo-share` or `demo-share` in `PATH`) to publish HTML files, Markdown documents, images, or static directories to a Cloudflare Workers + R2 `demo-share` instance (e.g. `https://demo.example.com/<slug>/`).

## When to Use

- The user asks to share, host, or send a live link for an HTML prototype, interactive visualization, Markdown report/notes (`.md` / `.markdown`), image (`.png` / `.jpg` / `.jpeg` / `.webp` / `.gif` / `.svg`), or static frontend build folder.
- You want to update a previously shared artifact in place without changing its URL (`--slug`).
- You need a temporary link (`--ttl`) or a password-gated link (`--password`).
- You want a quick tokenless anonymous publish to a public `demo-share` instance (`--url <instance-url>`).

## Auto-Viewer for Markdown & Images

- Single `.html` / `.htm` files are mapped to `index.html` and served directly.
- Single `.md` / `.markdown` files and images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`) preserve their sanitized original filename as `entry`.
- Visiting `GET /:slug/` automatically renders an inline, XSS-safe Markdown reader or interactive image canvas; appending `?raw=1` (or fetching `GET /:slug/<filename>`) always returns the raw file bytes with its original MIME type.

## Pre-Publish Checklist (Especially for Visitors in China)

Before publishing an HTML demo meant for visitors in restricted or high-latency network environments:

1. **Avoid slow or blocked overseas CDNs**:
   - Do **not** depend on `fonts.googleapis.com`, `fonts.gstatic.com`, `unpkg.com`, `cdn.tailwindcss.com`, or `ajax.googleapis.com`.
   - Prefer **inline CSS and inline JS**, system font stacks (`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`), and local bundled assets inside the upload directory.
2. Run `demo-share check <file.html | dir>` first if unsure—the server will also return non-blocking `warnings` on upload if slow CDN URLs are detected.

## Common CLI Commands

```bash
# 1. Tokenless anonymous publish (no API_TOKEN required when server has PUBLIC_UPLOAD="anonymous")
#    Auto-assigns a random 8-char slug (24h max TTL, 2 MiB max demo, 30 files) and saves the
#    one-time editToken to ~/.config/demo-share/edit-tokens.json (mode 0600).
demo-share ./demo.html --url https://demo.example.com --title "Quick Prototype"

#    Update or delete that anonymous demo later (auto-attaches saved editToken):
demo-share ./demo.html --url https://demo.example.com --slug <returned-slug>
demo-share delete <returned-slug> --url https://demo.example.com

#    Optional passcode or explicit editToken:
demo-share ./demo.html --url https://demo.example.com --passcode <passcode>
demo-share delete <returned-slug> --url https://demo.example.com --edit-token <dse_...>

# 2. Admin publish: HTML, Markdown (auto-reader), Image (auto-canvas), or directory
demo-share ./demo.html --title "Interactive Prototype"
demo-share ./report.md --title "Architecture Review"
demo-share ./mockup.png --ttl 7d
demo-share ./demo.html --slug my-proto --title "My Prototype v2"
demo-share ./dist --slug dashboard-poc --entry index.html

# 3. Publish with TTL expiration (s, m, h, d, or never; omitted uses server DEFAULT_TTL or ANON_MAX_TTL)
demo-share ./preview.html --slug sprint-review --ttl 7d

# 4. Publish with password protection (and clear it later if needed)
demo-share ./secret.html --slug client-preview --password "your-passphrase"
demo-share ./secret.html --slug client-preview --clear-password

# 5. Local check for slow CDN links (no network upload)
demo-share check ./dist

# 6. List (admin only) & delete published demos
demo-share list
demo-share delete my-proto

# Add --json to any command for machine-readable output (includes one-time editToken on anonymous create)
demo-share ./demo.html --url https://demo.example.com --json
```

## Native Guide, Anonymous Mode & Live Instance Policy

- **Native endpoints**: Every deployed instance serves a human & AI guide at `GET <instance-url>/` (never enumerates published demos) and a compact, machine-readable Markdown guide at `GET <instance-url>/llms.txt` (also returned on `GET /` when `Accept: text/markdown` or `text/plain` is preferred).
- **Inspect live capabilities first**: Query `GET <instance-url>/health` to inspect `limits`, `ttlPolicy`, and `publicUpload` (`{ mode, requiresPasscode, maxTtl, maxDemoBytes, maxFileBytes, maxFiles, rateLimitPerHour }`).
- **Anonymous mode rules (`publicUpload.mode === "anonymous"`)**:
  - Omit `--slug` when creating: custom slugs are rejected with HTTP `403`.
  - A one-time `editToken` (`dse_...`) is returned on creation and auto-saved by the CLI in `~/.config/demo-share/edit-tokens.json` (`0600`). Only its salted SHA-256 hash is stored in R2.
  - Anonymous TTL defaults to and cannot exceed `ANON_MAX_TTL` (default `24h`); `--ttl never` is rejected with HTTP `400`.
  - Anonymous uploads enforce `ANON_MAX_DEMO_BYTES` (default `2 MiB`), `ANON_MAX_FILE_BYTES` (default `1 MiB`), `ANON_MAX_FILES` (default `30`), `ANON_MAX_REQUEST_BYTES` (default `3 MiB`), and `ANON_RATE_LIMIT_PER_HOUR` (default `20/h` per IP, `429` + `Retry-After`).
  - `demo-share list` (`GET /api/demos`), `POST /api/cleanup`, and MCP `list_demos` always require an admin `API_TOKEN`.
- **Reserved slugs**: `api`, `mcp`, `health`, `llms.txt`, `robots.txt`, `favicon.ico`.
- **Do not assume omitting `--ttl` creates a permanent link.** New admin demos without `--ttl` receive `DEFAULT_TTL` (default `30d`); anonymous demos receive `ANON_MAX_TTL` (default `24h`).

## Configuration & Security

- Configuration lookup priority:
  1. CLI flags: `--url`, `--edit-token`, `--passcode`
  2. Environment variables: `DEMO_SHARE_URL`, `DEMO_SHARE_TOKEN`, `DEMO_SHARE_PASSCODE`
  3. Explicit config path via `DEMO_SHARE_CONFIG`
  4. `~/.config/demo-share/config.json` (and `~/.config/demo-share/edit-tokens.json`, mode `0600`, via `os.homedir()`)
  5. Fallback to `<os.userInfo().homedir>/.config/demo-share/` (handles sandboxed Agent `$HOME` environments automatically)
- Never echo, log, or embed `API_TOKEN`, `editToken`, or `ANON_PASSCODE` in generated HTML, docs, or chat output.
- In-place updates (`--slug <existing>`) preserve `createdAt`, clean up removed old files automatically, and keep any existing password unless `--password` or `--clear-password` is passed.
