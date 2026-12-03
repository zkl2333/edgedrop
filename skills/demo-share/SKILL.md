---
name: demo-share
description: Publish and manage static HTML or multi-file web demos on your self-hosted demo-share instance via the local demo-share CLI. Use whenever the user wants to share an interactive prototype, HTML page, report, or frontend build as a live HTTPS link (with optional custom slug, in-place update, TTL expiration, or password protection).
---

# demo-share

Use the `demo-share` CLI (`~/.local/bin/demo-share` or `demo-share` in `PATH`) to publish static HTML files or directories to your self-hosted Cloudflare Workers + R2 instance (e.g. `https://demo.example.com/<slug>/`).

## When to Use

- The user asks to share, host, or send a live link for an HTML prototype, interactive visualization, single-file demo, or static frontend build folder.
- You want to update a previously shared demo in place without changing its URL.
- You need a temporary link (`--ttl`) or a password-gated link (`--password`).

## Pre-Publish Checklist (Especially for Visitors in China)

Before publishing a demo meant for visitors in restricted or high-latency network environments:

1. **Avoid slow or blocked overseas CDNs**:
   - Do **not** depend on `fonts.googleapis.com`, `fonts.gstatic.com`, `unpkg.com`, `cdn.tailwindcss.com`, or `ajax.googleapis.com`.
   - Prefer **inline CSS and inline JS**, system font stacks (`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`), and local bundled assets inside the upload directory.
2. Run `demo-share check <file.html | dir>` first if unsure—the server will also return non-blocking `warnings` on upload if slow CDN URLs are detected.

## Common CLI Commands

```bash
# 1. Publish a single HTML file (auto-generates random slug; non-index.html is mapped to index.html)
demo-share ./demo.html --title "Interactive Prototype"

# 2. Publish with a readable slug (or update the same URL in place later)
demo-share ./demo.html --slug my-proto --title "My Prototype v2"

# 3. Publish a multi-file directory (skips .git, node_modules, .DS_Store)
demo-share ./dist --slug dashboard-poc --entry index.html

# 4. Publish with TTL expiration (supports s, m, h, d, or never; omitted uses server DEFAULT_TTL, default 30d)
demo-share ./preview.html --slug sprint-review --ttl 7d

# 5. Publish with password protection (and clear it later if needed)
demo-share ./secret.html --slug client-preview --password "your-passphrase"
demo-share ./secret.html --slug client-preview --clear-password

# 6. Local check for slow CDN links (no network upload)
demo-share check ./dist

# 7. List & delete published demos
demo-share list
demo-share delete my-proto

# Add --json to any command for machine-readable output
demo-share ./demo.html --slug my-proto --json
```

## Native Guide & Live Instance Policy

- **Native endpoints**: Every deployed instance serves a human & AI guide at `GET <instance-url>/` (never enumerates published demos) and a compact, machine-readable Markdown guide at `GET <instance-url>/llms.txt` (also returned on `GET /` when `Accept: text/markdown` or `text/plain` is preferred). To onboard any other AI agent, simply point it to `<instance-url>/llms.txt`.
- **Reserved slugs**: `api`, `mcp`, `health`, `llms.txt`, `robots.txt`, `favicon.ico`.
- **Do not assume omitting `--ttl` creates a permanent link.** New demos without `--ttl` automatically receive the server's `DEFAULT_TTL` (default `30d`).
- Whether `--ttl never` is allowed and the upper bound for `--ttl` are enforced server-side via `DEFAULT_TTL`, `ALLOW_PERMANENT`, `MAX_TTL`, and `PINNED_SLUGS` (disallowed requests return HTTP `400` before writing to R2).
- To inspect an instance's live limits and TTL policy before publishing, read `GET <instance-url>/llms.txt` or query `GET <instance-url>/health` (`ttlPolicy`: `{ defaultTtl, maxTtl, allowPermanent, pinnedSlugsCount }`).

## Configuration & Security

- Configuration lookup priority:
  1. Environment variables: `DEMO_SHARE_URL` and `DEMO_SHARE_TOKEN`
  2. Explicit config path via `DEMO_SHARE_CONFIG`
  3. `~/.config/demo-share/config.json` (via `os.homedir()`)
  4. Fallback to `<os.userInfo().homedir>/.config/demo-share/config.json` (handles sandboxed Agent `$HOME` environments automatically)
- Never echo, log, or embed the API token in generated HTML, docs, or chat output.
- In-place updates (`--slug <existing>`) preserve `createdAt`, clean up removed old files automatically, and keep any existing password unless `--password` or `--clear-password` is passed.
