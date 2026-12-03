#!/usr/bin/env node

import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const SKIP_NAMES = new Set([".git", "node_modules", ".DS_Store"]);

const SLOW_CDN_DOMAINS = [
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "unpkg.com",
  "cdn.tailwindcss.com",
  "ajax.googleapis.com",
];

const TEXT_EXTENSIONS = new Set([
  "html",
  "htm",
  "css",
  "js",
  "mjs",
  "cjs",
  "json",
  "map",
  "svg",
  "txt",
  "md",
  "markdown",
  "xml",
  "csv",
  "tsv",
  "yml",
  "yaml",
  "toml",
  "ini",
]);

function printHelp() {
  console.log(`demo-share - Publish static HTML/dir demos to Cloudflare Worker + R2

Usage:
  demo-share <file.html | dir> [options]
  demo-share publish <file.html | dir> [options]
  demo-share list [--json]
  demo-share delete <slug> [--json]
  demo-share check <file.html | dir> [--json]
  demo-share --help

Publish Options:
  --slug <slug>          Custom URL slug (reuse existing slug to update in place)
  --title <title>        Human-readable title
  --entry <file>         Entry file path inside directory (default: index.html)
  --ttl <duration>       Expiration time (e.g. 2s, 30m, 24h, 7d, 30d, never; omitted uses server DEFAULT_TTL, default 30d; 'never' and max depend on ALLOW_PERMANENT / MAX_TTL)
  --password <pw>        Protect demo with a password
  --clear-password       Remove password protection when updating an existing slug
  --json                 Output raw JSON response

Configuration priority:
  1. Environment variables: DEMO_SHARE_URL, DEMO_SHARE_TOKEN
  2. Config file in DEMO_SHARE_CONFIG
  3. ~/.config/demo-share/config.json (via os.homedir())
  4. Fallback: <userInfo.homedir>/.config/demo-share/config.json (for isolated HOME)`);
}

function getConfigPath() {
  if (process.env.DEMO_SHARE_CONFIG) {
    return process.env.DEMO_SHARE_CONFIG;
  }
  const primary = path.join(os.homedir(), ".config", "demo-share", "config.json");
  if (fs.existsSync(primary)) {
    return primary;
  }
  try {
    const userHome = os.userInfo().homedir;
    if (userHome && userHome !== os.homedir()) {
      const fallback = path.join(userHome, ".config", "demo-share", "config.json");
      if (fs.existsSync(fallback)) {
        return fallback;
      }
    }
  } catch {
    // Ignore os.userInfo() errors in containers without a passwd entry
  }
  return primary;
}

function loadConfig() {
  let fileCfg = {};
  const cfgPath = getConfigPath();
  if (fs.existsSync(cfgPath)) {
    try {
      const raw = fs.readFileSync(cfgPath, "utf8");
      fileCfg = JSON.parse(raw);
    } catch (err) {
      throw new Error(`Failed to parse config file ${cfgPath}: ${err.message}`);
    }
  }
  const url = (process.env.DEMO_SHARE_URL || fileCfg.url || "").trim().replace(/\/+$/, "");
  const token = (process.env.DEMO_SHARE_TOKEN || fileCfg.token || "").trim();
  if (!url) {
    throw new Error(
      `Missing service URL. Set DEMO_SHARE_URL or configure "url" in ${cfgPath}`,
    );
  }
  if (!token) {
    throw new Error(
      `Missing API token. Set DEMO_SHARE_TOKEN or configure "token" in ${cfgPath}`,
    );
  }
  return { url, token };
}

function guessContentType(relPath) {
  const ext = path.extname(relPath).slice(1).toLowerCase();
  switch (ext) {
    case "html":
    case "htm":
      return "text/html; charset=utf-8";
    case "js":
    case "mjs":
    case "cjs":
      return "application/javascript; charset=utf-8";
    case "css":
      return "text/css; charset=utf-8";
    case "json":
    case "map":
      return "application/json; charset=utf-8";
    case "svg":
      return "image/svg+xml; charset=utf-8";
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "ico":
      return "image/x-icon";
    case "woff2":
      return "font/woff2";
    case "woff":
      return "font/woff";
    case "ttf":
      return "font/ttf";
    case "otf":
      return "font/otf";
    case "txt":
      return "text/plain; charset=utf-8";
    case "md":
    case "markdown":
      return "text/markdown; charset=utf-8";
    case "xml":
      return "application/xml; charset=utf-8";
    case "wasm":
      return "application/wasm";
    case "pdf":
      return "application/pdf";
    default:
      return "application/octet-stream";
  }
}

