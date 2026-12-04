export interface BootPayload {
  origin: string;
  version: string;
  limits: {
    maxDemoBytes: number;
    maxFileBytes: number;
    maxFiles: number;
    maxRequestBytes: number;
  };
  ttlPolicy: {
    defaultTtl: string;
    maxTtl: string;
    allowPermanent: boolean;
    pinnedSlugsCount: number;
  };
  publicUpload: {
    mode: "anonymous" | "off";
    requiresPasscode: boolean;
    maxTtl: string;
    maxDemoBytes: number;
    maxFileBytes: number;
    maxFiles: number;
    rateLimitPerHour: number;
  };
  copyPrompt: string;
}

function getDefaultOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return "https://demo.example.com";
}

export function buildFallbackPrompt(origin: string, mode: "anonymous" | "off"): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  if (mode === "anonymous") {
    return `请阅读 ${cleanOrigin}/llms.txt 了解 demo-share（本实例已开放免 Token 匿名发布，支持 HTML / Markdown / 图片自动预览、无鉴权 Remote MCP 与 CLI），并按文档帮我发布链接。`;
  }
  return `请阅读 ${cleanOrigin}/llms.txt 了解 demo-share（支持自建部署、HTML / Markdown / 图片发布、CLI、Remote MCP 与 Agent Skill），并按文档帮我接入或发布。`;
}

export function readBootPayload(): BootPayload {
  const fallbackOrigin = getDefaultOrigin();
  const fallback: BootPayload = {
    origin: fallbackOrigin,
    version: "0.7.0",
    limits: {
      maxDemoBytes: 20 * 1024 * 1024,
      maxFileBytes: 10 * 1024 * 1024,
      maxFiles: 500,
      maxRequestBytes: 30 * 1024 * 1024,
    },
    ttlPolicy: {
      defaultTtl: "30d",
      maxTtl: "365d",
      allowPermanent: false,
      pinnedSlugsCount: 0,
    },
    publicUpload: {
      mode: "anonymous",
      requiresPasscode: false,
      maxTtl: "24h",
      maxDemoBytes: 2 * 1024 * 1024,
      maxFileBytes: 1024 * 1024,
      maxFiles: 30,
      rateLimitPerHour: 20,
    },
    copyPrompt: buildFallbackPrompt(fallbackOrigin, "anonymous"),
  };

  if (typeof document === "undefined") {
    return fallback;
  }

  const el = document.getElementById("__DEMO_SHARE_BOOT__");
  if (!el || !el.textContent) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(el.textContent) as Partial<BootPayload>;
    const origin =
      typeof parsed.origin === "string" && parsed.origin ? parsed.origin : fallbackOrigin;
    const publicUpload = parsed.publicUpload ?? fallback.publicUpload;
    return {
      origin,
      version: typeof parsed.version === "string" && parsed.version ? parsed.version : fallback.version,
      limits: parsed.limits ?? fallback.limits,
      ttlPolicy: parsed.ttlPolicy ?? fallback.ttlPolicy,
      publicUpload,
      copyPrompt:
        typeof parsed.copyPrompt === "string" && parsed.copyPrompt
          ? parsed.copyPrompt
          : buildFallbackPrompt(origin, publicUpload.mode),
    };
  } catch {
    return fallback;
  }
}

export function formatBytes(bytes: number): string {
  const mib = 1024 * 1024;
  const kib = 1024;
  if (bytes >= mib) {
    const val = bytes / mib;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} MiB`;
  }
  if (bytes >= kib) {
    const val = bytes / kib;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} KiB`;
  }
  return `${bytes} B`;
}

export function extractHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  }
}
