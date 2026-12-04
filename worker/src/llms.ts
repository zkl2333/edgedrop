import { CLEANUP_SCHEDULE_LABEL } from "./stats";
import type { PublicUploadSummary, TtlPolicySummary, UploadLimits } from "./types";
import { formatBytes, SERVICE_NAME, SERVICE_VERSION } from "./utils";

export function buildCopyForAiPrompt(origin: string, publicUpload?: PublicUploadSummary): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  if (publicUpload?.mode === "anonymous") {
    return `请阅读 ${cleanOrigin}/llms.txt 了解 EdgeDrop（免 Token 匿名发布，支持 HTML / Markdown / 图片自动预览、Remote MCP 与 CLI），并按文档直接帮我发布链接。`;
  }
  return `请阅读 ${cleanOrigin}/llms.txt 了解 EdgeDrop（支持自建部署、HTML / Markdown / 图片发布、CLI、Remote MCP 与 Agent Skill），并按文档帮我接入或发布。`;
}

export function renderLlmsTxt(
  origin: string,
  limits: UploadLimits,
  ttlPolicy: TtlPolicySummary,
  publicUpload: PublicUploadSummary,
  publicStatsEnabled = true,
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const isAnon = publicUpload.mode === "anonymous";
  const permanentRule = ttlPolicy.allowPermanent
    ? "allowed (`--ttl never`)"
    : "disabled (`--ttl never` returns HTTP `400` unless slug is in `PINNED_SLUGS`)";
  const passcodeLine = publicUpload.requiresPasscode
    ? "required (`X-Passcode` header or `passcode` field)"
    : "not required";
  const rateLimitLine =
    publicUpload.rateLimitPerHour > 0
      ? `${publicUpload.rateLimitPerHour}/hour per IP (per-POP edge cache)`
      : "disabled (`0`)";

  const anonPolicyBlock = isAnon
    ? `- **Anonymous (\`PUBLIC_UPLOAD = "anonymous"\`)**: Enabled, no \`API_TOKEN\` needed.
  - Max TTL: \`${publicUpload.maxTtl}\` (\`never\` or longer values return \`400\`)
  - Quotas: ${formatBytes(publicUpload.maxDemoBytes)}/drop, ${formatBytes(publicUpload.maxFileBytes)}/file, ${publicUpload.maxFiles} files, ${rateLimitLine}, passcode: ${passcodeLine}
  - Isolation: Omit \`slug\` to get a random 8-char URL + one-time \`editToken\` (\`ede_...\`, stored as salted SHA-256 hash). Pass \`slug\` + \`editToken\` to update/delete that drop; custom slugs, overwriting others, and \`/api/demos\` remain forbidden (\`401\`/\`403\`).`
    : `- **Anonymous (\`PUBLIC_UPLOAD = "off"\`)**: Disabled. All \`/api/*\` and \`/mcp\` calls require \`Authorization: Bearer <API_TOKEN>\`.`;

  const anonMcpConfig = `{
  "mcpServers": {
    "edgedrop": {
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
}`;

  const adminMcpConfig = `{
  "mcpServers": {
    "edgedrop": {
      "type": "http",
      "url": "${cleanOrigin}/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_API_TOKEN>"
      }
    }
  }
}`;

  const mcpConfigsSection = isAnon
    ? `Tokenless anonymous config (no \`API_TOKEN\` required):
\`\`\`json
${anonMcpConfig}
\`\`\`

Admin config (custom slugs, full quotas, \`list_demos\`):
\`\`\`json
${adminMcpConfig}
\`\`\``
    : `Admin config (\`API_TOKEN\` required):
\`\`\`json
${adminMcpConfig}
\`\`\``;

  return `# EdgeDrop (\`${SERVICE_NAME}\`) — AI Agent Guide

> Open-source self-hosted instant publisher for HTML prototypes, static builds, Markdown docs, and images on Cloudflare Workers + R2.

## 1. Overview & Live Instance Endpoints

- Repository: https://github.com/zkl2333/edgedrop (MIT)
- Service: \`${SERVICE_NAME}\` v${SERVICE_VERSION}
- Base URL: ${cleanOrigin}
- Remote MCP: \`POST ${cleanOrigin}/mcp\`
- Health & Policy JSON: \`GET ${cleanOrigin}/health\`
- Public Stats & Edge Node JSON: \`GET ${cleanOrigin}/api/stats\` (${publicStatsEnabled ? "enabled, 60s edge cache, zero slug/title disclosure" : "disabled via `PUBLIC_STATS = \"false\"`"})
- Scheduled Expired Cleanup: \`${CLEANUP_SCHEDULE_LABEL}\`
- AI Guide (this doc): \`GET ${cleanOrigin}/llms.txt\` (or \`GET /\` with \`Accept: text/markdown\`)

## 2. Live Policy & Quotas

${anonPolicyBlock}
- **Admin (\`Authorization: Bearer <API_TOKEN>\`)**:
  - Default TTL (when \`--ttl\` omitted): \`${ttlPolicy.defaultTtl}\` · Permanent (\`--ttl never\`): ${permanentRule} · Max TTL: \`${ttlPolicy.maxTtl}\`
  - Quotas: ${formatBytes(limits.maxDemoBytes)}/drop, ${formatBytes(limits.maxFileBytes)}/file, ${limits.maxFiles} files, ${formatBytes(limits.maxRequestBytes)} max HTTP request body
  - Never assume omitting \`--ttl\` creates a permanent link; re-check \`GET ${cleanOrigin}/health\` anytime.

## 3. Remote MCP (\`POST ${cleanOrigin}/mcp\`)

Streamable HTTP JSON-RPC 2.0 (\`initialize\`, \`notifications/initialized\`, \`notifications/cancelled\`, \`ping\`, \`tools/list\`, \`tools/call\`).

${mcpConfigsSection}

Tools:
1. \`publish_html\` — \`{ html, slug?, title?, ttl?, password?, clearPassword?, editToken?, passcode? }\`
2. \`publish_files\` — \`{ files: [{ path, content, encoding?: "utf8"|"base64", contentType? }], slug?, title?, entry?, ttl?, password?, clearPassword?, editToken?, passcode? }\`
3. \`list_demos\` — \`{}\` (**Admin \`API_TOKEN\` only**)
4. \`delete_demo\` — \`{ slug, editToken?, passcode? }\`

## 4. REST API, Auto-Viewer & CLI

### Auto-Viewer (\`.md\` / Images) & \`?raw=1\`
- Single \`.html\`/\`.htm\` uploads map to \`index.html\`; \`.md\`/\`.markdown\` and images (\`.png\`, \`.jpg\`, \`.jpeg\`, \`.webp\`, \`.gif\`, \`.svg\`) keep their filename as \`entry\`.
- \`GET /:slug/\` automatically renders an inline XSS-safe Markdown reader (headings, tables, lists, task lists, code blocks) or interactive image canvas when \`entry\` is Markdown or an image.
- \`GET /:slug/?raw=1\` or \`GET /:slug/<filename>\` always returns the raw file bytes and original MIME type (edge-cached separately from the viewer HTML).

### REST Endpoints
- \`POST ${cleanOrigin}/api/publish\` — Body: \`{ slug?, title?, entry?, ttl?, password?, clearPassword?, editToken?, passcode?, files: [...] }\`. Returns \`{ ok, slug, url, updated, fileCount, totalBytes, expiresAt, protected, warnings, ownerType, editToken? }\`.
- \`GET ${cleanOrigin}/api/stats\` — Public aggregate stats + edge colo (no slugs or titles; 60s edge cache; disabled if \`PUBLIC_STATS="false"\`).
- \`GET ${cleanOrigin}/api/demos\` — Admin only. Returns \`{ ok, count, demos }\`.
- \`DELETE ${cleanOrigin}/api/demos/:slug\` — Admin or matching \`X-Edit-Token\` / \`Bearer <editToken>\`.
- \`POST ${cleanOrigin}/api/cleanup\` — Admin only. Purges expired objects from R2.

### CLI (\`cli/edgedrop.mjs\`, Node.js >= 20)
\`\`\`bash
# Publish HTML, Markdown, image, or directory (auto-saves anonymous editToken to ~/.config/edgedrop/edit-tokens.json)
edgedrop ./prototype.html --url ${cleanOrigin}${publicUpload.requiresPasscode ? " --passcode <PASSCODE>" : ""}
edgedrop ./report.md --title "Design Review"
edgedrop ./mockup.png --ttl 7d
edgedrop ./dist --slug app-v1 --entry index.html

# Update in place, password-gate, pre-flight CDN check, list (admin), delete
edgedrop ./report.md --slug <slug> --password "secret"
edgedrop check ./dist
edgedrop list --json
edgedrop delete <slug>
\`\`\`
Config lookup order: flags (\`--url\`, \`--edit-token\`, \`--passcode\`) -> env (\`EDGEDROP_URL\`, \`EDGEDROP_TOKEN\`, \`EDGEDROP_PASSCODE\`) -> \`EDGEDROP_CONFIG\` -> \`~/.config/edgedrop/config.json\` -> \`os.userInfo().homedir\` fallback.

## 5. Self-Host in 3 Minutes

\`\`\`bash
git clone https://github.com/zkl2333/edgedrop.git && cd edgedrop
npm run setup        # Interactive: domain, R2, anonymous/private mode, API_TOKEN, deploy, CLI & Skill
npx skills add zkl2333/edgedrop --skill edgedrop -g
\`\`\`

## 6. Best Practices for Visitors in China

- Keep single-file HTML self-contained (inline CSS/JS) or bundle assets inside a directory (\`edgedrop ./dist\`).
- Use system font stacks (\`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif\`).
- Avoid slow overseas CDNs (\`fonts.googleapis.com\`, \`fonts.gstatic.com\`, \`unpkg.com\`, \`cdn.tailwindcss.com\`, \`ajax.googleapis.com\`) and verify with \`edgedrop check\`.
- Never embed API tokens, edit tokens, passcodes, or local file paths in published artifacts.
`;
}
