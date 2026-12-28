/**
 * Pure Web Crypto API implementation for Cloudflare Workers Free Plan.
 *
 * Uses PBKDF2-SHA256 (100,000 iterations) via native BoringSSL `crypto.subtle`
 * so PIN hashing completes in ~1-2ms CPU (well under the 10ms Free Plan cap).
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    const byte = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) return null;
    out[i] = byte;
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

/* -------------------------------------------------------------------------- */
/* Identifiers & device tokens                                                */
/* -------------------------------------------------------------------------- */

export function generateId(): string {
  return crypto.randomUUID();
}

export function generateDeviceToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  return bytesToBase64Url(buf);
}

export async function hashDeviceToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return bytesToHex(new Uint8Array(digest));
}

/* -------------------------------------------------------------------------- */
/* PIN hashing (PBKDF2-SHA256 via Web Crypto)                                 */
/* -------------------------------------------------------------------------- */

const PBKDF2_ITERATIONS = 100_000;
const PIN_SALT_BYTES = 16;
const PIN_KEY_BITS = 256;

export async function hashPinAsync(pin: string): Promise<string> {
  const salt = new Uint8Array(PIN_SALT_BYTES);
  crypto.getRandomValues(salt);

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    PIN_KEY_BITS,
  );

  return `pbkdf2:${PBKDF2_ITERATIONS}:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPinAsync(pin: string, stored: string): Promise<boolean> {
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") {
    return false;
  }
  const iterations = Number.parseInt(parts[1] ?? "", 10);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 500_000) {
    return false;
  }
  const salt = hexToBytes(parts[2] ?? "");
  const expected = hexToBytes(parts[3] ?? "");
  if (!salt || !expected) return false;

  try {
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      encoder.encode(pin),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const derived = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt,
        iterations,
      },
      keyMaterial,
      expected.length * 8,
    );
    return constantTimeEqual(new Uint8Array(derived), expected);
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Signed club profile tokens (HMAC-SHA256)                                   */
/* -------------------------------------------------------------------------- */

const TOKEN_VERSION = "v1";

async function hmacSign(data: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return new Uint8Array(sig);
}

export async function signProfileToken(profileId: string, secret: string): Promise<string> {
  const payload = bytesToBase64Url(encoder.encode(`${TOKEN_VERSION}:${profileId}`));
  const sig = bytesToBase64Url(await hmacSign(payload, secret));
  return `${payload}.${sig}`;
}

export async function verifyProfileToken(token: string, secret: string): Promise<string | null> {
  if (!token || typeof token !== "string") return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;

  const payload = token.slice(0, dot);
  const providedSig = base64UrlToBytes(token.slice(dot + 1));
  if (!providedSig) return null;

  const expectedSig = await hmacSign(payload, secret);
  if (!constantTimeEqual(providedSig, expectedSig)) return null;

  const decodedBytes = base64UrlToBytes(payload);
  if (!decodedBytes) return null;
  const decoded = decoder.decode(decodedBytes);
  const prefix = `${TOKEN_VERSION}:`;
  if (!decoded.startsWith(prefix)) return null;
  const profileId = decoded.slice(prefix.length);
  return profileId.length > 0 ? profileId : null;
}
