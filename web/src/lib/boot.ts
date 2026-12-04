export interface PublicStatsSnapshot {
  totalPublishes: number;
  activeDemos: number;
  totalFiles: number;
  totalBytes: number;
  storageQuotaBytes: number;
  cached: boolean;
  updatedAt: string;
}

export interface BootPayload {
  origin: string;
  version: string;
  colo: string;
  cleanupSchedule: string;
  publicStatsEnabled: boolean;
  publicStats: PublicStatsSnapshot | null;
  limits: {
    maxDemoBytes: number;
    maxFileBytes: number;
    maxFiles: number;
    maxRequestBytes: number;
  };
  ttlPolicy: {
    defaultTtl: string;
    maxTtl: string;
  };
  rateLimitPerHour: number;
  copyPrompt: string;
}

function getDefaultOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return "https://drop.example.com";
}

export function buildFallbackPrompt(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  return `阅读 ${cleanOrigin}/llms.txt ，按文档把我刚生成的内容发布到 EdgeDrop 并给我在线链接。`;
}

export function readBootPayload(): BootPayload {
  const fallbackOrigin = getDefaultOrigin();
  const fallback: BootPayload = {
    origin: fallbackOrigin,
    version: "1.0.0",
    colo: "EDGE",
    cleanupSchedule: "0 3 * * * UTC",
    publicStatsEnabled: true,
    publicStats: null,
    limits: {
      maxDemoBytes: 5 * 1024 * 1024,
      maxFileBytes: 2 * 1024 * 1024,
      maxFiles: 50,
      maxRequestBytes: 6 * 1024 * 1024,
    },
    ttlPolicy: {
      defaultTtl: "24h",
      maxTtl: "7d",
    },
    rateLimitPerHour: 30,
    copyPrompt: buildFallbackPrompt(fallbackOrigin),
  };

  if (typeof document === "undefined") {
    return fallback;
  }

  const el = document.getElementById("__EDGEDROP_BOOT__");
  if (!el || !el.textContent) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(el.textContent) as Partial<BootPayload>;
    const origin =
      typeof parsed.origin === "string" && parsed.origin ? parsed.origin : fallbackOrigin;
    return {
      origin,
      version: typeof parsed.version === "string" && parsed.version ? parsed.version : fallback.version,
      colo: typeof parsed.colo === "string" && parsed.colo ? parsed.colo : fallback.colo,
      cleanupSchedule:
        typeof parsed.cleanupSchedule === "string" && parsed.cleanupSchedule
          ? parsed.cleanupSchedule
          : fallback.cleanupSchedule,
      publicStatsEnabled:
        typeof parsed.publicStatsEnabled === "boolean"
          ? parsed.publicStatsEnabled
          : fallback.publicStatsEnabled,
      publicStats: parsed.publicStats ?? null,
      limits: parsed.limits ?? fallback.limits,
      ttlPolicy: parsed.ttlPolicy ?? fallback.ttlPolicy,
      rateLimitPerHour:
        typeof parsed.rateLimitPerHour === "number"
          ? parsed.rateLimitPerHour
          : fallback.rateLimitPerHour,
      copyPrompt:
        typeof parsed.copyPrompt === "string" && parsed.copyPrompt
          ? parsed.copyPrompt
          : buildFallbackPrompt(origin),
    };
  } catch {
    return fallback;
  }
}

export function formatBytes(bytes: number): string {
  const gib = 1024 * 1024 * 1024;
  const mib = 1024 * 1024;
  const kib = 1024;
  if (bytes >= gib) {
    const val = bytes / gib;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} GB`;
  }
  if (bytes >= mib) {
    const val = bytes / mib;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} MB`;
  }
  if (bytes >= kib) {
    const val = bytes / kib;
    return `${Number.isInteger(val) ? val : val.toFixed(1)} KB`;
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
