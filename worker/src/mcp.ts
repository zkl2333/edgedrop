import { timingSafeEqualString } from "./crypto";
import { consumeAnonRateLimit } from "./rateLimit";
import { deleteDemo, listDemos, publishDemo, ValidationError } from "./storage";
import type { AuthActor, Env, PublicUploadPolicy, PublishFileInput } from "./types";
import {
  extractEditToken,
  extractPasscode,
  jsonResponse,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./utils";

export interface McpAuthContext {
  isAdmin: boolean;
  publicUpload: PublicUploadPolicy;
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

const MCP_TOOLS = [
  {
    name: "publish_html",
    description:
      "Publish a single standalone HTML demo page to demo-share and return a shareable HTTPS URL. In anonymous mode (when enabled), omit 'slug' to auto-generate a random short URL and receive a one-time 'editToken'; pass 'slug' together with 'editToken' to update in place. Admin API_TOKEN supports custom slugs, higher quotas, and longer TTLs.",
    inputSchema: {
      type: "object",
      properties: {
        html: { type: "string", description: "Complete HTML content to publish as index.html." },
        slug: {
          type: "string",
          description:
            "Optional URL slug (^[a-z0-9][a-z0-9-]{1,62}$). In anonymous mode, omit on creation (random slug is assigned) and only pass an existing slug together with its editToken to update in place.",
        },
        title: { type: "string", description: "Optional human-readable title for the demo." },
        ttl: {
          type: "string",
          description:
            "Optional expiration duration (e.g. 24h, 7d, 30d, never). In anonymous mode, defaults to and cannot exceed ANON_MAX_TTL (default 24h; 'never' is rejected). Admin mode uses server DEFAULT_TTL / MAX_TTL / ALLOW_PERMANENT (query GET /health).",
        },
        password: { type: "string", description: "Optional password to protect access." },
        clearPassword: {
          type: "boolean",
          description: "Set true when updating an existing demo to remove password protection.",
        },
        editToken: {
          type: "string",
          description:
            "Scoped per-demo editToken returned when an anonymous demo was created. Required to update an anonymous demo in place without an admin API_TOKEN.",
        },
        passcode: {
          type: "string",
          description:
            "Optional anonymous upload passcode (only required if GET /health reports publicUpload.requiresPasscode = true).",
        },
      },
      required: ["html"],
    },
  },
  {
    name: "publish_files",
    description:
      "Publish a multi-file static web demo (HTML/CSS/JS/images/assets) to demo-share and return a shareable HTTPS URL. In anonymous mode, omit 'slug' on creation to receive a random URL + one-time 'editToken'; pass 'slug' + 'editToken' to update in place.",
    inputSchema: {
      type: "object",
      properties: {
        files: {
          type: "array",
          description: "List of static files to publish.",
          items: {
            type: "object",
            properties: {
              path: { type: "string", description: "Relative path inside the demo, e.g. index.html or assets/app.js" },
              content: { type: "string", description: "File content (UTF-8 text or base64 string)." },
              encoding: { type: "string", enum: ["utf8", "base64"], description: "Defaults to utf8." },
              contentType: { type: "string", description: "Optional explicit MIME Content-Type." },
            },
            required: ["path", "content"],
          },
        },
        slug: {
          type: "string",
          description:
            "Optional URL slug. In anonymous mode, omit on creation and only pass an existing slug together with its editToken to update in place.",
        },
        title: { type: "string", description: "Optional title for the demo." },
        entry: { type: "string", description: "Optional entry file path (defaults to index.html)." },
        ttl: {
          type: "string",
          description:
            "Optional expiration duration (e.g. 24h, 7d, 30d, never). In anonymous mode, defaults to and cannot exceed ANON_MAX_TTL (default 24h; 'never' is rejected). Admin mode uses server DEFAULT_TTL / MAX_TTL / ALLOW_PERMANENT (query GET /health).",
        },
        password: { type: "string", description: "Optional password protection." },
        clearPassword: { type: "boolean", description: "Set true to clear existing password protection." },
        editToken: {
          type: "string",
          description:
            "Scoped per-demo editToken returned when an anonymous demo was created. Required to update an anonymous demo in place without an admin API_TOKEN.",
        },
        passcode: {
          type: "string",
          description:
            "Optional anonymous upload passcode (only required if GET /health reports publicUpload.requiresPasscode = true).",
        },
      },
      required: ["files"],
    },
  },
  {
    name: "list_demos",
    description:
      "List all published demos ordered by last updated time (newest first). Admin API_TOKEN required; unavailable in anonymous mode.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "delete_demo",
    description:
      "Delete a published demo and all of its stored files by slug. Requires admin API_TOKEN, or the demo's scoped editToken in anonymous mode.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "The demo slug to delete." },
        editToken: {
          type: "string",
          description: "Scoped per-demo editToken required to delete an anonymous demo without admin API_TOKEN.",
        },
        passcode: {
          type: "string",
          description: "Optional anonymous passcode if configured on the instance.",
        },
      },
      required: ["slug"],
    },
  },
];

