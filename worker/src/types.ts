export interface Env {
  DEMOS: R2Bucket;
  API_TOKEN: string;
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
