#!/usr/bin/env node
/**
 * Raucous Deterministic QA Scan Runner (LLM-free, Playwright + raw WebSocket)
 *
 * Usage:
 *   node qa-scans/run-all.mjs                          # run all suites against BASE_URL (default http://127.0.0.1:3001)
 *   node qa-scans/run-all.mjs --list                   # list suites & rule IDs
 *   node qa-scans/run-all.mjs --suite secrets          # run a single suite
 *   node qa-scans/run-all.mjs --suite layout,shell     # run comma-separated suites
 *   BASE_URL=http://127.0.0.1:3001 node qa-scans/run-all.mjs --timeout-ms 240000
 *
 * Exit codes:
 *   0 — Zero P1/P2 findings (P3 informational findings allowed)
 *   1 — One or more P1/P2 findings, or a suite crashed/timed out
 *   2 — Invalid CLI arguments or target server unreachable / unhealthy
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { BASE_URL } from "./lib/config.mjs";
import { checkHealth } from "./lib/api.mjs";
import { discoverGames, loadAdapters, computeCoverage } from "./lib/registry.mjs";
import { writeReports } from "./lib/report.mjs";

import * as genericSuite from "./suites/generic.mjs";
import * as layoutSuite from "./suites/layout.mjs";
import * as secretsSuite from "./suites/secrets.mjs";
import * as guardsSuite from "./suites/guards.mjs";
import * as regressionsSuite from "./suites/regressions.mjs";
import * as copySuite from "./suites/copy.mjs";
import * as shellSuite from "./suites/shell.mjs";
import * as resilienceSuite from "./suites/resilience.mjs";

const ALL_SUITES = [genericSuite, secretsSuite, shellSuite, copySuite, guardsSuite, regressionsSuite, resilienceSuite, layoutSuite];
const SUITE_MAP = new Map(ALL_SUITES.map((s) => [s.META.name, s]));
const REPORTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "reports");

function parseArgs(argv) {
  const opts = {
    list: false,
    suites: [],
    timeoutMs: Number(process.env.QA_SUITE_TIMEOUT_MS || 240_000),
    noReport: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--list" || a === "-l") {
      opts.list = true;
    } else if (a === "--suite" || a === "-s") {
      const val = argv[i + 1];
      if (!val || val.startsWith("-")) {
        throw new Error("--suite requires a suite name");
      }
      i += 1;
      for (const part of val.split(",").map((s) => s.trim()).filter(Boolean)) {
        opts.suites.push(part);
      }
    } else if (a === "--timeout-ms") {
      const val = Number(argv[i + 1]);
      if (!Number.isFinite(val) || val < 5000) {
        throw new Error("--timeout-ms must be a number >= 5000");
      }
      i += 1;
      opts.timeoutMs = val;
    } else if (a === "--no-report") {
      opts.noReport = true;
    } else if (a === "--headed") {
      // handled in config.mjs
    } else if (a === "--help" || a === "-h") {
      console.log(
        [
          "Usage: node qa-scans/run-all.mjs [--list] [--suite <name[,name...]>] [--timeout-ms <ms>] [--headed] [--no-report]",
          `Env:   BASE_URL (default http://127.0.0.1:3001), HEADED=1, QA_SUITE_TIMEOUT_MS`,
        ].join("\n"),
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

async function runWithTimeout(suiteMod, timeoutMs) {
  const startedAt = Date.now();
  let timer = null;
  try {
    return await Promise.race([
      suiteMod.run(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Suite "${suiteMod.META.name}" timed out after ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
      }),
    ]);
  } catch (err) {
    return {
      suite: suiteMod.META.name,
      description: suiteMod.META.description,
      durationMs: Date.now() - startedAt,
      counts: { total: 1, passed: 0, failed: 1, p1: 1, p2: 0, p3: 0, skipped: 0 },
      status: "FAIL",
      findings: [
        {
          severity: "P1",
          ruleId: "RUNNER",
          name: `Suite "${suiteMod.META.name}" aborted with unhandled error`,
          detail: err && err.stack ? String(err.stack).split("\n").slice(0, 4).join(" | ") : String(err),
        },
      ],
      skips: [],
      notes: [],
      meta: {},
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[qa-scans] Argument error: ${err.message}`);
    process.exit(2);
  }

  if (opts.list) {
    console.log("Available Raucous deterministic QA scan suites:");
    for (const s of ALL_SUITES) {
      console.log(`  - ${s.META.name.padEnd(10)} [${s.META.rules.join(", ")}]  ${s.META.description}`);
    }
    process.exit(0);
  }

  const selected =
    opts.suites.length > 0
      ? opts.suites.map((name) => {
          const mod = SUITE_MAP.get(name);
          if (!mod) {
            console.error(`[qa-scans] Unknown suite "${name}". Available: ${[...SUITE_MAP.keys()].join(", ")}`);
            process.exit(2);
          }
          return mod;
        })
      : ALL_SUITES;

  console.log(`[qa-scans] Target: ${BASE_URL}`);
  let health;
  try {
    health = await checkHealth();
  } catch (err) {
    console.error(`[qa-scans] ${err.message}`);
    process.exit(2);
  }
  console.log(`[qa-scans] Health OK: ${JSON.stringify(health)}`);

  // Discover games live from GET /api/games and build the coverage matrix for every report.
  let coverage = null;
  let manifests = [];
  try {
    manifests = await discoverGames();
    const adapters = await loadAdapters();
    coverage = computeCoverage(manifests, adapters);
    console.log(`[qa-scans] Discovered ${manifests.length} games: ${manifests.map((m) => m.id).join(", ")}`);
  } catch (err) {
    console.error(`[qa-scans] Registry discovery failed: ${err.message}`);
    process.exit(2);
  }
  console.log(`[qa-scans] Running ${selected.length} suite(s): ${selected.map((s) => s.META.name).join(", ")}\n`);

  const runStartedAt = Date.now();
  const suiteResults = [];

  for (const mod of selected) {
    console.log(`=== SUITE: ${mod.META.name} ===`);
    const res = await runWithTimeout(mod, opts.timeoutMs);
    suiteResults.push(res);
    const c = res.counts;
    console.log(
      `--- ${res.suite}: ${res.status} | passed=${c.passed}/${c.total} P1=${c.p1} P2=${c.p2} P3=${c.p3} skipped=${c.skipped} (${(res.durationMs / 1000).toFixed(1)}s) ---\n`,
    );
  }

  const totals = suiteResults.reduce(
    (acc, s) => {
      acc.total += s.counts.total;
      acc.passed += s.counts.passed;
      acc.failed += s.counts.failed;
      acc.p1 += s.counts.p1;
      acc.p2 += s.counts.p2;
      acc.p3 += s.counts.p3;
      acc.skipped += s.counts.skipped;
      return acc;
    },
    { total: 0, passed: 0, failed: 0, p1: 0, p2: 0, p3: 0, skipped: 0 },
  );

  const exitCode = totals.p1 > 0 || totals.p2 > 0 ? 1 : 0;
  const runResult = {
    timestamp: new Date().toISOString(),
    baseUrl: BASE_URL,
    health,
    durationMs: Date.now() - runStartedAt,
    exitCode,
    totals,
    coverage,
    suites: suiteResults,
  };

  if (!opts.noReport) {
    const paths = writeReports(REPORTS_DIR, runResult);
    console.log(`[qa-scans] Reports written:\n  - ${paths.jsonPath}\n  - ${paths.mdPath}`);
  }

  console.log(
    `\n[qa-scans] OVERALL ${exitCode === 0 ? "PASS" : "FAIL"} in ${(runResult.durationMs / 1000).toFixed(1)}s — checks=${totals.total} passed=${totals.passed} P1=${totals.p1} P2=${totals.p2} P3=${totals.p3} skipped=${totals.skipped} (exit=${exitCode})`,
  );
  process.exit(exitCode);
}

main();
