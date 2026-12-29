#!/usr/bin/env node
/**
 * Self-hosted QA scan runner.
 *
 * Spawns the compiled Raucous server on a free local port with a fresh temporary
 * SQLite DB and the built PWA static directory, then runs qa-scans/run-all.mjs
 * against it and cleans everything up. This is the permanent CI / `pnpm test:qa`
 * entry point (also invoked by `pnpm test:e2e`), so the deterministic oracle
 * runs without needing a manually-started dev/QA server and never pollutes a
 * persistent database.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_ENTRY = path.join(ROOT, "apps", "server", "dist", "index.js");
const STATIC_DIR = path.join(ROOT, "apps", "web", "dist");
const RUN_ALL = path.join(ROOT, "qa-scans", "run-all.mjs");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 4911;
      srv.close(() => resolve(port));
    });
  });
}

function waitForHealth(baseUrl, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/health`);
        if (res.ok) {
          const body = await res.json();
          if (body && body.ok === true && typeof body.games === "number" && body.games >= 1) {
            resolve(body);
            return;
          }
        }
      } catch {
        /* retry */
      }
      if (Date.now() >= deadline) {
        reject(new Error(`Timed out waiting for ${baseUrl}/api/health`));
        return;
      }
      setTimeout(tick, 150);
    };
    tick();
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync(SERVER_ENTRY) || !fs.existsSync(STATIC_DIR)) {
  console.error("[qa-scan:self-host] Built artifacts not found (apps/server/dist/index.js and apps/web/dist). Run 'pnpm build' first.");
  process.exit(2);
}

const args = process.argv.slice(2);
const port = await getFreePort();
const baseUrl = `http://127.0.0.1:${port}`;
const dbPath = path.join(os.tmpdir(), `raucous-qa-scan-${process.pid}-${Date.now()}.db`);
const serverLogs = [];
let server = null;
let serverExited = false;
let cleaning = false;

function appendServerLog(chunk) {
  serverLogs.push(chunk.toString());
  if (serverLogs.length > 80) serverLogs.splice(0, serverLogs.length - 80);
}

async function cleanup() {
  if (cleaning) return;
  cleaning = true;
  try {
    if (server && !serverExited) {
      server.kill("SIGTERM");
      const deadline = Date.now() + 3000;
      while (!serverExited && Date.now() < deadline) await sleep(50);
      if (!serverExited) server.kill("SIGKILL");
    }
  } catch {
    /* ignore */
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.rmSync(dbPath + suffix, { force: true });
    } catch {
      /* ignore */
    }
  }
}

try {
  server = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DB_PATH: dbPath,
      STATIC_DIR,
      RAUCOUS_SECRET: "qa-scan-self-host-secret",
      NODE_ENV: "test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", appendServerLog);
  server.stderr.on("data", appendServerLog);
  server.on("exit", () => {
    serverExited = true;
  });
  server.on("error", appendServerLog);

  const health = await waitForHealth(baseUrl, 25_000);
  console.log(`[qa-scan:self-host] Hosted fresh server at ${baseUrl} — health ${JSON.stringify(health)}`);
} catch (err) {
  console.error(`[qa-scan:self-host] Failed to start hosted server: ${err.message}`);
  if (serverLogs.length) console.error(serverLogs.join("").split("\n").slice(-40).join("\n"));
  await cleanup();
  process.exit(2);
}

process.on("SIGINT", async () => {
  await cleanup();
  process.exit(130);
});
process.on("SIGTERM", async () => {
  await cleanup();
  process.exit(143);
});

const child = spawn(process.execPath, [RUN_ALL, ...args], {
  cwd: ROOT,
  env: { ...process.env, BASE_URL: baseUrl },
  stdio: "inherit",
});

child.on("error", async (err) => {
  console.error(`[qa-scan:self-host] Failed to launch scan runner: ${err.message}`);
  await cleanup();
  process.exit(2);
});

child.on("exit", async (code, signal) => {
  await cleanup();
  if (signal) {
    console.error(`[qa-scan:self-host] Scan runner terminated by ${signal}`);
    process.exit(1);
  }
  process.exit(code ?? 1);
});