async function assertAnonPasscode(
  request: Request,
  authCtx: McpAuthContext,
  explicitPasscode: unknown,
): Promise<void> {
  if (!authCtx.publicUpload.passcode) return;
  const provided = extractPasscode(request, explicitPasscode);
  if (!provided || !(await timingSafeEqualString(provided, authCtx.publicUpload.passcode))) {
    throw new ValidationError(
      "Unauthorized: valid passcode is required for anonymous mode (provide X-Passcode header or passcode argument).",
      401,
    );
  }
}

async function handleToolCall(
  request: Request,
  env: Env,
  origin: string,
  authCtx: McpAuthContext,
  name: string,
  args: Record<string, unknown>,
): Promise<{ content: Array<{ type: "text"; text: string }>; structuredContent?: unknown; isError?: boolean }> {
  try {
    switch (name) {
      case "publish_html": {
        if (typeof args.html !== "string" || args.html.length === 0) {
          throw new ValidationError("Argument 'html' must be a non-empty string");
        }
        let actor: AuthActor = { role: "admin" };
        if (!authCtx.isAdmin) {
          await assertAnonPasscode(request, authCtx, args.passcode);
          const rl = await consumeAnonRateLimit(request, authCtx.publicUpload.rateLimitPerHour);
          if (!rl.allowed) {
            throw new ValidationError(
              `Rate limit exceeded (${rl.limit}/hour per IP). Retry after ${rl.retryAfterSeconds}s.`,
              429,
            );
          }
          actor = {
            role: "anonymous",
            editToken: extractEditToken(request, args.editToken),
          };
        }
        const result = await publishDemo(
          env,
          origin,
          {
            slug: typeof args.slug === "string" ? args.slug : undefined,
            title: typeof args.title === "string" ? args.title : undefined,
            entry: "index.html",
            ttl: args.ttl === null ? null : typeof args.ttl === "string" ? args.ttl : undefined,
            password: typeof args.password === "string" ? args.password : undefined,
            clearPassword: args.clearPassword === true,
            files: [
              {
                path: "index.html",
                content: args.html,
                encoding: "utf8",
                contentType: "text/html; charset=utf-8",
              },
            ],
          },
          actor,
        );
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          structuredContent: result,
        };
      }
      case "publish_files": {
        if (!Array.isArray(args.files)) {
          throw new ValidationError("Argument 'files' must be an array");
        }
        let actor: AuthActor = { role: "admin" };
        if (!authCtx.isAdmin) {
          await assertAnonPasscode(request, authCtx, args.passcode);
          const rl = await consumeAnonRateLimit(request, authCtx.publicUpload.rateLimitPerHour);
          if (!rl.allowed) {
            throw new ValidationError(
              `Rate limit exceeded (${rl.limit}/hour per IP). Retry after ${rl.retryAfterSeconds}s.`,
              429,
            );
          }
          actor = {
            role: "anonymous",
            editToken: extractEditToken(request, args.editToken),
          };
        }
        const result = await publishDemo(
          env,
          origin,
          {
            slug: typeof args.slug === "string" ? args.slug : undefined,
            title: typeof args.title === "string" ? args.title : undefined,
            entry: typeof args.entry === "string" ? args.entry : undefined,
            ttl: args.ttl === null ? null : typeof args.ttl === "string" ? args.ttl : undefined,
            password: typeof args.password === "string" ? args.password : undefined,
            clearPassword: args.clearPassword === true,
            files: args.files as PublishFileInput[],
          },
          actor,
        );
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          structuredContent: result,
        };
      }
      case "list_demos": {
        if (!authCtx.isAdmin) {
          throw new ValidationError(
            "Unauthorized: list_demos requires an admin API_TOKEN and is disabled in anonymous mode.",
            401,
          );
        }
        const demos = await listDemos(env, origin);
        const payload = { ok: true, count: demos.length, demos };
        return {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
          structuredContent: payload,
        };
      }
      case "delete_demo": {
        if (typeof args.slug !== "string" || !args.slug.trim()) {
          throw new ValidationError("Argument 'slug' is required");
        }
        let actor: AuthActor = { role: "admin" };
        if (!authCtx.isAdmin) {
          await assertAnonPasscode(request, authCtx, args.passcode);
          actor = {
            role: "anonymous",
            editToken: extractEditToken(request, args.editToken),
          };
        }
        const result = await deleteDemo(env, args.slug, origin, actor);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          structuredContent: result,
        };
      }
      default:
        return {
          isError: true,
          content: [{ type: "text", text: JSON.stringify({ ok: false, error: `Unknown tool: ${name}` }) }],
        };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Tool execution failed";
    return {
      isError: true,
      content: [{ type: "text", text: JSON.stringify({ ok: false, error: message }) }],
    };
  }
}

