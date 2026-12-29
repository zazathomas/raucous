/**
 * Finding/check accumulator and JSON + Markdown report generator.
 *
 * Severity semantics:
 *  - P1: Blocker / secret leak / authority bypass / 5xx / crash
 *  - P2: Functional bug, layout overflow >1px, blocked CTA, touch target <40px,
 *        TV clip, double-tap skip, pause bypass, wrong edition/zero-alcohol copy
 *  - P3: Minor polish, known documented product/copy tradeoffs, reachable internal scroll
 */
import fs from "node:fs";
import path from "node:path";

export class SuiteReporter {
  constructor(suiteName, description = "") {
    this.suiteName = suiteName;
    this.description = description;
    this.startedAt = Date.now();
    this.checks = [];
    this.findings = [];
    this.skips = [];
    this.notes = [];
    this.meta = {};
  }

  pass(ruleId, name, detail = "") {
    this.checks.push({ status: "pass", ruleId, name, detail });
    return true;
  }

  finding(severity, ruleId, name, detail = "", evidence = undefined) {
    const sev = severity.toUpperCase();
    const entry = {
      severity: sev,
      ruleId,
      name,
      detail: typeof detail === "string" ? detail : JSON.stringify(detail),
      ...(evidence !== undefined ? { evidence } : {}),
    };
    this.findings.push(entry);
    this.checks.push({ status: sev === "P3" ? "p3" : "fail", ruleId, name, severity: sev, detail: entry.detail });
    const tag = sev === "P3" ? "P3  " : `FAIL[${sev}]`;
    console.log(`  ${tag} [${this.suiteName}:${ruleId}] ${name}${entry.detail ? " :: " + entry.detail.slice(0, 220) : ""}`);
    return false;
  }

  /**
   * Convenience helper: record pass when condition is true, otherwise record finding at severity.
   */
  check(severity, ruleId, name, condition, detail = "", evidence = undefined) {
    if (condition) return this.pass(ruleId, name, typeof detail === "string" ? detail : "");
    return this.finding(severity, ruleId, name, detail, evidence);
  }

  skip(ruleId, name, reason) {
    this.skips.push({ ruleId, name, reason });
    console.log(`  SKIP [${this.suiteName}:${ruleId}] ${name} — ${reason}`);
  }

  note(text) {
    this.notes.push(text);
  }

  finish() {
    const durationMs = Date.now() - this.startedAt;
    const p1 = this.findings.filter((f) => f.severity === "P1").length;
    const p2 = this.findings.filter((f) => f.severity === "P2").length;
    const p3 = this.findings.filter((f) => f.severity === "P3").length;
    const passed = this.checks.filter((c) => c.status === "pass").length;
    const failed = p1 + p2;
    return {
      suite: this.suiteName,
      description: this.description,
      durationMs,
      counts: {
        total: this.checks.length,
        passed,
        failed,
        p1,
        p2,
        p3,
        skipped: this.skips.length,
      },
      status: failed > 0 ? "FAIL" : "PASS",
      findings: this.findings,
      skips: this.skips,
      notes: this.notes,
      meta: this.meta,
    };
  }
}

