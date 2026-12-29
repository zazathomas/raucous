/**
 * Live game registry + per-game QA adapter loader.
 *
 * The set of games is discovered from the target server's `GET /api/games`,
 * never hardcoded. Deep QA adapters live in `qa-scans/games/<gameId>.mjs` and
 * default-export an object:
 *
 *   id: string                 // must match manifest id
 *   inlineCoverage?: string[]  // legacy suites covered inline by this repo's suites
 *   stressItems?: object[] | (ctx) => object[]   // worst-case fixture pack items
 *   layout?: async (ctx) => void   // deep live-phase/TV layout driver
 *   secrets?: async (ctx) => void  // hook for future games (not used by inline 10)
 *   guards?: async (ctx) => void   // hook for future games
 *   copy?: async (ctx) => void     // hook for future games
 *
 * A newly registered game without an adapter is reported as a P2 coverage gap
 * by the `generic` suite rather than silently skipped.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listGames } from "./api.mjs";

export const DEEP_SUITES = ["layout", "secrets", "guards", "copy"];

const QA_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ADAPTERS_DIR = path.join(QA_ROOT, "games");

export async function discoverGames() {
  const manifests = await listGames();
  if (!Array.isArray(manifests) || manifests.length === 0) {
    throw new Error("GET /api/games returned no game manifests");
  }
  const seen = new Set();
  for (const m of manifests) {
    if (!m || typeof m.id !== "string" || !m.id) throw new Error("Game manifest missing id");
    if (seen.has(m.id)) throw new Error(`Duplicate game id in registry: ${m.id}`);
    seen.add(m.id);
  }
  return manifests;
}

export async function loadAdapters() {
  const adapters = new Map();
  let files = [];
  try {
    files = (await fs.readdir(ADAPTERS_DIR)).filter((f) => f.endsWith(".mjs") && !f.startsWith("_"));
  } catch {
    files = [];
  }
  for (const file of files.sort()) {
    const mod = await import(path.join(ADAPTERS_DIR, file));
    const adapter = mod.default;
    if (!adapter || typeof adapter.id !== "string") {
      throw new Error(`Adapter ${file} must default-export an object with string id`);
    }
    if (adapters.has(adapter.id)) {
      throw new Error(`Duplicate QA adapter for game "${adapter.id}"`);
    }
    adapters.set(adapter.id, adapter);
  }
  return adapters;
}

export function adapterCoversSuite(adapter, suite) {
  if (!adapter) return false;
  if (typeof adapter[suite] === "function") return true;
  if (Array.isArray(adapter.inlineCoverage) && adapter.inlineCoverage.includes(suite)) return true;
  if (Array.isArray(adapter.suites) && adapter.suites.includes(suite)) return true;
  return false;
}

export function computeCoverage(manifests, adapters) {
  return manifests.map((m) => {
    const adapter = adapters.get(m.id) || null;
    const row = {
      id: m.id,
      name: m.name || m.id,
      discovered: true,
      adapter: Boolean(adapter),
      generic: true,
      suites: {},
    };
    for (const suite of DEEP_SUITES) row.suites[suite] = adapterCoversSuite(adapter, suite);
    row.covered = DEEP_SUITES.every((s) => row.suites[s]);
    return row;
  });
}

export function coverageGaps(rows) {
  const gaps = [];
  for (const row of rows) {
    if (!row.adapter) {
      gaps.push({ gameId: row.id, missing: ["adapter", ...DEEP_SUITES.filter((s) => !row.suites[s])] });
      continue;
    }
    const missing = DEEP_SUITES.filter((s) => !row.suites[s]);
    if (missing.length) gaps.push({ gameId: row.id, missing });
  }
  return gaps;
}
