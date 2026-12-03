export interface Env {
  DEMOS: R2Bucket;
  API_TOKEN: string;
  MAX_DEMO_BYTES?: string;
  MAX_FILE_BYTES?: string;
  MAX_FILES?: string;
  MAX_REQUEST_BYTES?: string;
  DEFAULT_TTL?: string;
  ALLOW_PERMANENT?: string;
  MAX_TTL?: string;
  PINNED_SLUGS?: string;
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
  allowPermanent: boolean;
  pinnedSlugsCount: number;
}

export interface TtlPolicy extends TtlPolicySummary {
  defaultTtlMs: number | null;
  maxTtlMs: number;
  pinnedSlugs: Set<string>;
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
}

export interface DemoSummary {
  slug: string;
  title: string;
  url: string;
  entry: string;
  fileCount: number;
  totalBytes: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  expired: boolean;
  protected: boolean;
}
