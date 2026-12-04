const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

async function sha256Bytes(input: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return new Uint8Array(digest);
}

export async function sha256Hex(input: string): Promise<string> {
  return toHex(await sha256Bytes(input));
}

export async function timingSafeEqualString(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = a.length ^ b.length;
  for (let i = 0; i < hashA.length; i++) {
    diff |= hashA[i] ^ hashB[i];
  }
  return diff === 0;
}

export function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export function generateEditToken(): string {
  return `ede_${randomHex(32)}`;
}

export function generateSessionSecret(): string {
  return randomHex(32);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const digest = await sha256Hex(`${salt}:${password}`);
  return `sha256:${salt}:${digest}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "sha256") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  const actualHex = await sha256Hex(`${salt}:${password}`);
  return timingSafeEqualString(actualHex, expectedHex);
}

export async function hashEditToken(token: string): Promise<string> {
  return hashPassword(token);
}

export async function verifyEditToken(token: string, storedHash: string): Promise<boolean> {
  return verifyPassword(token, storedHash);
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return toHex(new Uint8Array(sig));
}

export async function signUnlockCookie(
  signingSecret: string,
  slug: string,
  passwordHash: string,
  ttlSeconds = 7 * 24 * 3600,
): Promise<{ value: string; maxAge: number }> {
  const safeTtl = Math.max(60, Math.floor(ttlSeconds));
  const exp = Math.floor(Date.now() / 1000) + safeTtl;
  const payload = `edgedrop-cookie:v1|${slug}|${passwordHash}|${exp}`;
  const sig = await hmacSha256Hex(signingSecret, payload);
  return {
    value: `v1.${exp}.${sig}`,
    maxAge: safeTtl,
  };
}

export async function verifyUnlockCookie(
  signingSecret: string,
  slug: string,
  passwordHash: string,
  cookieValue: string,
): Promise<boolean> {
  const parts = cookieValue.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    return false;
  }
  const exp = Number.parseInt(parts[1], 10);
  const sig = parts[2];
  if (!Number.isFinite(exp) || !sig || exp <= Math.floor(Date.now() / 1000)) {
    return false;
  }
  const payload = `edgedrop-cookie:v1|${slug}|${passwordHash}|${exp}`;
  const expectedSig = await hmacSha256Hex(signingSecret, payload);
  return timingSafeEqualString(sig, expectedSig);
}
