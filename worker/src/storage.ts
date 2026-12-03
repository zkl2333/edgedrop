import { purgeDemoCache } from "./cache";
import { generateEditToken, hashEditToken, hashPassword, verifyEditToken } from "./crypto";
import type {
  AuthActor,
  CleanupResult,
  DemoFileMeta,
  DemoMeta,
  DemoSummary,
  Env,
  PublishRequest,
  PublishResult,
  UploadLimits,
} from "./types";
import {
  decodeBase64,
  generateSlug,
  getPublicUploadPolicy,
  getTtlPolicy,
  getUploadLimits,
  guessContentType,
  parseTtlValue,
  sanitizeRelativePath,
  scanSlowCdns,
  validateSlug,
} from "./utils";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8");

export class ValidationError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ValidationError";
    this.status = status;
  }
}

export function metaKey(slug: string): string {
  return `demos/${slug}/_meta.json`;
}

export function fileKey(slug: string, relPath: string): string {
  return `demos/${slug}/files/${relPath}`;
}

export async function getDemoMeta(env: Env, slug: string): Promise<DemoMeta | null> {
  const obj = await env.DEMOS.get(metaKey(slug));
  if (!obj) return null;
  try {
    return (await obj.json()) as DemoMeta;
  } catch {
    return null;
  }
}

export async function getDemoFile(env: Env, slug: string, relPath: string): Promise<R2ObjectBody | null> {
  return env.DEMOS.get(fileKey(slug, relPath));
}

export async function headDemoFile(env: Env, slug: string, relPath: string): Promise<R2Object | null> {
  return env.DEMOS.head(fileKey(slug, relPath));
}

async function listAllKeys(bucket: R2Bucket, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix, cursor });
    for (const obj of listed.objects) {
      keys.push(obj.key);
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return keys;
}

async function runInBatches<T>(items: T[], batchSize: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    await Promise.all(items.slice(i, i + batchSize).map(fn));
  }
}

async function generateUniqueSlug(env: Env, length = 8): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateSlug(length);
    const existing = await env.DEMOS.head(metaKey(candidate));
    if (!existing) {
      return candidate;
    }
  }
  return generateSlug(10);
}

