import type { PublicUploadSummary, TtlPolicySummary, UploadLimits } from "./types";
import { formatBytes, SERVICE_NAME, SERVICE_VERSION } from "./utils";

export function buildCopyForAiPrompt(origin: string, publicUpload?: PublicUploadSummary): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  if (publicUpload && publicUpload.mode === "anonymous") {
    return `请阅读 ${cleanOrigin}/llms.txt 了解 demo-share（本实例已开放免 Token 匿名发布，支持无鉴权 Remote MCP、CLI 与 3 分钟自建），并按文档直接帮我发布 HTML Demo。`;
  }
  return `请阅读 ${cleanOrigin}/llms.txt 了解 demo-share（支持自建部署、CLI、Remote MCP 与 Agent Skill），并按文档帮我接入或发布 HTML Demo。`;
}

export function renderLlmsTxt(
  origin: string,
  limits: UploadLimits,
  ttlPolicy: TtlPolicySummary,
  publicUpload: PublicUploadSummary,
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const permanentRule = ttlPolicy.allowPermanent
    ? "allowed (`--ttl never` accepted)"
    : "disabled (`--ttl never` rejected with HTTP 400 unless slug is in `PINNED_SLUGS`)";

  const isAnon = publicUpload.mode === "anonymous";
  const rateLimitText =
    publicUpload.rateLimitPerHour > 0
      ? `${publicUpload.rateLimitPerHour} publish/update requests per hour per IP (lightweight per-POP edge cache)`
      : "disabled (`ANON_RATE_LIMIT_PER_HOUR = 0`)";
  const passcodeRule = publicUpload.requiresPasscode
    ? "required (`X-Passcode` header or `passcode` JSON/MCP field)"
    : "not required (zero-config open anonymous try-out)";

  const anonSection = isAnon
    ? `## Quick Try — Tokenless Anonymous Publish (Enabled on This Instance)

No \`API_TOKEN\` needed to test right away${publicUpload.requiresPasscode ? " (passcode required via `X-Passcode` header or `passcode` field)" : ""}:

- **Anonymous Quotas**:
  - Default & Max TTL: \`${publicUpload.maxTtl}\` (\`never\` or values exceeding \`${publicUpload.maxTtl}\` are rejected with HTTP \`400\`)
  - Max total demo size: ${formatBytes(publicUpload.maxDemoBytes)} (${publicUpload.maxDemoBytes} bytes)
  - Max single file size: ${formatBytes(publicUpload.maxFileBytes)} (${publicUpload.maxFileBytes} bytes)
  - Max files per demo: ${publicUpload.maxFiles}
  - Rate limit: ${rateLimitText}
  - Passcode: ${passcodeRule}
- **Scoped \`editToken\` Isolation**:
  - Omit \`slug\` when creating: server assigns a random 8-char \`slug\` and returns a one-time high-entropy \`editToken\` (\`dse_...\`; only its salted SHA-256 hash is stored in R2).
  - Pass \`slug\` + \`editToken\` (via \`X-Edit-Token\`, \`Authorization: Bearer <editToken>\`, or JSON/MCP \`editToken\`) to update that demo in place or delete it.
  - Custom slugs, overwriting admin/other demos, \`GET /api/demos\`, \`POST /api/cleanup\`, and MCP \`list_demos\` are strictly blocked in anonymous mode.

### Tokenless Remote MCP (No \`Authorization\` Header Required)
\`\`\`json
{
  "mcpServers": {
    "demo-share": {
      "type": "http",
      "url": "${cleanOrigin}/mcp"${
        publicUpload.requiresPasscode
          ? `,
      "headers": {
        "X-Passcode": "<PASSCODE>"
      }`
          : ""
      }
    }
  }
}
\`\`\`

### Tokenless HTTP API (\`curl\`)
\`\`\`bash
curl -sS -X POST ${cleanOrigin}/api/publish \\
  -H "Content-Type: application/json" \\${
    publicUpload.requiresPasscode ? `\n  -H "X-Passcode: <PASSCODE>" \\` : ""
  }
  -d '{"title":"Quick Demo","files":[{"path":"index.html","content":"<h1>Hello</h1>"}]}'
# Save the returned "slug" and one-time "editToken" for later in-place updates or deletion.
\`\`\`

### Tokenless CLI
\`\`\`bash
# Publish anonymously (editToken is auto-saved to ~/.config/demo-share/edit-tokens.json, mode 0600)
demo-share ./prototype.html --url ${cleanOrigin}${publicUpload.requiresPasscode ? " --passcode <PASSCODE>" : ""}

# Update in place or delete later (auto-attaches saved editToken)
demo-share ./prototype.html --url ${cleanOrigin} --slug <returned-slug>
demo-share delete <returned-slug> --url ${cleanOrigin}
\`\`\`
`
    : `## Access Mode (Private Admin-Only)

- \`PUBLIC_UPLOAD = "off"\`: Anonymous publishing is disabled on this instance.
- All \`/api/*\` routes and \`POST ${cleanOrigin}/mcp\` require \`Authorization: Bearer <YOUR_API_TOKEN>\`.
`;

  const mcpSnippet = isAnon
    ? `Tokenless anonymous client config (24h / ${formatBytes(publicUpload.maxDemoBytes)} / scoped \`editToken\`):
\`\`\`json
{
  "mcpServers": {
    "demo-share": {
      "type": "http",
      "url": "${cleanOrigin}/mcp"${
        publicUpload.requiresPasscode
          ? `,
      "headers": {
        "X-Passcode": "<PASSCODE>"
      }`
          : ""
      }
    }
  }
}
\`\`\`

Admin client config (full quotas, custom slugs, \`list_demos\`, longer TTL):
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
\`\`\``
    : `Standard MCP client config (Admin \`API_TOKEN\` required):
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
\`\`\``;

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

- Public Anonymous Upload Mode: \`${publicUpload.mode}\`${
    isAnon
      ? ` (passcode: ${publicUpload.requiresPasscode ? "required" : "none"}, max TTL: \`${publicUpload.maxTtl}\`, max demo: ${formatBytes(publicUpload.maxDemoBytes)}, max file: ${formatBytes(publicUpload.maxFileBytes)}, max files: ${publicUpload.maxFiles}, rate limit: ${publicUpload.rateLimitPerHour > 0 ? `${publicUpload.rateLimitPerHour}/h per IP` : "off"})`
      : " (disabled; admin `API_TOKEN` required)"
  }
- Admin Default TTL (when \`--ttl\` is omitted on a new demo): \`${ttlPolicy.defaultTtl}\`
- Admin Permanent Links (\`--ttl never\`): ${permanentRule}
- Admin Maximum Explicit TTL: \`${ttlPolicy.maxTtl}\`
- Admin Upload Limits:
  - Max single file: ${formatBytes(limits.maxFileBytes)} (${limits.maxFileBytes} bytes)
  - Max total demo size: ${formatBytes(limits.maxDemoBytes)} (${limits.maxDemoBytes} bytes)
  - Max files per demo: ${limits.maxFiles}
  - Max raw HTTP request body: ${formatBytes(limits.maxRequestBytes)} (${limits.maxRequestBytes} bytes)

> Never assume omitting \`--ttl\` creates a permanent link. Query \`GET ${cleanOrigin}/health\` anytime to re-check live \`limits\`, \`ttlPolicy\`, and \`publicUpload\`.

${anonSection}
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
demo-share delete <slug> [options]
demo-share check <file.html | dir> [--json]
demo-share --help
\`\`\`

Publish / delete flags:
- \`--url <baseUrl>\`: Target service URL (allows tokenless anonymous publish without \`config.json\`).
- \`--slug <slug>\`: Custom URL slug (\`^[a-z0-9][a-z0-9-]{1,62}$\`; reserved: \`api\`, \`mcp\`, \`health\`, \`llms.txt\`, \`robots.txt\`, \`favicon.ico\`). In anonymous mode, omit on creation and only pass an existing slug with its \`editToken\` to update in place.
- \`--edit-token <token>\`: Explicit scoped \`editToken\` for updating/deleting an anonymous demo (otherwise auto-loaded from \`~/.config/demo-share/edit-tokens.json\`).
- \`--passcode <code>\`: Optional anonymous upload passcode (or env \`DEMO_SHARE_PASSCODE\`).
- \`--title <title>\`: Human-readable demo title.
- \`--entry <file>\`: Entry HTML path inside a directory (default: \`index.html\`). Single-file \`.html\`/\`.htm\` uploads are automatically mapped to \`index.html\` unless \`--entry\` is specified.
- \`--ttl <duration>\`: \`<int>(s|m|h|d)\` (e.g. \`30m\`, \`24h\`, \`7d\`, \`30d\`) or \`never\` / \`none\`. Anonymous mode caps TTL at \`ANON_MAX_TTL\` (\`${publicUpload.maxTtl}\`) and rejects \`never\`.
- \`--password <pw>\`: Protect demo with salted SHA-256 password gate + HMAC-SHA256 signed cookie.
- \`--clear-password\`: Remove password protection on an existing slug.
- \`--json\`: Machine-readable JSON output.

Directory upload behavior:
- Automatically skips \`.git\`, \`node_modules\`, \`.DS_Store\`.
- Auto-detects MIME types; encodes text as \`utf8\` and binary assets as \`base64\`.

Configuration lookup priority:
1. CLI flags: \`--url\`, \`--edit-token\`, \`--passcode\`
2. Environment variables: \`DEMO_SHARE_URL\`, \`DEMO_SHARE_TOKEN\`, \`DEMO_SHARE_PASSCODE\`
3. Explicit JSON config path in \`DEMO_SHARE_CONFIG\`
4. \`os.homedir()\` -> \`~/.config/demo-share/config.json\` (mode \`0600\`) & \`~/.config/demo-share/edit-tokens.json\` (mode \`0600\`)
5. Fallback \`os.userInfo().homedir\` -> \`<real-home>/.config/demo-share/\` (supports sandboxed Agent \`$HOME\`)

## 4. REST API

- \`GET ${cleanOrigin}/health\` (public): Returns \`{ ok, service, version, limits, ttlPolicy, publicUpload }\`.
- \`GET ${cleanOrigin}/llms.txt\` (public): Returns this Markdown guide (\`GET /\` with \`Accept: text/markdown\` also returns it).
- \`POST ${cleanOrigin}/api/publish\` (${isAnon ? "Admin `API_TOKEN`, or Anonymous + optional `X-Passcode` / `X-Edit-Token`" : "Admin `API_TOKEN` required"}):
  \`\`\`json
  {
    "slug": "my-demo",
    "title": "Optional title",
    "entry": "index.html",
    "ttl": "24h",
    "password": "optional-passphrase",
    "clearPassword": false,
    "editToken": "optional-for-anon-update",
    "passcode": "optional-if-required",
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
  Returns \`{ ok, slug, url, updated, fileCount, totalBytes, expiresAt, protected, warnings, ownerType, editToken? }\` (\`editToken\` is returned once on anonymous creation).
- \`GET ${cleanOrigin}/api/demos\` (**Admin \`API_TOKEN\` only**): Returns \`{ ok, count, demos }\`. Always returns \`401\` for anonymous callers.
- \`DELETE ${cleanOrigin}/api/demos/:slug\` (${isAnon ? "Admin `API_TOKEN`, or matching `X-Edit-Token` / `Authorization: Bearer <editToken>`" : "Admin `API_TOKEN` required"}): Removes metadata and all R2 objects under \`demos/<slug>/\`.
- \`POST ${cleanOrigin}/api/cleanup\` (**Admin \`API_TOKEN\` only**): Physically deletes all expired demos in R2.

## 5. Remote MCP (\`POST ${cleanOrigin}/mcp\`)

Transport: Streamable HTTP JSON-RPC 2.0 (${isAnon ? "open for anonymous publish/update/delete, or pass `Authorization: Bearer <API_TOKEN>` for admin privileges" : "requires `Authorization: Bearer <API_TOKEN>`"}).
Supported methods: \`initialize\`, \`notifications/initialized\`, \`notifications/cancelled\`, \`ping\`, \`tools/list\`, \`tools/call\`.

${mcpSnippet}

Exposed tools:
1. \`publish_html\` — Required: \`html\` (string). Optional: \`slug\`, \`title\`, \`ttl\`, \`password\`, \`clearPassword\`, \`editToken\`, \`passcode\`.
2. \`publish_files\` — Required: \`files\` (\`[{ path, content, encoding?: "utf8"|"base64", contentType? }]\`). Optional: \`slug\`, \`title\`, \`entry\`, \`ttl\`, \`password\`, \`clearPassword\`, \`editToken\`, \`passcode\`.
3. \`list_demos\` — No arguments (\`{}\`). **Admin \`API_TOKEN\` only** (returns error in anonymous mode).
4. \`delete_demo\` — Required: \`slug\` (string). Optional: \`editToken\`, \`passcode\`.

## 6. Policy & Anti-Abuse Env Vars (\`worker/wrangler.toml [vars]\`)

- \`PUBLIC_UPLOAD\` (default \`"anonymous"\`; this instance: \`"${publicUpload.mode}"\`): \`"anonymous"\` enables tokenless publishing with short TTL, smaller quota, scoped \`editToken\`, and IP rate limit; \`"off"\` enforces private admin-only mode.
- \`ANON_PASSCODE\` (optional secret/var): When set, anonymous calls must pass matching \`X-Passcode\` or \`passcode\` (constant-time comparison).
- \`ANON_MAX_TTL\` (default \`"24h"\`), \`ANON_MAX_DEMO_BYTES\` (default \`2097152\` / 2 MiB), \`ANON_MAX_FILE_BYTES\` (default \`1048576\` / 1 MiB), \`ANON_MAX_FILES\` (default \`30\`), \`ANON_MAX_REQUEST_BYTES\` (default \`3145728\` / 3 MiB), \`ANON_RATE_LIMIT_PER_HOUR\` (default \`20\`, \`0\` disables).
- \`DEFAULT_TTL\` (default \`"30d"\`), \`ALLOW_PERMANENT\` (default \`"true"\`), \`MAX_TTL\` (default \`"365d"\`), \`PINNED_SLUGS\` (default \`""\`): Admin TTL guardrails.
- \`MAX_DEMO_BYTES\` (default \`20971520\` / 20 MiB), \`MAX_FILE_BYTES\` (default \`10485760\` / 10 MiB), \`MAX_FILES\` (default \`500\`), \`MAX_REQUEST_BYTES\` (default \`31457280\` / 30 MiB): Admin upload limits.
- Expiration & GC: Expired demos return \`HTTP 410 Gone\`; daily Cron (\`0 3 * * *\` UTC) and \`POST /api/cleanup\` physically purge R2 objects.

## 7. Best Practices for Generating HTML Demos (China-Friendly)

- Keep single-file demos 100% self-contained with **inline CSS and inline JS** (or bundle local assets into a folder and upload via \`demo-share ./dist\`).
- Use native system font stacks: \`-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif\`.
- **Avoid slow or blocked overseas CDNs**, especially:
  - \`fonts.googleapis.com\` / \`fonts.gstatic.com\`
  - \`unpkg.com\`
  - \`cdn.tailwindcss.com\`
  - \`ajax.googleapis.com\`
- Run \`demo-share check <file.html | dir>\` locally before publishing to verify 0 slow-CDN warnings.
- Never print, log, or embed API tokens, edit tokens, credentials, or private local file paths in generated HTML.
`;
}
