export interface Env {
  ASSETS: Fetcher;
  DEMOS: R2Bucket;
  DEFAULT_TTL?: string;
  MAX_TTL?: string;
  MAX_DEMO_BYTES?: string;
  MAX_FILE_BYTES?: string;
  MAX_FILES?: string;
  MAX_REQUEST_BYTES?: string;
  RATE_LIMIT_PER_HOUR?: string;
  PUBLIC_STATS?: string;
}

export interface UploadLimits {
  maxDemoBytes: number;
  maxFileBytes: number;
  maxFiles: number;
  maxRequestBytes: number;
}

export interface TtlPolicySummary {
  defaultTtl: string;
  maxTtl: string;
}

export interface TtlPolicy extends TtlPolicySummary {
  defaultTtlMs: number;
  maxTtlMs: number;
}

export interface CleanupResult {
  ok: true;
  scannedDemos: number;
  expiredSlugs: string[];
  deletedObjects: number;
}

export interface DemoFileMeta {
  path: string;
  bytes: number;
  contentType: string;
}

export interface DemoMeta {
  slug: string;
  title: string;
  entry: string;
  files: DemoFileMeta[];
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  passwordHash: string | null;
  sessionSecret?: string | null;
  editTokenHash?: string | null;
}

export interface PublishFileInput {
  path: string;
  content: string;
  encoding?: "utf8" | "base64";
  contentType?: string;
}

export interface PublishRequest {
  slug?: string;
  title?: string;
  entry?: string;
  ttl?: string | null;
  password?: string;
  clearPassword?: boolean;
  editToken?: string;
  files: PublishFileInput[];
}

export interface PublishResult {
  ok: true;
  slug: string;
  url: string;
  updated: boolean;
  fileCount: number;
  totalBytes: number;
  expiresAt: string | null;
  protected: boolean;
  warnings: string[];
  editToken?: string;
}

export interface PublicStatsSnapshot {
  totalPublishes: number;
  activeDemos: number;
  totalFiles: number;
  totalBytes: number;
  storageQuotaBytes: number;
  cached: boolean;
  updatedAt: string;
}
