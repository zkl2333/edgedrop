#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(REPO_ROOT, "web");
const WORKER_DIR = path.join(REPO_ROOT, "worker");
const EXAMPLE_TOML_PATH = path.join(WORKER_DIR, "wrangler.example.toml");
const WRANGLER_TOML_PATH = path.join(WORKER_DIR, "wrangler.toml");
const CLI_ENTRY_PATH = path.join(REPO_ROOT, "cli", "edgedrop.mjs");
const SKILL_SRC_PATH = path.join(REPO_ROOT, "skills", "edgedrop", "SKILL.md");

function printHelp() {
  console.log(`EdgeDrop setup - Interactive Cloudflare Workers + R2 bootstrap

Usage:
  npm run setup [-- options]
  node scripts/setup.mjs [options]

Options:
  --dry-run                        Preview all planned actions without touching files or Cloudflare
  -y, --yes                        Accept defaults without prompting (useful with --dry-run or flags)
  --domain <host>                  Custom subdomain (e.g. drop.example.com)
  --bucket <name>                  Cloudflare R2 bucket name (default: edgedrop)
  --worker <name>                  Cloudflare Worker name (default: edgedrop)
  --public-upload <anonymous|off>  Access mode: anonymous try-out (24h TTL) or private admin-only (default: anonymous)
  --passcode <code>                Optional shared passcode for anonymous mode (uploaded via wrangler secret put ANON_PASSCODE)
  --skip-cli                       Do not install ~/.local/bin/edgedrop symlink
  --skip-skill                     Do not install ~/.agents/skills/edgedrop/SKILL.md
  -h, --help                       Show this help message`);
}

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    yes: false,
    help: false,
    domain: "",
    bucket: "",
    worker: "",
    publicUpload: "",
    passcode: "",
    skipCli: false,
    skipSkill: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "-y" || arg === "--yes") {
      opts.yes = true;
    } else if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--skip-cli") {
      opts.skipCli = true;
    } else if (arg === "--skip-skill") {
      opts.skipSkill = true;
    } else if (
      arg === "--domain" ||
      arg === "--bucket" ||
      arg === "--worker" ||
      arg === "--public-upload" ||
      arg === "--passcode"
    ) {
      const next = argv[++i];
      if (next === undefined) throw new Error(`Option ${arg} requires a value`);
      const key = arg === "--public-upload" ? "publicUpload" : arg.slice(2);
      opts[key] = next;
    } else if (arg.startsWith("--domain=")) {
      opts.domain = arg.slice("--domain=".length);
    } else if (arg.startsWith("--bucket=")) {
      opts.bucket = arg.slice("--bucket=".length);
    } else if (arg.startsWith("--worker=")) {
      opts.worker = arg.slice("--worker=".length);
    } else if (arg.startsWith("--public-upload=")) {
      opts.publicUpload = arg.slice("--public-upload=".length);
    } else if (arg.startsWith("--passcode=")) {
      opts.passcode = arg.slice("--passcode=".length);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

function normalizeDomain(raw) {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
}

function validateDomain(domain) {
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(domain);
}

function validateBucketName(name) {
  return /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name);
}

function validateWorkerName(name) {
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(name);
}

function validatePublicUpload(mode) {
  return mode === "anonymous" || mode === "off";
}

function renderWranglerToml({ workerName, domain, bucketName, publicUpload }) {
  if (!fs.existsSync(EXAMPLE_TOML_PATH)) {
    throw new Error(`Template not found: ${EXAMPLE_TOML_PATH}`);
  }
  const template = fs.readFileSync(EXAMPLE_TOML_PATH, "utf8");
  const lines = template
    .split("\n")
    .filter(
      (line) =>
        !line.startsWith("# Copy this file") &&
        !line.startsWith("# worker/wrangler.toml is gitignored") &&
        !line.startsWith("# Replace drop.example.com"),
    );

  let rendered = lines.join("\n").trimStart();
  rendered = rendered.replace(/^name\s*=\s*"[^"]*"/m, `name = "${workerName}"`);
  rendered = rendered.replace(/pattern\s*=\s*"[^"]*"/, `pattern = "${domain}"`);
  rendered = rendered.replace(/^bucket_name\s*=\s*"[^"]*"/m, `bucket_name = "${bucketName}"`);
  rendered = rendered.replace(/^PUBLIC_UPLOAD\s*=\s*"[^"]*"/m, `PUBLIC_UPLOAD = "${publicUpload}"`);
  return `# Generated by scripts/setup.mjs (gitignored)\n\n${rendered.trimEnd()}\n`;
}

