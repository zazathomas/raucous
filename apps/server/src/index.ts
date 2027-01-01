import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createApp } from "./app.js";
import { createDefaultServerRegistry, DEFAULT_BUILTIN_PACKS } from "./registry.js";

function resolveSecret(dbPath: string): string {
  const fromEnv = process.env.RAUCOUS_SECRET?.trim() || process.env.GAGGLE_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (dbPath === ":memory:") return randomBytes(32).toString("hex");

  const dataDir = path.dirname(path.resolve(dbPath));
  const secretPath = path.join(dataDir, ".raucous-secret");
  const legacySecretPath = path.join(dataDir, ".gaggle-secret");
  try {
    if (existsSync(secretPath)) {
      const saved = readFileSync(secretPath, "utf8").trim();
      if (saved.length >= 32) return saved;
    }
    if (existsSync(legacySecretPath)) {
      const legacy = readFileSync(legacySecretPath, "utf8").trim();
      if (legacy.length >= 32) {
        try {
          mkdirSync(dataDir, { recursive: true });
          writeFileSync(secretPath, `${legacy}\n`, { mode: 0o600 });
        } catch {
          /* Keep using the legacy secret if migration write fails. */
        }
        return legacy;
      }
    }
    mkdirSync(dataDir, { recursive: true });
    const generated = randomBytes(32).toString("hex");
    writeFileSync(secretPath, `${generated}\n`, { mode: 0o600 });
    return generated;
  } catch (err) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Could not load or persist RAUCOUS_SECRET (data directory is not writable). Set the RAUCOUS_SECRET environment variable to a strong random value before starting in production.",
        { cause: err },
      );
    }
    // Never fall back to a public hardcoded secret; use a per-process random secret.
    return randomBytes(32).toString("hex");
  }
}

const port = Number.parseInt(process.env.PORT ?? "3001", 10) || 3001;
const host = process.env.HOST ?? "0.0.0.0";
const dbPath = process.env.DB_PATH ?? "./data/raucous.db";
const secret = resolveSecret(dbPath);
const defaultStaticDir = fileURLToPath(new URL("../../web/dist", import.meta.url));
const staticDir = process.env.STATIC_DIR ?? defaultStaticDir;

const registry = createDefaultServerRegistry();

const { app } = await createApp({
  dbPath,
  secret,
  registry,
  builtinPacks: DEFAULT_BUILTIN_PACKS,
  staticDir,
  logger: true,
});

let shuttingDown = false;
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, "Shutting down Raucous server");
  try {
    await app.close();
  } catch (err) {
    app.log.error(err, "Error while closing server");
  }
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err, "Failed to start Raucous server");
  process.exit(1);
}
