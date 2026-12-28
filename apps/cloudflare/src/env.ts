export interface Env {
  DB: D1Database;
  ROOMS: DurableObjectNamespace;
  TV_PAIRING: DurableObjectNamespace;
  ASSETS?: Fetcher;
  GAGGLE_SECRET?: string;
  GM_CLAIM_GRACE_MS?: string;
}

export const DEFAULT_DEV_SECRET = "raucous-dev-secret-change-me";

export function getSigningSecret(env: Env): string {
  const s = env.GAGGLE_SECRET?.trim();
  return s && s.length > 0 ? s : DEFAULT_DEV_SECRET;
}