function isLikelyText(relPath, buf) {
  const ext = path.extname(relPath).slice(1).toLowerCase();
  if (TEXT_EXTENSIONS.has(ext)) {
    return true;
  }
  // Heuristic: inspect first 8KB for NUL bytes
  const sampleLen = Math.min(buf.length, 8192);
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) return false;
  }
  return false;
}

async function collectFiles(targetPath, explicitEntry) {
  const absTarget = path.resolve(targetPath);
  const stat = await fsp.stat(absTarget).catch(() => null);
  if (!stat) {
    throw new Error(`Path not found: ${targetPath}`);
  }

  if (stat.isFile()) {
    const buf = await fsp.readFile(absTarget);
    const baseName = path.basename(absTarget);
    const isHtml = /\.html?$/i.test(baseName);
    let uploadPath = baseName;
    if (!explicitEntry && isHtml && baseName.toLowerCase() !== "index.html") {
      uploadPath = "index.html";
    }
    const text = isLikelyText(uploadPath, buf);
    return {
      files: [
        {
          path: uploadPath,
          content: text ? buf.toString("utf8") : buf.toString("base64"),
          encoding: text ? "utf8" : "base64",
          contentType: guessContentType(uploadPath),
          bytes: buf.length,
        },
      ],
      defaultEntry: explicitEntry || uploadPath,
    };
  }

  if (!stat.isDirectory()) {
    throw new Error(`Unsupported file type: ${targetPath}`);
  }

  const collected = [];
  async function walk(dir, relPrefix) {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (SKIP_NAMES.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(fullPath, relPath);
      } else if (entry.isFile()) {
        const buf = await fsp.readFile(fullPath);
        const text = isLikelyText(relPath, buf);
        collected.push({
          path: relPath,
          content: text ? buf.toString("utf8") : buf.toString("base64"),
          encoding: text ? "utf8" : "base64",
          contentType: guessContentType(relPath),
          bytes: buf.length,
        });
      }
    }
  }

  await walk(absTarget, "");
  if (collected.length === 0) {
    throw new Error(`Directory contains no uploadable files: ${targetPath}`);
  }

  return {
    files: collected,
    defaultEntry: explicitEntry || undefined,
  };
}

function scanHtmlWarnings(files) {
  const warnings = [];
  for (const file of files) {
    if (!/\.html?$/i.test(file.path)) continue;
    const text =
      file.encoding === "base64"
        ? Buffer.from(file.content, "base64").toString("utf8")
        : file.content;
    const lower = text.toLowerCase();
    for (const domain of SLOW_CDN_DOMAINS) {
      if (lower.includes(domain)) {
        warnings.push({
          file: file.path,
          domain,
          message: `${file.path}: 检测到海外慢 CDN 外链 (${domain})，国内打开可能较慢或超时，建议改为内联样式/脚本或本地打包。`,
        });
      }
    }
  }
  return warnings;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseArgs(argv) {
  const positionals = [];
  const opts = {
    json: false,
    clearPassword: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg === "--clear-password") {
      opts.clearPassword = true;
    } else if (
      arg === "--slug" ||
      arg === "--title" ||
      arg === "--entry" ||
      arg === "--ttl" ||
      arg === "--password"
    ) {
      const next = argv[++i];
      if (next === undefined) {
        throw new Error(`Option ${arg} requires a value`);
      }
      opts[arg.slice(2)] = next;
    } else if (arg.startsWith("--slug=")) {
      opts.slug = arg.slice("--slug=".length);
    } else if (arg.startsWith("--title=")) {
      opts.title = arg.slice("--title=".length);
    } else if (arg.startsWith("--entry=")) {
      opts.entry = arg.slice("--entry=".length);
    } else if (arg.startsWith("--ttl=")) {
      opts.ttl = arg.slice("--ttl=".length);
    } else if (arg.startsWith("--password=")) {
      opts.password = arg.slice("--password=".length);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positionals.push(arg);
    }
  }

  return { positionals, opts };
}