export async function publishDemo(
  env: Env,
  origin: string,
  body: PublishRequest,
  actor: AuthActor = { role: "admin" },
): Promise<PublishResult> {
  if (!body || typeof body !== "object") {
    throw new ValidationError("Request body must be a JSON object");
  }
  if (!Array.isArray(body.files) || body.files.length === 0) {
    throw new ValidationError("Field 'files' must be a non-empty array");
  }

  const isAnon = actor.role === "anonymous";
  const anonPolicy = isAnon ? getPublicUploadPolicy(env) : null;
  const limits: UploadLimits = anonPolicy
    ? {
        maxDemoBytes: anonPolicy.maxDemoBytes,
        maxFileBytes: anonPolicy.maxFileBytes,
        maxFiles: anonPolicy.maxFiles,
        maxRequestBytes: anonPolicy.maxRequestBytes,
      }
    : getUploadLimits(env);

  if (body.files.length > limits.maxFiles) {
    throw new ValidationError(
      `Too many files (${body.files.length} exceeds limit of ${limits.maxFiles} files per demo)`,
      413,
    );
  }

  const hasRequestedSlug =
    body.slug !== undefined && body.slug !== null && String(body.slug).trim() !== "";
  let slug: string;
  let existingMeta: DemoMeta | null = null;
  let plainEditToken: string | undefined;
  let editTokenHash: string | null = null;
  let ownerType: "admin" | "anonymous" = isAnon ? "anonymous" : "admin";

  if (isAnon) {
    if (!hasRequestedSlug) {
      slug = await generateUniqueSlug(env, 8);
      existingMeta = null;
      plainEditToken = generateEditToken();
      editTokenHash = await hashEditToken(plainEditToken);
    } else {
      slug = String(body.slug).trim().toLowerCase();
      const slugErr = validateSlug(slug);
      if (slugErr) {
        throw new ValidationError(slugErr);
      }
      existingMeta = await getDemoMeta(env, slug);
      if (!existingMeta) {
        throw new ValidationError(
          "Anonymous mode does not allow custom slugs. Omit 'slug' to generate a random link, or use an admin API_TOKEN.",
          403,
        );
      }
      if (!existingMeta.editTokenHash) {
        throw new ValidationError(
          "Forbidden: this demo cannot be modified anonymously (admin API_TOKEN required).",
          403,
        );
      }
      if (!actor.editToken || !(await verifyEditToken(actor.editToken, existingMeta.editTokenHash))) {
        throw new ValidationError(
          "Forbidden: missing or invalid editToken for this demo.",
          403,
        );
      }
      editTokenHash = existingMeta.editTokenHash;
    }
  } else {
    if (hasRequestedSlug) {
      slug = String(body.slug).trim().toLowerCase();
      const slugErr = validateSlug(slug);
      if (slugErr) {
        throw new ValidationError(slugErr);
      }
    } else {
      slug = generateSlug(8);
    }
    existingMeta = await getDemoMeta(env, slug);
    ownerType = existingMeta?.ownerType ?? "admin";
    editTokenHash = existingMeta?.editTokenHash ?? null;
  }

  // Validate TTL against policy upfront BEFORE touching R2
  // (compute final expiresAt after file uploads complete so short TTLs do not expire mid-upload)
  const adminPolicy = isAnon ? null : getTtlPolicy(env);
  const isPinned = adminPolicy ? adminPolicy.pinnedSlugs.has(slug) : false;
  const hasExplicitTtl = Object.prototype.hasOwnProperty.call(body, "ttl") && body.ttl !== undefined;
  let validatedExplicitTtl:
    | { permanent: true; durationMs: null }
    | { permanent: false; durationMs: number }
    | null = null;

  if (hasExplicitTtl) {
    const checkTtl = parseTtlValue(body.ttl);
    if (!checkTtl.ok) {
      throw new ValidationError(checkTtl.error, 400);
    }
    if (isAnon && anonPolicy) {
      if (checkTtl.permanent) {
        throw new ValidationError(
          `Permanent demos (--ttl never) are not allowed in anonymous mode. Specify a TTL up to ${anonPolicy.maxTtl}.`,
          400,
        );
      }
      if (checkTtl.durationMs > anonPolicy.maxTtlMs) {
        throw new ValidationError(
          `Requested ttl exceeds anonymous ANON_MAX_TTL (${anonPolicy.maxTtl}).`,
          400,
        );
      }
      validatedExplicitTtl = { permanent: false, durationMs: checkTtl.durationMs };
    } else if (adminPolicy) {
      if (checkTtl.permanent) {
        if (!adminPolicy.allowPermanent && !isPinned) {
          throw new ValidationError(
            `Permanent demos (--ttl never) are disabled on this instance. Specify a TTL up to ${adminPolicy.maxTtl}.`,
            400,
          );
        }
        validatedExplicitTtl = { permanent: true, durationMs: null };
      } else {
        if (checkTtl.durationMs > adminPolicy.maxTtlMs) {
          throw new ValidationError(
            `Requested ttl exceeds instance MAX_TTL (${adminPolicy.maxTtl}).`,
            400,
          );
        }
        validatedExplicitTtl = { permanent: false, durationMs: checkTtl.durationMs };
      }
    }
  }

  // Prepare & validate all files BEFORE touching R2
  interface PreparedFile {
    path: string;
    bytes: Uint8Array;
    contentType: string;
  }
  const seenPaths = new Set<string>();
  const prepared: PreparedFile[] = [];
  const warnings: string[] = [];
  let totalBytes = 0;

  for (const rawFile of body.files) {
    if (!rawFile || typeof rawFile !== "object") {
      throw new ValidationError("Each item in 'files' must be an object");
    }
    const cleanPath = sanitizeRelativePath(rawFile.path);
    if (!cleanPath) {
      throw new ValidationError(`Invalid file path: ${String(rawFile.path)}`);
    }
    if (seenPaths.has(cleanPath)) {
      throw new ValidationError(`Duplicate file path: ${cleanPath}`);
    }
    if (typeof rawFile.content !== "string") {
      throw new ValidationError(`File '${cleanPath}' content must be a string`);
    }
    const encoding = rawFile.encoding ?? "utf8";
    if (encoding !== "utf8" && encoding !== "base64") {
      throw new ValidationError(`Unsupported encoding '${String(encoding)}' for '${cleanPath}'`);
    }

    let bytes: Uint8Array;
    if (encoding === "base64") {
      try {
        bytes = decodeBase64(rawFile.content);
      } catch {
        throw new ValidationError(`Invalid base64 content for '${cleanPath}'`);
      }
    } else {
      bytes = textEncoder.encode(rawFile.content);
    }

    if (bytes.byteLength > limits.maxFileBytes) {
      throw new ValidationError(
        `File '${cleanPath}' is too large (${bytes.byteLength} bytes exceeds per-file limit of ${limits.maxFileBytes} bytes)`,
        413,
      );
    }

    totalBytes += bytes.byteLength;
    if (totalBytes > limits.maxDemoBytes) {
      throw new ValidationError(
        `Total demo size is too large (${totalBytes} bytes exceeds demo limit of ${limits.maxDemoBytes} bytes)`,
        413,
      );
    }

    const contentType =
      typeof rawFile.contentType === "string" && rawFile.contentType.trim()
        ? rawFile.contentType.trim()
        : guessContentType(cleanPath);

    seenPaths.add(cleanPath);
    prepared.push({ path: cleanPath, bytes, contentType });

    if (/\.html?$/i.test(cleanPath)) {
      const htmlText = encoding === "utf8" ? rawFile.content : textDecoder.decode(bytes);
      warnings.push(...scanSlowCdns(cleanPath, htmlText));
    }
  }

  // Entry resolution
  let entry: string;
  if (typeof body.entry === "string" && body.entry.trim() !== "") {
    const cleanEntry = sanitizeRelativePath(body.entry);
    if (!cleanEntry) {
      throw new ValidationError(`Invalid entry path: ${body.entry}`);
    }
    if (!seenPaths.has(cleanEntry)) {
      throw new ValidationError(`Entry file '${cleanEntry}' not found in uploaded files`);
    }
    entry = cleanEntry;
  } else if (seenPaths.has("index.html")) {
    entry = "index.html";
  } else {
    const firstHtml = prepared.find((f) => /\.html?$/i.test(f.path));
    entry = firstHtml ? firstHtml.path : prepared[0].path;
  }

  // Password resolution (existingMeta already fetched & authorized above)
  let passwordHash: string | null;
  if (body.clearPassword === true) {
    passwordHash = null;
  } else if (typeof body.password === "string" && body.password.length > 0) {
    passwordHash = await hashPassword(body.password);
  } else if (existingMeta) {
    passwordHash = existingMeta.passwordHash ?? null;
  } else {
    passwordHash = null;
  }

  const title =
    typeof body.title === "string" && body.title.trim() !== ""
      ? body.title.trim()
      : existingMeta?.title || slug;

  // Upload all files to R2
  await runInBatches(prepared, 10, async (file) => {
    await env.DEMOS.put(fileKey(slug, file.path), file.bytes, {
      httpMetadata: { contentType: file.contentType },
    });
  });

  // Clean up stale files on in-place update
  const staleRelPaths: string[] = [];
  if (existingMeta) {
    const filesPrefix = `demos/${slug}/files/`;
    const existingKeys = await listAllKeys(env.DEMOS, filesPrefix);
    const staleKeys = existingKeys.filter((k) => {
      const rel = k.slice(filesPrefix.length);
      if (!seenPaths.has(rel)) {
        staleRelPaths.push(rel);
        return true;
      }
      return false;
    });
    if (staleKeys.length > 0) {
      for (let i = 0; i < staleKeys.length; i += 500) {
        await env.DEMOS.delete(staleKeys.slice(i, i + 500));
      }
    }
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let expiresAt: string | null;
  if (isAnon && anonPolicy) {
    if (validatedExplicitTtl && !validatedExplicitTtl.permanent) {
      expiresAt = new Date(nowMs + validatedExplicitTtl.durationMs).toISOString();
    } else {
      expiresAt = new Date(nowMs + anonPolicy.maxTtlMs).toISOString();
    }
  } else {
    const policy = adminPolicy ?? getTtlPolicy(env);
    const defaultExpiresAt =
      policy.defaultTtlMs === null ? null : new Date(nowMs + policy.defaultTtlMs).toISOString();

    if (validatedExplicitTtl) {
      expiresAt = validatedExplicitTtl.permanent
        ? null
        : new Date(nowMs + validatedExplicitTtl.durationMs).toISOString();
    } else if (existingMeta) {
      if (existingMeta.expiresAt === null) {
        expiresAt = policy.allowPermanent || isPinned ? null : defaultExpiresAt;
      } else {
        const existingExpiresMs = Date.parse(existingMeta.expiresAt);
        expiresAt =
          Number.isFinite(existingExpiresMs) && existingExpiresMs > nowMs
            ? existingMeta.expiresAt
            : defaultExpiresAt;
      }
    } else {
      expiresAt = defaultExpiresAt;
    }
  }

  const fileMetas: DemoFileMeta[] = prepared.map((f) => ({
    path: f.path,
    bytes: f.bytes.byteLength,
    contentType: f.contentType,
  }));

  const meta: DemoMeta = {
    slug,
    title,
    entry,
    files: fileMetas,
    createdAt: existingMeta?.createdAt ?? nowIso,
    updatedAt: nowIso,
    expiresAt,
    passwordHash,
    ownerType,
    ...(editTokenHash ? { editTokenHash } : {}),
  };

  await env.DEMOS.put(metaKey(slug), JSON.stringify(meta, null, 2), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });

  // Synchronously purge edge cache for old + new URLs in this POP
  const pathsToPurge = new Set<string>(["index.html", entry]);
  for (const f of prepared) pathsToPurge.add(f.path);
  for (const rel of staleRelPaths) pathsToPurge.add(rel);
  if (existingMeta) {
    if (existingMeta.entry) pathsToPurge.add(existingMeta.entry);
    if (Array.isArray(existingMeta.files)) {
      for (const f of existingMeta.files) pathsToPurge.add(f.path);
    }
  }
  await purgeDemoCache(origin, slug, pathsToPurge);

  const cleanOrigin = origin.replace(/\/+$/, "");
  const result: PublishResult = {
    ok: true,
    slug,
    url: `${cleanOrigin}/${slug}/`,
    updated: Boolean(existingMeta),
    fileCount: fileMetas.length,
    totalBytes,
    expiresAt,
    protected: Boolean(passwordHash),
    warnings,
    ownerType,
  };
  if (plainEditToken) {
    result.editToken = plainEditToken;
  }
  return result;
}

