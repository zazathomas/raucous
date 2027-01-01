export interface Env {
  DB: D1Database;
  ROOMS: DurableObjectNamespace;
  TV_PAIRING: DurableObjectNamespace;
  ASSETS?: Fetcher;
  RAUCOUS_SECRET?: string;
  /** @deprecated Legacy name kept as a runtime fallback. */
  GAGGLE_SECRET?: string;
  /** Explicit opt-in for local dev/test isolates without a configured secret. */
  DEV_ALLOW_EPHEMERAL_SECRET?: string;
  GM_CLAIM_GRACE_MS?: string;
}

let ephemeralSecret: string | null = null;

function getEphemeralSecret(): string {
  if (!ephemeralSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    let hex = "";
    for (const byte of bytes) {
      hex += byte.toString(16).padStart(2, "0");
    }
    ephemeralSecret = hex;
  }
  return ephemeralSecret;
}

export function getSigningSecret(env: Env): string {
  const s = env.RAUCOUS_SECRET?.trim() || env.GAGGLE_SECRET?.trim();
  if (s && s.length > 0) return s;
  const allowEphemeral =
    env.DEV_ALLOW_EPHEMERAL_SECRET === "true" || env.DEV_ALLOW_EPHEMERAL_SECRET === "1";
  if (allowEphemeral) return getEphemeralSecret();
  throw new Error(
    "RAUCOUS_SECRET is not configured. Bind a strong random RAUCOUS_SECRET secret before deploying (or set DEV_ALLOW_EPHEMERAL_SECRET=true for local development only).",
  );
}
