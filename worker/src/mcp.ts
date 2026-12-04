import { deleteDemo, publishDemo } from "./storage";
import type { Env, PublishFileInput } from "./types";
import {
  enforcePublishRateLimit,
  extractEditToken,
  jsonResponse,
  SERVICE_NAME,
  SERVICE_VERSION,
  ValidationError,
} from "./utils";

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
      "Publish a standalone HTML page to EdgeDrop and return a live HTTPS URL plus a one-time editToken. Pass slug and editToken together to update an existing page in place.",
    inputSchema: {
      type: "object",
      properties: {
        html: { type: "string", description: "Complete HTML content to publish as index.html." },
        slug: {
          type: "string",
          description: "Existing page slug when updating in place. Omit when creating a new page.",
        },
        title: { type: "string", description: "Optional title for the page." },
        ttl: {
          type: "string",
          description: "Optional expiration duration such as 30m, 24h, or 7d. Query GET /health for instance defaults and cap.",
        },
        password: { type: "string", description: "Optional access password." },
        clearPassword: {
          type: "boolean",
          description: "Set true when updating an existing page to remove password protection.",
        },
        editToken: {
          type: "string",
          description: "One-time editToken returned when the page was created, required for updates.",
        },
      },
      required: ["html"],
    },
  },
  {
    name: "publish_files",
    description:
      "Publish a multi-file static site, Markdown file, or image to EdgeDrop and return a live HTTPS URL plus a one-time editToken.",
    inputSchema: {
      type: "object",
      properties: {
        files: {
          type: "array",
          description: "List of static files to publish.",
          items: {
            type: "object",
            properties: {
              path: { type: "string", description: "Relative file path such as index.html, report.md, or assets/app.js." },
              content: { type: "string", description: "UTF-8 text or base64 content." },
              encoding: { type: "string", enum: ["utf8", "base64"], description: "Defaults to utf8." },
              contentType: { type: "string", description: "Optional explicit MIME Content-Type." },
            },
            required: ["path", "content"],
          },
        },
        slug: {
          type: "string",
          description: "Existing page slug when updating in place. Omit when creating a new page.",
        },
        title: { type: "string", description: "Optional title for the page." },
        entry: { type: "string", description: "Optional entry file path." },
        ttl: {
          type: "string",
          description: "Optional expiration duration such as 30m, 24h, or 7d.",
        },
        password: { type: "string", description: "Optional access password." },
        clearPassword: { type: "boolean", description: "Set true to clear existing password protection." },
        editToken: {
          type: "string",
          description: "One-time editToken returned when the page was created, required for updates.",
        },
      },
      required: ["files"],
    },
  },
  {
    name: "delete_demo",
    description: "Delete a published page and all of its stored files using its slug and editToken.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Page slug to delete." },
        editToken: { type: "string", description: "editToken returned when the page was created." },
      },
      required: ["slug", "editToken"],
    },
  },
];

function toolJsonResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

async function handleToolCall(
  request: Request,
  env: Env,
  origin: string,
  name: string,
  args: Record<string, unknown>,
): Promise<{ content: Array<{ type: "text"; text: string }>; structuredContent?: unknown; isError?: boolean }> {
  try {
    switch (name) {
      case "publish_html": {
        if (typeof args.html !== "string" || args.html.length === 0) {
          throw new ValidationError("Argument 'html' must be a non-empty string");
        }
        await enforcePublishRateLimit(request, env);
        const editToken = extractEditToken(request, args.editToken);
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
          editToken,
        );
        return toolJsonResult(result);
      }
      case "publish_files": {
        if (!Array.isArray(args.files)) {
          throw new ValidationError("Argument 'files' must be an array");
        }
        await enforcePublishRateLimit(request, env);
        const editToken = extractEditToken(request, args.editToken);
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
          editToken,
        );
        return toolJsonResult(result);
      }
      case "delete_demo": {
        if (typeof args.slug !== "string" || !args.slug.trim()) {
          throw new ValidationError("Argument 'slug' is required");
        }
        const editToken = extractEditToken(request, args.editToken);
        const result = await deleteDemo(env, args.slug, origin, editToken);
        return toolJsonResult(result);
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
          capabilities: { tools: {} },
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
      return { jsonrpc: "2.0", id, result: {} };
    }
    case "tools/list": {
      if (isNotification) return null;
      return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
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
      const result = await handleToolCall(request, env, origin, toolName, toolArgs);
      return { jsonrpc: "2.0", id, result };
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

export async function handleMcpRequest(request: Request, env: Env, origin: string): Promise<Response> {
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
      const resp = await processRpcMessage(request, env, origin, item as JsonRpcRequest);
      if (resp) responses.push(resp);
    }
    if (responses.length === 0) {
      return new Response(null, { status: 202 });
    }
    return jsonResponse(responses, 200);
  }

  const response = await processRpcMessage(request, env, origin, payload as JsonRpcRequest);
  if (!response) {
    return new Response(null, { status: 202 });
  }
  return jsonResponse(response, 200);
}