export function formatMarkdownReport(runResult) {
  const lines = [];
  lines.push("# Raucous Deterministic QA Scan Report");
  lines.push("");
  lines.push(`- **Timestamp:** ${runResult.timestamp}`);
  lines.push(`- **Target:** \`${runResult.baseUrl}\``);
  lines.push(`- **Health:** \`${JSON.stringify(runResult.health)}\``);
  lines.push(`- **Duration:** ${(runResult.durationMs / 1000).toFixed(1)}s`);
  lines.push(`- **Overall Result:** **${runResult.exitCode === 0 ? "PASS" : "FAIL"}** (exit code ${runResult.exitCode})`);
  lines.push(`- **Totals:** Checks=${runResult.totals.total}, Passed=${runResult.totals.passed}, P1=${runResult.totals.p1}, P2=${runResult.totals.p2}, P3=${runResult.totals.p3}, Skipped=${runResult.totals.skipped}`);
  lines.push("");
  lines.push("## Suite Summary");
  lines.push("");
  lines.push("| Suite | Status | Checks | Passed | P1 | P2 | P3 | Skipped | Time |");
  lines.push("|---|---|---:|---:|---:|---:|---:|---:|---:|");
  for (const s of runResult.suites) {
    lines.push(
      `| \`${s.suite}\` | **${s.status}** | ${s.counts.total} | ${s.counts.passed} | ${s.counts.p1} | ${s.counts.p2} | ${s.counts.p3} | ${s.counts.skipped} | ${(s.durationMs / 1000).toFixed(1)}s |`,
    );
  }
  lines.push("");

  if (Array.isArray(runResult.coverage) && runResult.coverage.length > 0) {
    lines.push("## Game Coverage Matrix");
    lines.push("");
    lines.push("Every game discovered live from `GET /api/games`. **Tier-1 generic** runs automatically for every registered game; deep suites require a per-game adapter in `qa-scans/games/<id>.mjs` (or legacy inline coverage for the original 10). Missing deep coverage is also a P2 `COV` finding.");
    lines.push("");
    lines.push("| Game | Adapter | Tier-1 generic | layout | secrets | guards | copy |");
    lines.push("|---|---|---|---|---|---|---|");
    for (const row of runResult.coverage) {
      const mark = (v) => (v ? "covered" : "**MISSING**");
      lines.push(
        `| \`${row.id}\` | ${row.adapter ? "yes" : "**MISSING**"} | ${mark(row.generic)} | ${mark(row.suites?.layout)} | ${mark(row.suites?.secrets)} | ${mark(row.suites?.guards)} | ${mark(row.suites?.copy)} |`,
      );
    }
    lines.push("");
  }

  const blocking = runResult.suites.flatMap((s) =>
    s.findings.filter((f) => f.severity === "P1" || f.severity === "P2").map((f) => ({ suite: s.suite, ...f })),
  );
  const p3s = runResult.suites.flatMap((s) =>
    s.findings.filter((f) => f.severity === "P3").map((f) => ({ suite: s.suite, ...f })),
  );

  lines.push("## P1 / P2 Findings (Blocking)");
  lines.push("");
  if (blocking.length === 0) {
    lines.push("None — 0 P1 and 0 P2 findings.");
  } else {
    for (const f of blocking) {
      lines.push(`- **[${f.severity}] \`${f.suite}:${f.ruleId}\` ${f.name}** — ${f.detail}`);
      if (f.evidence !== undefined) {
        lines.push(`  - Evidence: \`${JSON.stringify(f.evidence).slice(0, 400)}\``);
      }
    }
  }
  lines.push("");

  lines.push("## P3 Findings (Non-Blocking / Informational)");
  lines.push("");
  if (p3s.length === 0) {
    lines.push("None.");
  } else {
    for (const f of p3s) {
      lines.push(`- **[P3] \`${f.suite}:${f.ruleId}\` ${f.name}** — ${f.detail}`);
    }
  }
  lines.push("");

  const allSkips = runResult.suites.flatMap((s) => s.skips.map((k) => ({ suite: s.suite, ...k })));
  if (allSkips.length > 0) {
    lines.push("## Skipped / Coverage Gaps");
    lines.push("");
    for (const k of allSkips) {
      lines.push(`- \`${k.suite}:${k.ruleId}\` ${k.name} — ${k.reason}`);
    }
    lines.push("");
  }

  const allNotes = runResult.suites.flatMap((s) => (s.notes || []).map((n) => `[${s.suite}] ${n}`));
  if (allNotes.length > 0) {
    lines.push("## Coverage Notes");
    lines.push("");
    for (const n of allNotes) {
      lines.push(`- ${n}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function writeReports(reportsDir, runResult) {
  fs.mkdirSync(reportsDir, { recursive: true });
  const jsonPath = path.join(reportsDir, "latest.json");
  const mdPath = path.join(reportsDir, "latest.md");
  fs.writeFileSync(jsonPath, JSON.stringify(runResult, null, 2) + "\n", "utf8");
  fs.writeFileSync(mdPath, formatMarkdownReport(runResult), "utf8");
  return { jsonPath, mdPath };
}
