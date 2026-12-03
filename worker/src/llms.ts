import type { TtlPolicySummary, UploadLimits } from "./types";
import { formatBytes, SERVICE_NAME, SERVICE_VERSION } from "./utils";

export function buildCopyForAiPrompt(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  return `请阅读 ${cleanOrigin}/llms.txt 了解 demo-share（支持自建部署、CLI、Remote MCP 与 Agent Skill），并按文档帮我接入或发布 HTML Demo。`;
}

export function renderLlmsTxt(
  origin: string,
  limits: UploadLimits,
  ttlPolicy: TtlPolicySummary,
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const permanentRule = ttlPolicy.allowPermanent
    ? "allowed (`--ttl never` accepted)"
    : "disabled (`--ttl never` rejected with HTTP 400 unless slug is in `PINNED_SLUGS`)";

  return `# ${SERVICE_NAME} — AI Agent Guide

> Self-hosted static HTML & multi-file web demo publisher on Cloudflare Workers + R2.
> Supports a zero-dependency Node.js CLI, an Agent Skill, a REST API, and a Streamable HTTP Remote MCP endpoint.

- Repository: https://github.com/zkl2333/demo-share
- License: MIT
- Live Instance: ${cleanOrigin}
- Version: ${SERVICE_VERSION}
- Remote MCP Endpoint: ${cleanOrigin}/mcp
- Health Endpoint: ${cleanOrigin}/health

## Live Instance Policy & Limits

- Default TTL (when \`--ttl\` is omitted on a new demo): \`${ttlPolicy.defaultTtl}\`
- Permanent Links (\`--ttl never\`): ${permanentRule}
- Maximum Explicit TTL: \`${ttlPolicy.maxTtl}\`
- Upload Limits:
  - Max single file: ${formatBytes(limits.maxFileBytes)} (${limits.maxFileBytes} bytes)
  - Max total demo size: ${formatBytes(limits.maxDemoBytes)} (${limits.maxDemoBytes} bytes)
  - Max files per demo: ${limits.maxFiles}
  - Max raw HTTP request body: ${formatBytes(limits.maxRequestBytes)} (${limits.maxRequestBytes} bytes)

> Never assume omitting \`--ttl\` creates a permanent link. Query \`GET ${cleanOrigin}/health\` anytime to re-check live \`limits\` and \`ttlPolicy\`.

## 1. Self-Host in 3 Minutes

Prerequisites:
- Node.js >= 20
- Cloudflare account with R2 enabled and a custom domain zone managed by Cloudflare
- Authenticated Wrangler CLI (\`cd worker && npm install && npx wrangler login\`)

Commands:
\`\`\`bash
git clone https://github.com/zkl2333/demo-share.git
cd demo-share
npm run setup
# Optional dry-run preview without modifying files or Cloudflare:
# node scripts/setup.mjs --dry-run
\`\`\`

\`npm run setup\` generates gitignored \`worker/wrangler.toml\`, creates the R2 bucket, generates a 32-byte random hex \`API_TOKEN\` uploaded via \`wrangler secret put API_TOKEN\`, writes \`~/.config/demo-share/config.json\` (mode \`0600\`), deploys the Worker, and optionally installs \`~/.local/bin/demo-share\` and \`~/.agents/skills/demo-share/SKILL.md\`.

Test publish after setup:
\`\`\`bash
demo-share ./examples/hello.html --slug hello --title "Hello demo-share"
\`\`\`

## 2. Install Agent Skill

\`\`\`bash
npx skills add zkl2333/demo-share --skill demo-share -g
\`\`\`

Skill source in repository: \`skills/demo-share/SKILL.md\`.

## 3. CLI Reference (\`cli/demo-share.mjs\`)

\`\`\`bash
demo-share <file.html | dir> [options]
demo-share publish <file.html | dir> [options]
demo-share list [--json]
demo-share delete <slug> [--json]
demo-share check <file.html | dir> [--json]
demo-share --help
\`\`\`

Publish flags:
- \`--slug <slug>\`: Custom URL slug (\`^[a-z0-9][a-z0-9-]{1,62}$\`; reserved: \`api\`, \`mcp\`, \`health\`, \`llms.txt\`, \`robots.txt\`, \`favicon.ico\`). Reusing an existing slug updates in place, removes stale old files, purges Edge Cache, and preserves \`createdAt\` + existing password unless changed.
- \`--title <title>\`: Human-readable demo title.
- \`--entry <file>\`: Entry HTML path inside a directory (default: \`index.html\`). Single-file \`.html\`/\`.htm\` uploads are automatically mapped to \`index.html\` unless \`--entry\` is specified.
- \`--ttl <duration>\`: \`<int>(s|m|h|d)\` (e.g. \`30m\`, \`24h\`, \`7d\`, \`30d\`) or \`never\` / \`none\`. Omitting \`--ttl\` applies server \`DEFAULT_TTL\` (\`${ttlPolicy.defaultTtl}\` on this instance).
- \`--password <pw>\`: Protect demo with salted SHA-256 password gate + HMAC-SHA256 signed cookie.
- \`--clear-password\`: Remove password protection on an existing slug.
- \`--json\`: Machine-readable JSON output.

Directory upload behavior:
- Automatically skips \`.git\`, \`node_modules\`, \`.DS_Store\`.
- Auto-detects MIME types; encodes text as \`utf8\` and binary assets as \`base64\`.

Configuration lookup priority:
1. Environment variables: \`DEMO_SHARE_URL\` and \`DEMO_SHARE_TOKEN\`
2. Explicit JSON config path in \`DEMO_SHARE_CONFIG\`
3. \`os.homedir()\` -> \`~/.config/demo-share/config.json\` (mode \`0600\`, format \`{"url":"${cleanOrigin}","token":"<YOUR_API_TOKEN>"}\`)
4. Fallback \`os.userInfo().homedir\` -> \`<real-home>/.config/demo-share/config.json\` (supports sandboxed Agent \`$HOME\`)

## 4. REST API

All \`/api/*\` routes require \`Authorization: Bearer <API_TOKEN>\` (constant-time SHA-256 verification).

- \`GET ${cleanOrigin}/health\` (public): Returns \`{ ok, service, version, limits, ttlPolicy }\`.
- \`GET ${cleanOrigin}/llms.txt\` (public): Returns this Markdown guide (\`GET /\` with \`Accept: text/markdown\` also returns it).
- \`POST ${cleanOrigin}/api/publish\`:
  \`\`\`json
  {
    "slug": "my-demo",
    "title": "Optional title",
    "entry": "index.html",
    "ttl": "7d",
    "password": "optional-passphrase",
    "clearPassword": false,
    "files": [
      {
        "path": "index.html",
        "content": "<!doctype html>...",
        "encoding": "utf8",
        "contentType": "text/html; charset=utf-8"
      }
    ]
  }
  \`\`\`
  Returns \`{ ok, slug, url, updated, fileCount, totalBytes, expiresAt, protected, warnings }\`.
- \`GET ${cleanOrigin}/api/demos\`: Returns \`{ ok, count, demos: [{ slug, title, url, entry, fileCount, totalBytes, createdAt, updatedAt, expiresAt, expired, protected }] }\`.
- \`DELETE ${cleanOrigin}/api/demos/:slug\`: Removes metadata and all R2 objects under \`demos/<slug>/\`. Returns \`{ ok, slug, deletedObjects }\`.
- \`POST ${cleanOrigin}/api/cleanup\`: Physically deletes all expired demos in R2. Returns \`{ ok, scannedDemos, expiredSlugs, deletedObjects }\`.

## 5. Remote MCP (\`POST ${cleanOrigin}/mcp\`)

Transport: Streamable HTTP JSON-RPC 2.0 with \`Authorization: Bearer <API_TOKEN>\`.
Supported methods: \`initialize\`, \`notifications/initialized\`, \`notifications/cancelled\`, \`ping\`, \`tools/list\`, \`tools/call\`.

Standard MCP client config:
\`\`\`json
{
  "mcpServers": {
    "demo-share": {
      "type": "http",
      "url": "${cleanOrigin}/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_API_TOKEN>"
      }
    }
  }
}
\`\`\`

Exposed tools:
1. \`publish_html\` — Required: \`html\` (string). Optional: \`slug\`, \`title\`, \`ttl\`, \`password\`, \`clearPassword\`.
2. \`publish_files\` — Required: \`files\` (\`[{ path, content, encoding?: "utf8"|"base64", contentType? }]\`). Optional: \`slug\`, \`title\`, \`entry\`, \`ttl\`, \`password\`, \`clearPassword\`.
3. \`list_demos\` — No arguments (\`{}\`).
4. \`delete_demo\` — Required: \`slug\` (string).

## 6. TTL Policy & Anti-Abuse Env Vars (\`worker/wrangler.toml [vars]\`)

- \`DEFAULT_TTL\` (default \`"30d"\`): Default expiration when \`--ttl\` is omitted; clamped to \`MAX_TTL\`.
- \`ALLOW_PERMANENT\` (default \`"true"\`; this instance: \`"${ttlPolicy.allowPermanent}"\`): Set \`"false"\` to reject \`--ttl never\` with HTTP \`400\` before writing to R2.
- \`MAX_TTL\` (default \`"365d"\`; this instance: \`"${ttlPolicy.maxTtl}"\`): Upper bound for explicit \`--ttl\`; exceeding requests return HTTP \`400\`.
- \`PINNED_SLUGS\` (default \`""\`): Comma-separated lowercase slug allowlist permitted to use \`--ttl never\` even when \`ALLOW_PERMANENT = "false"\` (never enumerated publicly).
- \`MAX_DEMO_BYTES\` (default \`20971520\` / 20 MiB), \`MAX_FILE_BYTES\` (default \`10485760\` / 10 MiB), \`MAX_FILES\` (default \`500\`), \`MAX_REQUEST_BYTES\` (default \`31457280\` / 30 MiB): Enforced before R2 writes (\`413 Payload Too Large\`).
- Expiration & GC: Expired demos return \`HTTP 410 Gone\`; daily Cron (\`0 3 * * *\` UTC) and \`POST /api/cleanup\` physically purge R2 objects.
- Privacy & security: Root \`/\` never enumerates published demos; \`/robots.txt\` serves \`Disallow: /\`; password unlocks use \`POST /:slug/_unlock\` with \`HttpOnly; Secure; SameSite=Lax\` HMAC cookies; path traversal (\`..\`, \`\\\`, NUL) and internal paths (\`_meta.json\`, \`_unlock\`) are blocked.

## 7. Best Practices for Generating HTML Demos (China-Friendly)

- Keep single-file demos 100% self-contained with **inline CSS and inline JS** (or bundle local assets into a folder and upload via \`demo-share ./dist\`).
- Use native system font stacks: \`-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif\`.
- **Avoid slow or blocked overseas CDNs**, especially:
  - \`fonts.googleapis.com\` / \`fonts.gstatic.com\`
  - \`unpkg.com\`
  - \`cdn.tailwindcss.com\`
  - \`ajax.googleapis.com\`
- Run \`demo-share check <file.html | dir>\` locally before publishing to verify 0 slow-CDN warnings.
- Never print, log, or embed API tokens, credentials, or private local file paths in generated HTML.
`;
}