export async function listDemos(env: Env, origin: string): Promise<DemoSummary[]> {
  const allKeys = await listAllKeys(env.DEMOS, "demos/");
  const metaKeys = allKeys.filter((k) => k.endsWith("/_meta.json"));
  const cleanOrigin = origin.replace(/\/+$/, "");
  const nowMs = Date.now();
  const summaries: DemoSummary[] = [];

  await runInBatches(metaKeys, 10, async (key) => {
    const obj = await env.DEMOS.get(key);
    if (!obj) return;
    try {
      const meta = (await obj.json()) as DemoMeta;
      const totalBytes = Array.isArray(meta.files)
        ? meta.files.reduce((sum, f) => sum + (f.bytes || 0), 0)
        : 0;
      const expired = Boolean(meta.expiresAt && nowMs > Date.parse(meta.expiresAt));
      summaries.push({
        slug: meta.slug,
        title: meta.title || meta.slug,
        url: `${cleanOrigin}/${meta.slug}/`,
        entry: meta.entry || "index.html",
        fileCount: Array.isArray(meta.files) ? meta.files.length : 0,
        totalBytes,
        createdAt: meta.createdAt,
        updatedAt: meta.updatedAt,
        expiresAt: meta.expiresAt ?? null,
        expired,
        protected: Boolean(meta.passwordHash),
        ownerType: meta.ownerType ?? "admin",
      });
    } catch {
      // ignore corrupted meta
    }
  });

  summaries.sort((a, b) => Date.parse(b.updatedAt || "0") - Date.parse(a.updatedAt || "0"));
  return summaries;
}