async function apiRequest(config, method, endpoint, body) {
  const headers = {
    Authorization: `Bearer ${config.token}`,
    Accept: "application/json",
  };
  let payload;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const resp = await fetch(`${config.url}${endpoint}`, {
    method,
    headers,
    body: payload,
  });
  const text = await resp.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { ok: false, error: text || `HTTP ${resp.status}` };
  }
  if (!resp.ok) {
    const detail = data?.error || `HTTP ${resp.status}`;
    throw new Error(`API ${method} ${endpoint} failed (${resp.status}): ${detail}`);
  }
  return data;
}

async function cmdPublish(targetPath, opts) {
  const config = loadConfig();
  const { files, defaultEntry } = await collectFiles(targetPath, opts.entry);

  const payload = {
    files: files.map(({ path: p, content, encoding, contentType }) => ({
      path: p,
      content,
      encoding,
      contentType,
    })),
  };
  if (opts.slug) payload.slug = opts.slug;
  if (opts.title) payload.title = opts.title;
  if (defaultEntry) payload.entry = defaultEntry;
  if (opts.ttl !== undefined) payload.ttl = opts.ttl;
  if (opts.password !== undefined) payload.password = opts.password;
  if (opts.clearPassword) payload.clearPassword = true;

  const result = await apiRequest(config, "POST", "/api/publish", payload);

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const action = result.updated ? "Updated" : "Published";
  console.log(`${action}: ${result.url}`);
  console.log(
    `  slug=${result.slug}  files=${result.fileCount}  size=${formatBytes(result.totalBytes)}  protected=${result.protected ? "yes" : "no"}  expires=${result.expiresAt || "never"}`,
  );
  if (Array.isArray(result.warnings) && result.warnings.length > 0) {
    console.warn("\nWarnings:");
    for (const w of result.warnings) {
      console.warn(`  ! ${w}`);
    }
  }
}

async function cmdList(opts) {
  const config = loadConfig();
  const result = await apiRequest(config, "GET", "/api/demos");

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const demos = result.demos || [];
  if (demos.length === 0) {
    console.log("No demos published yet.");
    return;
  }
  for (const d of demos) {
    const flags = [];
    if (d.protected) flags.push("protected");
    if (d.expired) flags.push("EXPIRED");
    else if (d.expiresAt) flags.push(`expires:${d.expiresAt}`);
    const flagStr = flags.length ? ` [${flags.join(", ")}]` : "";
    console.log(
      `${d.slug}\t${d.url}\t${d.fileCount} files (${formatBytes(d.totalBytes)})\tupdated:${d.updatedAt}${flagStr}`,
    );
  }
}

async function cmdDelete(slug, opts) {
  if (!slug) {
    throw new Error("Usage: demo-share delete <slug>");
  }
  const config = loadConfig();
  const result = await apiRequest(config, "DELETE", `/api/demos/${encodeURIComponent(slug)}`);

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(`Deleted slug "${result.slug}" (${result.deletedObjects} R2 objects removed).`);
}

async function cmdCheck(targetPath, opts) {
  if (!targetPath) {
    throw new Error("Usage: demo-share check <file.html | dir>");
  }
  const { files } = await collectFiles(targetPath);
  const warnings = scanHtmlWarnings(files);

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok: warnings.length === 0,
          checkedFiles: files.length,
          warnings,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (warnings.length === 0) {
    console.log(`OK: scanned ${files.length} file(s), no slow overseas CDN links found.`);
  } else {
    console.warn(`Found ${warnings.length} slow CDN warning(s) across ${files.length} file(s):`);
    for (const w of warnings) {
      console.warn(`  ! ${w.message}`);
    }
  }
}

async function main() {
  const { positionals, opts } = parseArgs(process.argv.slice(2));
  if (opts.help || positionals.length === 0) {
    printHelp();
    process.exit(0);
  }

  const cmd = positionals[0];
  if (cmd === "list") {
    await cmdList(opts);
  } else if (cmd === "delete") {
    await cmdDelete(positionals[1], opts);
  } else if (cmd === "check") {
    await cmdCheck(positionals[1], opts);
  } else if (cmd === "publish") {
    if (!positionals[1]) {
      throw new Error("Usage: demo-share publish <file.html | dir> [options]");
    }
    await cmdPublish(positionals[1], opts);
  } else {
    await cmdPublish(cmd, opts);
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