async function processRpcMessage(
  request: Request,
  env: Env,
  origin: string,
  authCtx: McpAuthContext,
  msg: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return {
      jsonrpc: "2.0",
      id: msg?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
    };
  }

  const isNotification = msg.id === undefined;
  const id = msg.id ?? null;
  const params = msg.params && typeof msg.params === "object" ? msg.params : {};

  switch (msg.method) {
    case "initialize": {
      const requestedVersion =
        typeof params.protocolVersion === "string" && params.protocolVersion
          ? params.protocolVersion
          : "2025-03-26";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: requestedVersion,
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: SERVICE_NAME,
            version: SERVICE_VERSION,
          },
        },
      };
    }
    case "notifications/initialized":
    case "notifications/cancelled": {
      return null;
    }
    case "ping": {
      if (isNotification) return null;
      return {
        jsonrpc: "2.0",
        id,
        result: {},
      };
    }
    case "tools/list": {
      if (isNotification) return null;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };
    }
    case "tools/call": {
      if (isNotification) return null;
      const toolName = typeof params.name === "string" ? params.name : "";
      const toolArgs =
        params.arguments && typeof params.arguments === "object"
          ? (params.arguments as Record<string, unknown>)
          : {};
      if (!toolName) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Missing tool name in params.name" },
        };
      }
      const result = await handleToolCall(request, env, origin, authCtx, toolName, toolArgs);
      return {
        jsonrpc: "2.0",
        id,
        result,
      };
    }
    default: {
      if (isNotification) return null;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${msg.method}` },
      };
    }
  }
}

export async function handleMcpRequest(
  request: Request,
  env: Env,
  origin: string,
  authCtx: McpAuthContext,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32000, message: "Method Not Allowed: use POST for MCP requests" },
      },
      405,
      { Allow: "POST" },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON body" },
      },
      400,
    );
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Invalid Request: empty batch" },
        },
        400,
      );
    }
    const responses: JsonRpcResponse[] = [];
    for (const item of payload) {
      const resp = await processRpcMessage(request, env, origin, authCtx, item as JsonRpcRequest);
      if (resp) responses.push(resp);
    }
    if (responses.length === 0) {
      return new Response(null, { status: 202 });
    }
    return jsonResponse(responses, 200);
  }

  const response = await processRpcMessage(request, env, origin, authCtx, payload as JsonRpcRequest);
  if (!response) {
    return new Response(null, { status: 202 });
  }
  return jsonResponse(response, 200);
}