export async function deleteDemo(
  env: Env,
  rawSlug: string,
  origin?: string,
  actor: AuthActor = { role: "admin" },
): Promise<{ ok: true; slug: string; deletedObjects: number }> {
  const slug = String(rawSlug || "").trim().toLowerCase();
  const slugErr = validateSlug(slug);
  if (slugErr) {
    throw new ValidationError(slugErr);
  }
  const existingMeta = await getDemoMeta(env, slug);

  if (actor.role === "anonymous") {
    if (!existingMeta || !existingMeta.editTokenHash) {
      throw new ValidationError(
        "Forbidden: valid editToken or admin API_TOKEN is required to delete this demo.",
        403,
      );
    }
    if (!actor.editToken || !(await verifyEditToken(actor.editToken, existingMeta.editTokenHash))) {
      throw new ValidationError(
        "Forbidden: missing or invalid editToken for this demo.",
        403,
      );
    }
  }
  const filesPrefix = `demos/${slug}/files/`;
  const keys = await listAllKeys(env.DEMOS, `demos/${slug}/`);
  for (let i = 0; i < keys.length; i += 500) {
    await env.DEMOS.delete(keys.slice(i, i + 500));
  }

  const pathsToPurge = new Set<string>(["index.html"]);
  if (existingMeta?.entry) pathsToPurge.add(existingMeta.entry);
  if (Array.isArray(existingMeta?.files)) {
    for (const f of existingMeta.files) pathsToPurge.add(f.path);
  }
  for (const key of keys) {
    if (key.startsWith(filesPrefix)) {
      pathsToPurge.add(key.slice(filesPrefix.length));
    }
  }
  await purgeDemoCache(origin, slug, pathsToPurge);

  return {
    ok: true,
    slug,
    deletedObjects: keys.length,
  };
}

