export interface Env {
  ASSETS: Fetcher;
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
  PUBLIC_UPLOAD?: string;
  PUBLIC_STATS?: string;
  ANON_PASSCODE?: string;
  ANON_MAX_TTL?: string;
  ANON_MAX_DEMO_BYTES?: string;
  ANON_MAX_FILE_BYTES?: string;
  ANON_MAX_FILES?: string;
  ANON_MAX_REQUEST_BYTES?: string;
  ANON_RATE_LIMIT_PER_HOUR?: string;
}

export type PublicUploadMode = "anonymous" | "off";

export interface PublicUploadSummary {
  mode: PublicUploadMode;
  requiresPasscode: boolean;
  maxTtl: string;
  maxDemoBytes: number;
  maxFileBytes: number;
  maxFiles: number;
  rateLimitPerHour: number;
}

export interface PublicUploadPolicy extends PublicUploadSummary {
  maxTtlMs: number;
  maxRequestBytes: number;
  passcode: string | null;
}

export type AuthActor =
  | { role: "admin" }
  | { role: "anonymous"; editToken: string | null };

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
  ownerType?: "admin" | "anonymous";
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
  passcode?: string;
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
  ownerType?: "admin" | "anonymous";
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
  ownerType?: "admin" | "anonymous";
}
