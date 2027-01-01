import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

/* -------------------------------------------------------------------------- */
/* Identifiers & device tokens                                                */
/* -------------------------------------------------------------------------- */

export function generateId(): string {
  return randomUUID();
}

/** 32 random bytes, base64url encoded (safe for query strings). */
export function generateDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashDeviceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/* -------------------------------------------------------------------------- */
/* PIN hashing (scrypt)                                                       */
/* -------------------------------------------------------------------------- */

const PIN_SALT_BYTES = 16;
const PIN_KEY_BYTES = 32;

export function hashPin(pin: string): string {
  const salt = randomBytes(PIN_SALT_BYTES).toString("hex");
  const hash = scryptSync(pin, salt, PIN_KEY_BYTES).toString("hex");
  return `${salt}:${hash}`;
}

function scryptAsync(pin: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(pin, salt, keylen, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/** Non-blocking PIN hash (scrypt on the libuv threadpool). */
export async function hashPinAsync(pin: string): Promise<string> {
  const salt = randomBytes(PIN_SALT_BYTES).toString("hex");
  const hash = (await scryptAsync(pin, salt, PIN_KEY_BYTES)).toString("hex");
  return `${salt}:${hash}`;
}

const HEX_PATTERN = /^[0-9a-fA-F]+$/;

/** Parse a stored PIN hash hex segment strictly; null when malformed or empty. */
function parsePinHashHex(hashHex: string): Buffer | null {
  if (hashHex.length === 0 || hashHex.length % 2 !== 0 || !HEX_PATTERN.test(hashHex)) {
    return null;
  }
  let expected: Buffer;
  try {
    expected = Buffer.from(hashHex, "hex");
  } catch {
    return null;
  }
  if (expected.length === 0) {
    return null;
  }
  return expected;
}

/** Non-blocking PIN verification compatible with `hashPin` output. */
export async function verifyPinAsync(pin: string, stored: string): Promise<boolean> {
  const separator = stored.indexOf(":");
  if (separator <= 0) {
    return false;
  }
  const salt = stored.slice(0, separator);
  const expected = parsePinHashHex(stored.slice(separator + 1));
  if (!expected) {
    return false;
  }

  let actual: Buffer;
  try {
    actual = await scryptAsync(pin, salt, expected.length);
  } catch {
    return false;
  }
  if (actual.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(actual, expected);
}

export function verifyPin(pin: string, stored: string): boolean {
  const separator = stored.indexOf(":");
  if (separator <= 0) {
    return false;
  }
  const salt = stored.slice(0, separator);
  const expected = parsePinHashHex(stored.slice(separator + 1));
  if (!expected) {
    return false;
  }

  let actual: Buffer;
  try {
    actual = scryptSync(pin, salt, expected.length);
  } catch {
    return false;
  }
  if (actual.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(actual, expected);
}

/* -------------------------------------------------------------------------- */
/* Signed club profile tokens (HMAC-SHA256)                                   */
/* -------------------------------------------------------------------------- */

interface ProfileTokenPayload {
  sub: string;
  iat: number;
}

function signPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signProfileToken(profileId: string, secret: string): string {
  const payload: ProfileTokenPayload = { sub: profileId, iat: Date.now() };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

export function verifyProfileToken(token: string, secret: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, signature] = parts;
  if (!encoded || !signature) {
    return null;
  }

  const expected = Buffer.from(signPayload(encoded, secret), "utf8");
  let provided: Buffer;
  try {
    provided = Buffer.from(signature, "utf8");
  } catch {
    return null;
  }
  if (expected.length !== provided.length) {
    return null;
  }
  if (!timingSafeEqual(expected, provided)) {
    return null;
  }

  try {
    const decoded = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(decoded);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as { sub?: unknown }).sub === "string" &&
      (parsed as { sub: string }).sub.length > 0
    ) {
      return (parsed as { sub: string }).sub;
    }
    return null;
  } catch {
    return null;
  }
}