export async function cleanupExpiredDemos(
  env: Env,
  nowMs = Date.now(),
  origin?: string,
): Promise<CleanupResult> {
  const allKeys = await listAllKeys(env.DEMOS, "demos/");
  const metaKeys = allKeys.filter((k) => k.endsWith("/_meta.json"));
  const expiredEntries: Array<{ slug: string; paths: Set<string> }> = [];

  await runInBatches(metaKeys, 10, async (key) => {
    const obj = await env.DEMOS.get(key);
    if (!obj) return;
    try {
      const meta = (await obj.json()) as DemoMeta;
      if (!meta.expiresAt) return;
      const expiresMs = Date.parse(meta.expiresAt);
      if (!Number.isFinite(expiresMs) || nowMs <= expiresMs) return;

      const keyMatch = /^demos\/([^/]+)\/_meta\.json$/.exec(key);
      const slug = meta.slug || (keyMatch ? keyMatch[1] : "");
      if (!slug) return;

      const paths = new Set<string>(["index.html"]);
      if (meta.entry) paths.add(meta.entry);
      if (Array.isArray(meta.files)) {
        for (const f of meta.files) paths.add(f.path);
      }
      expiredEntries.push({ slug, paths });
    } catch {
      // ignore corrupted meta
    }
  });

  const expiredSlugs: string[] = [];
  let deletedObjects = 0;

  for (const entry of expiredEntries) {
    const prefix = `demos/${entry.slug}/`;
    const filesPrefix = `demos/${entry.slug}/files/`;
    const slugKeys = await listAllKeys(env.DEMOS, prefix);
    for (let i = 0; i < slugKeys.length; i += 500) {
      await env.DEMOS.delete(slugKeys.slice(i, i + 500));
    }
    deletedObjects += slugKeys.length;
    expiredSlugs.push(entry.slug);

    if (origin) {
      for (const k of slugKeys) {
        if (k.startsWith(filesPrefix)) {
          entry.paths.add(k.slice(filesPrefix.length));
        }
      }
      await purgeDemoCache(origin, entry.slug, entry.paths);
    }
  }

  expiredSlugs.sort();
  return {
    ok: true,
    scannedDemos: metaKeys.length,
    expiredSlugs,
    deletedObjects,
  };
}