function runCommand(cmd, args, options = {}) {
  const res = spawnSync(cmd, args, {
    stdio: options.capture ? "pipe" : "inherit",
    encoding: "utf8",
    ...options,
  });
  if (res.error) {
    throw res.error;
  }
  return res;
}

function checkNodeVersion() {
  const major = Number.parseInt(process.versions.node.split(".")[0], 10);
  if (!Number.isFinite(major) || major < 20) {
    throw new Error(`Node.js >= 20 is required (current: ${process.versions.node})`);
  }
}

async function promptInput(rl, question, defaultValue) {
  const suffix = defaultValue ? ` [${defaultValue}]` : "";
  const answer = await rl.question(`${question}${suffix}: `);
  const trimmed = answer.trim();
  return trimmed || defaultValue;
}

async function promptYesNo(rl, question, defaultYes = true) {
  const hint = defaultYes ? "[Y/n]" : "[y/N]";
  const answer = (await rl.question(`${question} ${hint}: `)).trim().toLowerCase();
  if (!answer) return defaultYes;
  return answer === "y" || answer === "yes";
}

function resolveUserHome() {
  try {
    return os.userInfo().homedir || os.homedir();
  } catch {
    return os.homedir();
  }
}

async function main() {
  checkNodeVersion();
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const interactive = !opts.yes && !opts.dryRun && Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const userHome = resolveUserHome();
  const configDir = path.join(userHome, ".config", "edgedrop");
  const configPath = path.join(configDir, "config.json");
  const localBinDir = path.join(userHome, ".local", "bin");
  const cliSymlinkPath = path.join(localBinDir, "edgedrop");
  const skillDestDir = path.join(userHome, ".agents", "skills", "edgedrop");
  const skillDestPath = path.join(skillDestDir, "SKILL.md");

  console.log("=== EdgeDrop Setup ===");
  if (opts.dryRun) {
    console.log("[dry-run] Preview mode enabled: no files will be modified and no Cloudflare calls will run.\n");
  }

  let domain = normalizeDomain(opts.domain || "");
  let bucketName = (opts.bucket || "").trim().toLowerCase();
  let workerName = (opts.worker || "").trim().toLowerCase();
  let publicUpload = (opts.publicUpload || "").trim().toLowerCase();
  let passcode = opts.passcode || "";
  let installCli = !opts.skipCli;
  let installSkill = !opts.skipSkill;

  if (interactive) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      while (!domain || !validateDomain(domain)) {
        const input = await promptInput(
          rl,
          "Custom subdomain on your Cloudflare zone (e.g. drop.example.com)",
          opts.dryRun ? "drop.example.com" : domain,
        );
        domain = normalizeDomain(input);
        if (!validateDomain(domain)) {
          console.error("  Please enter a valid domain name such as drop.example.com.");
        }
      }

      while (!bucketName || !validateBucketName(bucketName)) {
        bucketName = (await promptInput(rl, "Cloudflare R2 bucket name", bucketName || "edgedrop")).toLowerCase();
        if (!validateBucketName(bucketName)) {
          console.error("  Bucket name must be 3-63 chars of lowercase letters, digits, and hyphens.");
        }
      }

      while (!workerName || !validateWorkerName(workerName)) {
        workerName = (await promptInput(rl, "Cloudflare Worker name", workerName || "edgedrop")).toLowerCase();
        if (!validateWorkerName(workerName)) {
          console.error("  Worker name must be 1-63 chars of lowercase letters, digits, and hyphens.");
        }
      }

      while (!publicUpload || !validatePublicUpload(publicUpload)) {
        publicUpload = (
          await promptInput(
            rl,
            'Public upload mode ("anonymous" for tokenless 24h try-out, "off" for private admin-only)',
            publicUpload || "anonymous",
          )
        ).toLowerCase();
        if (!validatePublicUpload(publicUpload)) {
          console.error('  Please enter "anonymous" or "off".');
        }
      }

      if (publicUpload === "anonymous" && !passcode) {
        passcode = await promptInput(
          rl,
          "Optional shared passcode for anonymous uploads (leave empty for open try-out)",
          "",
        );
      }

      if (!opts.skipCli) {
        installCli = await promptYesNo(rl, `Install local CLI symlink at ${cliSymlinkPath}?`, true);
      }
      if (!opts.skipSkill) {
        installSkill = await promptYesNo(rl, `Install Agent Skill at ${skillDestPath}?`, true);
      }
    } finally {
      rl.close();
    }
  } else {
    domain = domain || "drop.example.com";
    bucketName = bucketName || "edgedrop";
    workerName = workerName || "edgedrop";
    publicUpload = publicUpload || "anonymous";

    if (!opts.dryRun && !opts.domain) {
      throw new Error("Non-interactive setup requires --domain <your-subdomain> (or run with --dry-run).");
    }
    if (!validateDomain(domain)) {
      throw new Error(`Invalid domain: ${domain}`);
    }
    if (!validateBucketName(bucketName)) {
      throw new Error(`Invalid R2 bucket name: ${bucketName}`);
    }
    if (!validateWorkerName(workerName)) {
      throw new Error(`Invalid Worker name: ${workerName}`);
    }
    if (!validatePublicUpload(publicUpload)) {
      throw new Error(`Invalid --public-upload mode "${publicUpload}": expected "anonymous" or "off"`);
    }
  }

  if (publicUpload !== "anonymous") {
    passcode = "";
  }

  const renderedToml = renderWranglerToml({ workerName, domain, bucketName, publicUpload });
  const serviceUrl = `https://${domain}`;

  if (opts.dryRun) {
    console.log("Planned configuration:");
    console.log(`  Domain       : ${serviceUrl}`);
    console.log(`  Worker name  : ${workerName}`);
    console.log(`  R2 bucket    : ${bucketName}`);
    console.log(`  Public mode  : ${publicUpload}`);
    if (publicUpload === "anonymous") {
      console.log(`  Anon passcode: ${passcode ? "<provided> (via wrangler secret put ANON_PASSCODE)" : "none"}`);
    }
    console.log(`  Install CLI  : ${installCli ? cliSymlinkPath : "skipped"}`);
    console.log(`  Install Skill: ${installSkill ? skillDestPath : "skipped"}`);

    console.log("\nPlanned steps:");
    console.log(`  1. Ensure web & worker dependencies are installed in ${WEB_DIR} and ${WORKER_DIR} (npm install if needed)`);
    console.log(`  2. Build homepage static assets in ${WEB_DIR} (\`npm run build:web\`)`);
    console.log("  3. Verify Cloudflare authentication (`npx wrangler whoami`)");
    console.log(`  4. Write ${WRANGLER_TOML_PATH} from worker/wrangler.example.toml (PUBLIC_UPLOAD = "${publicUpload}")`);
    console.log(`  5. Create R2 bucket "${bucketName}" (\`npx wrangler r2 bucket create ${bucketName}\`, idempotent if exists)`);
    console.log("  6. Generate 32-byte random hex API_TOKEN (never printed) and upload via stdin to `npx wrangler secret put API_TOKEN`");
    if (passcode) {
      console.log("     Upload provided passcode (never printed or written to wrangler.toml) via stdin to `npx wrangler secret put ANON_PASSCODE`");
    }
    console.log(`  7. Write ${configPath} (mode 0600) with { "url": "${serviceUrl}", "token": "<generated>" }`);
    console.log("  8. Deploy Worker & Static Assets (`npx wrangler deploy`)");
    if (installCli) {
      console.log(`  9. Symlink ${cliSymlinkPath} -> ${CLI_ENTRY_PATH}`);
    }
    if (installSkill) {
      console.log(`  10. Copy ${SKILL_SRC_PATH} -> ${skillDestPath}`);
    }

    console.log("\nPreview of worker/wrangler.toml:");
    console.log("----------------------------------------");
    console.log(renderedToml.trimEnd());
    console.log("----------------------------------------");
    console.log("\n[dry-run] Completed cleanly with no changes made.");
    return;
  }

  // Step 1: Ensure web & worker dependencies and build web assets
  if (!fs.existsSync(path.join(WEB_DIR, "node_modules"))) {
    console.log("\n[1/8] Installing web dependencies...");
    const webNpmRes = runCommand("npm", ["install"], { cwd: WEB_DIR });
    if (webNpmRes.status !== 0) {
      throw new Error("Failed to install web dependencies (`npm install`).");
    }
  } else {
    console.log("\n[1/8] Web dependencies already installed.");
  }

  if (!fs.existsSync(path.join(WORKER_DIR, "node_modules"))) {
    console.log("\n[2/8] Installing worker dependencies...");
    const npmRes = runCommand("npm", ["install"], { cwd: WORKER_DIR });
    if (npmRes.status !== 0) {
      throw new Error("Failed to install worker dependencies (`npm install`).");
    }
  } else {
    console.log("\n[2/8] Worker dependencies already installed.");
  }

  console.log("\n[3/8] Building homepage static assets (`npm run build:web`)...");
  const buildWebRes = runCommand("npm", ["run", "build:web"], { cwd: REPO_ROOT });
  if (buildWebRes.status !== 0) {
    throw new Error("Failed to build homepage static assets (`npm run build:web`).");
  }

  // Step 4: Check Cloudflare authentication
  console.log("\n[4/8] Checking Cloudflare login (`npx wrangler whoami`)...");
  const whoami = runCommand("npx", ["wrangler", "whoami"], { cwd: WORKER_DIR, capture: true });
  if (whoami.status !== 0) {
    throw new Error(
      "Wrangler is not authenticated. Run `cd worker && npx wrangler login` first, then re-run `npm run setup`.",
    );
  }
  console.log("  Cloudflare account authenticated.");

  // Step 5: Write worker/wrangler.toml
  console.log(`\n[5/8] Writing ${WRANGLER_TOML_PATH}...`);
  fs.writeFileSync(WRANGLER_TOML_PATH, renderedToml, "utf8");
  console.log("  worker/wrangler.toml generated (gitignored).");

  // Step 6: Create R2 bucket (idempotent)
  console.log(`\n[6/8] Ensuring R2 bucket "${bucketName}" exists...`);
  const r2Res = runCommand("npx", ["wrangler", "r2", "bucket", "create", bucketName], {
    cwd: WORKER_DIR,
    capture: true,
  });
  if (r2Res.status === 0) {
    console.log(`  Created R2 bucket "${bucketName}".`);
  } else {
    const combined = `${r2Res.stdout || ""}\n${r2Res.stderr || ""}`;
    if (/already exists|10004|BucketAlreadyOwnedByYou/i.test(combined)) {
      console.log(`  R2 bucket "${bucketName}" already exists, continuing.`);
    } else {
      throw new Error(`Failed to create R2 bucket "${bucketName}":\n${combined.trim()}`);
    }
  }

  // Step 7: Generate token, set Worker secret via stdin, write local config (0600)
  console.log("\n[7/8] Generating API_TOKEN and configuring Worker secret + local config...");
  const apiToken = crypto.randomBytes(32).toString("hex");
  const secretRes = runCommand("npx", ["wrangler", "secret", "put", "API_TOKEN"], {
    cwd: WORKER_DIR,
    input: `${apiToken}\n`,
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (secretRes.status !== 0) {
    throw new Error("Failed to set Worker secret API_TOKEN via `wrangler secret put`.");
  }

  if (passcode) {
    const passcodeRes = runCommand("npx", ["wrangler", "secret", "put", "ANON_PASSCODE"], {
      cwd: WORKER_DIR,
      input: `${passcode}\n`,
      stdio: ["pipe", "inherit", "inherit"],
    });
    if (passcodeRes.status !== 0) {
      throw new Error("Failed to set Worker secret ANON_PASSCODE via `wrangler secret put`.");
    }
    console.log("  ANON_PASSCODE secret uploaded to Cloudflare Worker (not printed or written to wrangler.toml).");
  }

  fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
  const configJson = `${JSON.stringify({ url: serviceUrl, token: apiToken }, null, 2)}\n`;
  fs.writeFileSync(configPath, configJson, { encoding: "utf8", mode: 0o600 });
  fs.chmodSync(configPath, 0o600);
  console.log(`  Secret saved to Cloudflare Worker and ${configPath} (mode 0600). Token not printed.`);

  // Step 8: Deploy Worker & Static Assets
  console.log("\n[8/8] Deploying Cloudflare Worker & Static Assets...");
  const deployRes = runCommand("npx", ["wrangler", "deploy"], { cwd: WORKER_DIR });
  if (deployRes.status !== 0) {
    throw new Error("Worker deployment failed.");
  }

  // Finalizing local tooling
  console.log("\nFinalizing local tooling...");
  if (installCli) {
    fs.chmodSync(CLI_ENTRY_PATH, 0o755);
    fs.mkdirSync(localBinDir, { recursive: true });
    try {
      fs.lstatSync(cliSymlinkPath);
      fs.unlinkSync(cliSymlinkPath);
    } catch {
      // Does not exist yet
    }
    fs.symlinkSync(CLI_ENTRY_PATH, cliSymlinkPath);
    console.log(`  Installed CLI symlink: ${cliSymlinkPath} -> ${CLI_ENTRY_PATH}`);
    const pathEntries = (process.env.PATH || "").split(path.delimiter);
    if (!pathEntries.includes(localBinDir)) {
      console.log(`  Note: add ${localBinDir} to your PATH to invoke \`edgedrop\` directly.`);
    }
  } else {
    console.log("  Skipped CLI symlink installation.");
  }

  if (installSkill) {
    if (!fs.existsSync(SKILL_SRC_PATH)) {
      throw new Error(`Skill template not found: ${SKILL_SRC_PATH}`);
    }
    fs.mkdirSync(skillDestDir, { recursive: true });
    fs.copyFileSync(SKILL_SRC_PATH, skillDestPath);
    console.log(`  Installed Agent Skill: ${skillDestPath}`);
  } else {
    console.log("  Skipped Agent Skill installation.");
  }

  console.log("\n=== Setup Complete! ===");
  console.log(`Service URL : ${serviceUrl}`);
  console.log(`Health check: ${serviceUrl}/health`);
  console.log(`Public stats: ${serviceUrl}/api/stats`);
  console.log(`Local config: ${configPath}`);
  console.log("\nTry publishing the built-in example:");
  console.log('  edgedrop ./examples/hello.html --slug hello --title "Hello EdgeDrop"');
  console.log("\nRemote MCP configuration (replace <YOUR_API_TOKEN> from your local config file):");
  console.log(
    JSON.stringify(
      {
        mcpServers: {
          edgedrop: {
            type: "http",
            url: `${serviceUrl}/mcp`,
            headers: {
              Authorization: "Bearer <YOUR_API_TOKEN>",
            },
          },
        },
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(`\nSetup failed: ${err.message}`);
  process.exit(1);
});
