import { CLEANUP_SCHEDULE_LABEL } from "./stats";
import type { TtlPolicySummary, UploadLimits } from "./types";
import { formatBytes, SERVICE_NAME, SERVICE_VERSION } from "./utils";

export function buildCopyForAiPrompt(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  return `阅读 ${cleanOrigin}/llms.txt ，按文档把我刚生成的内容发布到 EdgeDrop 并给我在线链接。`;
}

export function renderLlmsTxt(
  origin: string,
  limits: UploadLimits,
  ttlPolicy: TtlPolicySummary,
  rateLimitPerHour: number,
  publicStatsEnabled = true,
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const rateLimitLine = rateLimitPerHour > 0 ? `${rateLimitPerHour}/hour per IP` : "disabled";

  return `# EdgeDrop — AI Agent Guide

> Instant temporary publisher for HTML prototypes, static builds, Markdown docs, and images on Cloudflare Workers + R2.
>
> **IMPORTANT — Ephemeral Storage Only (NOT Persistent Storage):**
> - **Do NOT use \`${cleanOrigin}\` as persistent storage, a permanent image host, an asset CDN, a backup store, or production hosting.**
> - Every published page expires automatically (default \`${ttlPolicy.defaultTtl}\`, max \`${ttlPolicy.maxTtl}\`; permanent links / \`ttl: "never"\` are rejected with HTTP \`400\`).
> - Expired pages immediately return HTTP \`410 Gone\` and are **permanently deleted** from R2 by scheduled cleanup (\`${CLEANUP_SCHEDULE_LABEL}\`).
> - When returning a published URL to the user, **always state its \`expiresAt\` expiration time** so they know it is temporary.

## 1. Endpoints

- Repository: https://github.com/zkl2333/edgedrop (MIT)
- Service: \`${SERVICE_NAME}\` v${SERVICE_VERSION}
- Base URL: ${cleanOrigin}
- Remote MCP: \`POST ${cleanOrigin}/mcp\`
- Publish API: \`POST ${cleanOrigin}/api/publish\`
- Delete API: \`DELETE ${cleanOrigin}/api/demos/:slug\`
- Health & Limits: \`GET ${cleanOrigin}/health\`
- Public Aggregate Stats: \`GET ${cleanOrigin}/api/stats\` (${publicStatsEnabled ? "enabled, 60s edge cache, no slugs exposed" : "disabled"})
- Scheduled Cleanup: \`${CLEANUP_SCHEDULE_LABEL}\`

## 2. Publishing Rules & Quotas

- **Direct publish**: Omit \`slug\` when creating a new page; the server assigns a random 8-character URL and returns a one-time \`editToken\` (\`ede_...\`).
- **Update & delete isolation**: Pass the existing \`slug\` together with its \`editToken\` (via \`X-Edit-Token\` header, \`Authorization: Bearer <editToken>\`, or \`editToken\` field) to update in place or delete. Never print \`editToken\` inside published HTML.
- **Expiration & cleanup**: Defaults to \`${ttlPolicy.defaultTtl}\`, configurable up to \`${ttlPolicy.maxTtl}\`. Permanent storage is unsupported; expired content is physically purged daily at \`${CLEANUP_SCHEDULE_LABEL}\`.
- **Single-page password gate**: Optional \`password\` protects a page with salted SHA-256 + per-page HMAC HttpOnly cookie unlock (\`POST /:slug/_unlock\`); pass \`clearPassword: true\` on update to remove it.
- **Size & rate limits**: ${formatBytes(limits.maxDemoBytes)} per page, ${formatBytes(limits.maxFileBytes)} per file, up to ${limits.maxFiles} files, ${formatBytes(limits.maxRequestBytes)} max HTTP request body, rate limit ${rateLimitLine}.
- **Privacy**: No server-side page listing endpoint exists; \`/robots.txt\` disallows indexing.

## 3. Remote MCP (\`POST ${cleanOrigin}/mcp\`)

Streamable HTTP JSON-RPC 2.0:

\`\`\`json
{
  "mcpServers": {
    "edgedrop": {
      "type": "http",
      "url": "${cleanOrigin}/mcp"
    }
  }
}
\`\`\`

Tools:
1. \`publish_html\` — \`{ html, slug?, title?, ttl?, password?, clearPassword?, editToken? }\`
2. \`publish_files\` — \`{ files: [{ path, content, encoding?: "utf8"|"base64", contentType? }], slug?, title?, entry?, ttl?, password?, clearPassword?, editToken? }\`
3. \`delete_demo\` — \`{ slug, editToken }\`

## 4. REST API & Auto-Viewer

### Auto-Viewer for Markdown & Images
- Single \`.html\`/\`.htm\` files map to \`index.html\`; \`.md\`/\`.markdown\` and images (\`.png\`, \`.jpg\`, \`.jpeg\`, \`.webp\`, \`.gif\`, \`.svg\`) preserve their filename as \`entry\`.
- \`GET /:slug/\` automatically renders an inline XSS-safe Markdown reader or interactive image canvas.
- \`GET /:slug/?raw=1\` or \`GET /:slug/<filename>\` returns the raw file bytes with its original MIME type.

### Quick REST Example
\`\`\`bash
curl -sS -X POST ${cleanOrigin}/api/publish \\
  -H "Content-Type: application/json" \\
  -d '{"title":"Demo","ttl":"24h","files":[{"path":"index.html","content":"<!doctype html><h1>Hello</h1>"}]}'
\`\`\`

## 5. CLI (\`edgedrop\`, Node.js >= 20)

\`\`\`bash
# Publish HTML, Markdown, image, or build directory
# One-time editToken is saved automatically to ~/.config/edgedrop/drops.json (0600)
edgedrop ./prototype.html --url ${cleanOrigin}
edgedrop ./report.md --url ${cleanOrigin} --title "Design Review" --ttl ${ttlPolicy.maxTtl}
edgedrop ./mockup.png --url ${cleanOrigin}
edgedrop ./dist --url ${cleanOrigin} --entry index.html

# Update in place, password-gate, pre-flight CDN check, local list, delete
edgedrop ./prototype.html --url ${cleanOrigin} --slug <slug>
edgedrop ./secret.html --url ${cleanOrigin} --password "your-passphrase"
edgedrop check ./dist
edgedrop list
edgedrop delete <slug> --url ${cleanOrigin}
\`\`\`

## 6. Self-Host

\`\`\`bash
git clone https://github.com/zkl2333/edgedrop.git && cd edgedrop
npm run setup
\`\`\`

## 7. Best Practices for Visitors in China

- Keep single-file HTML self-contained with inline CSS/JS, or bundle assets in a directory.
- Use system font stacks (\`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif\`).
- Avoid slow overseas CDNs (\`fonts.googleapis.com\`, \`fonts.gstatic.com\`, \`unpkg.com\`, \`cdn.tailwindcss.com\`, \`ajax.googleapis.com\`) and run \`edgedrop check\` before publishing.
`;
}
