/**
 * Class-general deterministic assertion helpers covering Finding Classes A, B, C, F.
 */
import { sleep } from "./config.mjs";

/* -------------------------------------------------------------------------- */
/* Class A1 & A5: Horizontal overflow + element/grid blowout                  */
/* -------------------------------------------------------------------------- */

export async function collectOverflowMetrics(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const docOverflow = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0) - vw;

    const isHorizClippedByAncestor = (el) => {
      let p = el.parentElement;
      while (p && p !== document.body && p !== document.documentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX === "auto" || cs.overflowX === "scroll" || cs.overflowX === "hidden" || cs.overflowX === "clip") {
          return true;
        }
        p = p.parentElement;
      }
      return false;
    };

    const viewportOffenders = [];
    const clippedBlowouts = [];

    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
      if (el.closest('[aria-hidden="true"]') || el.closest(".sr-only") || el.classList.contains("sr-only")) continue;
      const tag = el.tagName.toLowerCase();
      if (["path", "line", "circle", "polyline", "polygon", "g", "defs"].includes(tag) || (tag === "rect" && el.closest("svg"))) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;

      // 1. Elements physically extending past viewport without a scrollable/clipping parent
      if ((r.right > vw + 1.5 || r.left < -1.5) && cs.position !== "fixed") {
        if (!isHorizClippedByAncestor(el)) {
          viewportOffenders.push({
            tag,
            cls: String(el.className || "").slice(0, 60),
            left: Math.round(r.left),
            right: Math.round(r.right),
            w: Math.round(r.width),
            text: (el.innerText || "").trim().slice(0, 48),
          });
        }
      }

      // 2. A5: Element/card/grid blowout hidden by overflow:hidden without intentional ellipsis
      // Only flag leaf/text-bearing boxes or cards whose scrollWidth exceeds clientWidth by > 4px
      // when overflowX is hidden/clip and textOverflow is NOT ellipsis.
      const overflowHidden = cs.overflowX === "hidden" || cs.overflowX === "clip";
      const intentionalEllipsis = cs.textOverflow === "ellipsis" && (cs.whiteSpace === "nowrap" || cs.webkitLineClamp !== "none");
      if (overflowHidden && !intentionalEllipsis && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 4) {
        // Ignore pure decorative/animated/SVG/carousel containers or inputs
        if (tag === "svg" || tag === "input" || tag === "textarea" || tag === "select") continue;
        // Ignore containers whose only overflow comes from a descendant with intentional ellipsis or scroll
        const hasVisibleTextOverflow = (() => {
          const text = (el.innerText || "").trim();
          if (text.length < 12) return false;
          // Check if direct/child element pushes wider than this hidden box
          const children = [...el.children];
          if (children.length === 0) return true;
          return children.some((ch) => {
            const ccs = getComputedStyle(ch);
            if (ccs.position === "absolute" || ccs.position === "fixed") return false;
            if (ccs.textOverflow === "ellipsis") return false;
            const cr = ch.getBoundingClientRect();
            return cr.right > r.right + 4 || ch.scrollWidth > r.width + 4;
          });
        })();
        if (hasVisibleTextOverflow) {
          clippedBlowouts.push({
            tag,
            cls: String(el.className || "").slice(0, 60),
            clientW: Math.round(el.clientWidth),
            scrollW: Math.round(el.scrollWidth),
            excess: Math.round(el.scrollWidth - el.clientWidth),
            text: (el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 56),
          });
        }
      }
    }

    if (docOverflow > 1 && viewportOffenders.length === 0) {
      for (const el of document.querySelectorAll("body *")) {
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
        if (el.closest(".sr-only") || el.classList.contains("sr-only")) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.right > vw + 1.5 || el.scrollWidth > vw + 1.5) {
          viewportOffenders.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className || "").slice(0, 60),
            left: Math.round(r.left),
            right: Math.round(r.right),
            w: Math.round(r.width),
            scrollW: Math.round(el.scrollWidth),
            text: (el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 48),
          });
          if (viewportOffenders.length >= 8) break;
        }
      }
    }

    return {
      vw,
      vh,
      docOverflow: Math.round(docOverflow * 10) / 10,
      viewportOffenders: viewportOffenders.slice(0, 8),
      clippedBlowouts: clippedBlowouts.slice(0, 8),
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Class A6: Crushed / mid-word-broken text (e.g. vertical 1-letter stacks)   */
/* -------------------------------------------------------------------------- */

/**
 * Detects normal human words (2..18 letters inside non-whitespace tokens <= 20 chars)
 * broken mid-word onto multiple vertical lines (e.g. `U / n / i / q / u / e` or
 * `Kee / p All / Wor / ds` caused by flex siblings starving a text column with
 * `overflow-wrap: anywhere` or `word-break: break-all`), as well as multi-word
 * labels squeezed into ultra-narrow vertical columns (< 2.2em wide, > 3.5em tall).
 *
 * Intentionally skips unbroken stress tokens > 20 chars (e.g. TOKEN_50, PACK_CAT_58,
 * ROOM_NAME_60) where wrapping mid-token is the expected overflow defense.
 */
export async function collectCrushedTextMetrics(page, rootSel = "body") {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) || document.body;
    const midWordBreaks = [];
    const narrowSqueezes = [];
    const seenKeys = new Set();

    const isElementVisible = (el) => {
      if (!el || el.nodeType !== 1) return false;
      if (el.closest('[aria-hidden="true"]') || el.closest(".sr-only") || el.classList.contains("sr-only")) {
        return false;
      }
      const tag = el.tagName.toLowerCase();
      if (
        tag === "script" ||
        tag === "style" ||
        tag === "noscript" ||
        tag === "svg" ||
        el.closest("svg")
      ) {
        return false;
      }
      if (typeof el.checkVisibility === "function") {
        if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      }
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) {
        return false;
      }
      if (/^(vertical|sideways)/i.test(cs.writingMode || "")) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      return true;
    };

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const raw = node.nodeValue;
      if (!raw || !/[A-Za-z]{2}/.test(raw)) continue;
      const parentEl = node.parentElement;
      if (!isElementVisible(parentEl)) continue;

      const cs = getComputedStyle(parentEl);
      const parentRect = parentEl.getBoundingClientRect();
      const fontSize = parseFloat(cs.fontSize) || 14;

      // Scan each contiguous non-whitespace token
      const tokenRe = /\S+/g;
      let tokMatch;
      while ((tokMatch = tokenRe.exec(raw)) !== null) {
        const tok = tokMatch[0];
        // Skip very long unbroken stress tokens / URLs / paths
        if (tok.length > 20 || tok.includes("://") || tok.includes("/")) continue;
        // Check pure alphabetic words (2..18 chars) inside this token so hyphenated words
        // break legitimately at `-` without false positives.
        const wordRe = /[A-Za-z]{2,18}/g;
        let wMatch;
        while ((wMatch = wordRe.exec(tok)) !== null) {
          const word = wMatch[0];
          const start = tokMatch.index + wMatch.index;
          const end = start + word.length;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, end);
          const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
          if (rects.length < 2) continue;

          // Group rects into distinct vertical lines
          const lines = [];
          for (const r of rects) {
            const tol = Math.max(4, r.height * 0.45);
            const existing = lines.find((line) => Math.abs(line.top - r.top) <= tol);
            if (!existing) {
              lines.push({ top: r.top, height: r.height });
            }
          }
          if (lines.length >= 2) {
            const fullText = (parentEl.innerText || raw).replace(/\s+/g, " ").trim().slice(0, 64);
            const key = `${word}:${Math.round(parentRect.left)}:${Math.round(parentRect.top)}:${fullText.slice(0, 24)}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              midWordBreaks.push({
                word,
                lines: lines.length,
                boxW: Math.round(parentRect.width),
                boxH: Math.round(parentRect.height),
                fontSize: Math.round(fontSize),
                tag: parentEl.tagName.toLowerCase(),
                cls: String(parentEl.className || "").slice(0, 50),
                text: fullText,
              });
            }
          }
        }
      }
      if (midWordBreaks.length >= 10) break;
    }

    // Secondary guard: multi-word visible containers crushed into a < 2.2em-wide noodle
    for (const el of root.querySelectorAll("div, span, p, h1, h2, h3, h4, h5, h6, button, a, label")) {
      if (narrowSqueezes.length >= 8) break;
      if (!isElementVisible(el)) continue;
      if (el.children.length > 2) continue;
      const text = (el.innerText || "").replace(/\s+/g, " ").trim();
      if (text.length < 6 || !/\s/.test(text)) continue;
      const cs = getComputedStyle(el);
      const fontSize = parseFloat(cs.fontSize) || 14;
      if (fontSize < 10) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.width < fontSize * 2.2 && r.height > fontSize * 3.5) {
        narrowSqueezes.push({
          tag: el.tagName.toLowerCase(),
          boxW: Math.round(r.width),
          boxH: Math.round(r.height),
          fontSize: Math.round(fontSize),
          cls: String(el.className || "").slice(0, 50),
          text: text.slice(0, 64),
        });
      }
    }

    return {
      midWordBreaks: midWordBreaks.slice(0, 10),
      narrowSqueezes: narrowSqueezes.slice(0, 8),
    };
  }, rootSel);
}

export async function assertNoCrushedText(
  page,
  report,
  label,
  { rootSel = "body", severity = "P2" } = {},
) {
  const m = await collectCrushedTextMetrics(page, rootSel);
  const ok = m.midWordBreaks.length === 0 && m.narrowSqueezes.length === 0;
  report.check(
    severity,
    "A6",
    `${label}: no crushed / mid-word-broken text`,
    ok,
    ok
      ? "clean"
      : `midWordBreaks=${JSON.stringify(m.midWordBreaks.slice(0, 4))} narrowSqueezes=${JSON.stringify(m.narrowSqueezes.slice(0, 3))}`,
    ok ? undefined : m,
  );
  return m;
}

export async function assertNoOverflow(
  page,
  report,
  label,
  { checkBlowouts = true, blowoutSeverity = "P2", checkCrushedText = true } = {},
) {
  const m = await collectOverflowMetrics(page);
  const okDoc = m.docOverflow <= 1;
  report.check(
    "P2",
    "A1",
    `${label}: horizontal doc overflow <= 1px @${m.vw}px`,
    okDoc,
    `overflow=${m.docOverflow}px offenders=${JSON.stringify(m.viewportOffenders.slice(0, 3))}`,
    okDoc ? undefined : m,
  );
  if (m.viewportOffenders.length > 0 && okDoc) {
    report.finding(
      "P2",
      "A1",
      `${label}: visible elements extend past viewport edge`,
      `count=${m.viewportOffenders.length}`,
      m.viewportOffenders.slice(0, 5),
    );
  }
  if (checkBlowouts) {
    report.check(
      blowoutSeverity,
      "A5",
      `${label}: no unellipsized card/grid horizontal blowout`,
      m.clippedBlowouts.length === 0,
      `blowouts=${JSON.stringify(m.clippedBlowouts.slice(0, 3))}`,
      m.clippedBlowouts.length > 0 ? m.clippedBlowouts.slice(0, 5) : undefined,
    );
  }
  if (checkCrushedText) {
    await assertNoCrushedText(page, report, label);
  }
  return m;
}

/* -------------------------------------------------------------------------- */
/* Class A2: CTA above fold, unblocked, no pairwise overlap                   */
/* -------------------------------------------------------------------------- */

export async function collectCtaAndOverlapMetrics(page, rootSel = "body") {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) || document.body;
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") return false;
      if (el.getAttribute("aria-hidden") === "true" || el.closest('[aria-hidden="true"]')) return false;
      return true;
    };

    const isFloating = (el) => {
      let p = el;
      while (p && p !== document.body) {
        const pcs = getComputedStyle(p);
        if (pcs.position === "fixed" || pcs.position === "sticky") return true;
        p = p.parentElement;
      }
      return false;
    };

    const interactive = [...root.querySelectorAll("button, a[href], [role=switch], [role=tab]")].filter((el) => {
      if (!isVisible(el)) return false;
      if (el.getAttribute("tabindex") === "-1") return false;
      if (el.getAttribute("aria-label") === "Close dialog") return false;
      return true;
    });

    // Pairwise overlap among non-floating controls
    const nonFloating = interactive.filter((el) => !isFloating(el));
    const overlaps = [];
    for (let i = 0; i < nonFloating.length; i += 1) {
      for (let j = i + 1; j < nonFloating.length; j += 1) {
        const a = nonFloating[i];
        const b = nonFloating[j];
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (ox > 3 && oy > 3) {
          overlaps.push({
            a: (a.innerText || a.getAttribute("aria-label") || "").trim().slice(0, 28),
            b: (b.innerText || b.getAttribute("aria-label") || "").trim().slice(0, 28),
            ox: Math.round(ox),
            oy: Math.round(oy),
          });
        }
      }
    }

    // Blocked controls in viewport after scroll-into-view check
    const blocked = [];
    for (const el of interactive) {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      const cx = Math.min(window.innerWidth - 1, Math.max(1, r.left + r.width / 2));
      const cy = Math.min(window.innerHeight - 1, Math.max(1, r.top + Math.min(r.height / 2, window.innerHeight - r.top - 1)));
      const top = document.elementFromPoint(cx, cy);
      if (!top) continue;
      if (top === el || el.contains(top) || top.contains(el)) continue;
      // Re-test after scrolling into center if not floating
      if (!isFloating(el)) {
        el.scrollIntoView({ block: "center", inline: "nearest" });
        const r2 = el.getBoundingClientRect();
        const cx2 = Math.min(window.innerWidth - 1, Math.max(1, r2.left + r2.width / 2));
        const cy2 = Math.min(window.innerHeight - 1, Math.max(1, r2.top + Math.min(r2.height / 2, window.innerHeight - r2.top - 1)));
        const top2 = document.elementFromPoint(cx2, cy2);
        if (top2 === el || el.contains(top2) || (top2 && top2.contains(el))) continue;
        blocked.push({
          text: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 32),
          cover: top2 ? `${top2.tagName}.${String(top2.className || "").slice(0, 40)}` : "none",
          y: Math.round(r2.top),
        });
      } else {
        blocked.push({
          text: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 32),
          cover: `${top.tagName}.${String(top.className || "").slice(0, 40)}`,
          y: Math.round(r.top),
        });
      }
    }

    return {
      overlaps: overlaps.slice(0, 10),
      blocked: blocked.slice(0, 10),
      vh: window.innerHeight,
    };
  }, rootSel);
}

export async function assertCtaAboveFold(page, report, label, { ctaRegex = null, rootSel = "body", foldSeverity = "P2", allowFoldSlackPx = 2 } = {}) {
  const m = await collectCtaAndOverlapMetrics(page, rootSel);
  report.check(
    "P2",
    "A2",
    `${label}: no pairwise overlapping interactive controls`,
    m.overlaps.length === 0,
    JSON.stringify(m.overlaps.slice(0, 4)),
    m.overlaps.length ? m.overlaps : undefined,
  );
  report.check(
    "P2",
    "A2",
    `${label}: no blocked interactive controls`,
    m.blocked.length === 0,
    JSON.stringify(m.blocked.slice(0, 4)),
    m.blocked.length ? m.blocked : undefined,
  );

  if (ctaRegex) {
    const pattern = ctaRegex instanceof RegExp ? ctaRegex.source : String(ctaRegex);
    const flags = ctaRegex instanceof RegExp ? ctaRegex.flags : "i";
    const info = await page.evaluate(
      ({ pattern, flags, rootSel }) => {
        const re = new RegExp(pattern, flags);
        const root = document.querySelector(rootSel) || document.body;
        const matches = [...root.querySelectorAll("button, a[href]")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (r.width <= 0 || r.height <= 0) return false;
            if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") return false;
            return re.test((el.innerText || el.getAttribute("aria-label") || "").trim());
          })
          .map((el) => {
            const r = el.getBoundingClientRect();
            const cx = Math.min(window.innerWidth - 1, Math.max(1, r.left + r.width / 2));
            const cy = Math.min(window.innerHeight - 1, Math.max(1, r.top + r.height / 2));
            const top = document.elementFromPoint(cx, cy);
            const covered = r.bottom <= window.innerHeight && r.top >= 0
              ? !(top === el || el.contains(top) || (top && top.contains(el)))
              : false;
            return {
              text: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 36),
              top: Math.round(r.top),
              bottom: Math.round(r.bottom),
              h: Math.round(r.height),
              vh: window.innerHeight,
              belowBy: Math.round(r.bottom - window.innerHeight),
              covered,
            };
          });
        return matches;
      },
      { pattern, flags, rootSel },
    );
    if (info.length === 0) {
      report.note(`${label}: no CTA matched /${pattern}/`);
    } else {
      const worst = info.reduce((a, b) => (b.bottom > a.bottom ? b : a), info[0]);
      const ok = info.every((c) => c.bottom <= c.vh + allowFoldSlackPx && c.top >= -2 && !c.covered);
      report.check(
        foldSeverity,
        "A2",
        `${label}: primary CTA above fold & unblocked`,
        ok,
        JSON.stringify(worst),
        ok ? undefined : info,
      );
    }
  }

  return m;
}

/* -------------------------------------------------------------------------- */
/* Class A3: Touch target >= 40px after animations settle                     */
/* -------------------------------------------------------------------------- */

export async function assertTouchTargets(page, report, label, { waitMs = 380, rootSel = "body", minPx = 39.5 } = {}) {
  if (waitMs > 0) await page.waitForTimeout(waitMs);
  const small = await page.evaluate(
    ({ sel, minPx }) => {
      const root = document.querySelector(sel) || document.body;
      const out = [];
      for (const el of root.querySelectorAll("button, a[href], [role=button], [role=switch], [role=tab], input:not([type=hidden]), select, textarea")) {
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
        if (el.closest(".sr-only") || el.closest('[aria-hidden="true"]')) continue;
        if (el.disabled) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.width < minPx || r.height < minPx) {
          out.push({
            tag: el.tagName.toLowerCase(),
            text: (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.id || "").trim().slice(0, 38),
            w: Math.round(r.width * 10) / 10,
            h: Math.round(r.height * 10) / 10,
            cls: String(el.className || "").slice(0, 50),
          });
        }
      }
      return out.slice(0, 20);
    },
    { sel: rootSel, minPx },
  );
  report.check(
    "P2",
    "A3",
    `${label}: all interactive touch targets >= 40px`,
    small.length === 0,
    small.length ? JSON.stringify(small.slice(0, 5)) : "all >= 40px",
    small.length ? small : undefined,
  );
  return small;
}

/* -------------------------------------------------------------------------- */
/* Class A4 & F1: TV Stage 1280x800 fit + no room code duplication            */
/* -------------------------------------------------------------------------- */

export async function assertTvFits(page, report, label, { roomCode = null, allowInnerScroll = false, maxDocHeight = 805 } = {}) {
  const m = await page.evaluate(
    ({ roomCode }) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const docOverflowX = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0) - vw;
      const docHeight = document.documentElement.scrollHeight;

      // Check leaf text nodes inside main stage area for clipping below vh or past overflow-hidden ancestors
      const clippedLeafTexts = [];
      const innerScrolledContainers = [];
      const header = document.querySelector("header");
      const headerRect = header ? header.getBoundingClientRect() : { bottom: 0 };

      for (const el of document.querySelectorAll("main *, section *, div")) {
        const cs = getComputedStyle(el);
        const cls = String(el.className || "");
        // Ignore Tailwind's `overflow-x-hidden` shell wrapper whose computed overflowY becomes `auto` per CSS spec
        const explicitYScroll =
          /\b(overflow-y-auto|overflow-y-scroll|npat-scroll)\b/.test(cls) ||
          el.style.overflowY === "auto" ||
          el.style.overflowY === "scroll";
        if (explicitYScroll && (cs.overflowY === "auto" || cs.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 8) {
          innerScrolledContainers.push({
            cls: cls.slice(0, 50),
            clientH: Math.round(el.clientHeight),
            scrollH: Math.round(el.scrollHeight),
          });
        }
      }

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const txt = (node.nodeValue || "").trim();
        if (txt.length < 2) continue;
        const el = node.parentElement;
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
        if (el.closest('[aria-hidden="true"]')) continue;

        // Skip text inside intentionally scrollable containers (tracked separately)
        let inScroller = false;
        let clippedByHidden = false;
        let p = el.parentElement;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;

        while (p && p !== document.body) {
          const pcs = getComputedStyle(p);
          if ((pcs.overflowY === "auto" || pcs.overflowY === "scroll") && p.scrollHeight > p.clientHeight + 4) {
            inScroller = true;
            break;
          }
          if (pcs.overflowY === "hidden" || pcs.overflowY === "clip") {
            const pr = p.getBoundingClientRect();
            if (r.bottom > pr.bottom + 4) {
              clippedByHidden = true;
            }
          }
          p = p.parentElement;
        }
        if (inScroller) continue;
        if (r.bottom > vh + 4 || r.right > vw + 4 || clippedByHidden) {
          clippedLeafTexts.push({
            text: txt.slice(0, 48),
            bottom: Math.round(r.bottom),
            right: Math.round(r.right),
            clippedByHidden,
          });
        }
      }

      // Check StageView does not duplicate room code below the top header bar during active game
      let duplicatedCodeInMain = false;
      if (roomCode) {
        const mainEl = document.querySelector("main");
        if (mainEl) {
          // Only flag if room code appears inside active game content (not lobby join card)
          const mainText = mainEl.innerText || "";
          const isLobby = /At the Table|Scan to join/i.test(mainText);
          if (!isLobby && mainText.includes(roomCode)) {
            duplicatedCodeInMain = true;
          }
        }
      }

      return {
        vw,
        vh,
        docOverflowX: Math.round(docOverflowX * 10) / 10,
        docHeight: Math.round(docHeight),
        headerBottom: Math.round(headerRect.bottom),
        clippedLeafTexts: clippedLeafTexts.slice(0, 8),
        innerScrolledContainers: innerScrolledContainers.slice(0, 5),
        duplicatedCodeInMain,
      };
    },
    { roomCode },
  );

  report.check(
    "P2",
    "A4",
    `${label}: TV horizontal overflow <= 1px @1280x800`,
    m.docOverflowX <= 1,
    `overflowX=${m.docOverflowX}px`,
    m.docOverflowX > 1 ? m : undefined,
  );
  report.check(
    "P2",
    "A4",
    `${label}: TV document height <= ${maxDocHeight}px`,
    m.docHeight <= maxDocHeight,
    `docHeight=${m.docHeight}px (vh=${m.vh}px)`,
    m.docHeight > maxDocHeight ? m : undefined,
  );
  report.check(
    "P2",
    "A4",
    `${label}: TV no leaf text clipped outside 1280x800`,
    m.clippedLeafTexts.length === 0,
    JSON.stringify(m.clippedLeafTexts.slice(0, 3)),
    m.clippedLeafTexts.length ? m.clippedLeafTexts : undefined,
  );
  await assertNoCrushedText(page, report, label);
  if (m.innerScrolledContainers.length > 0 && !allowInnerScroll) {
    report.finding(
      "P3",
      "A4",
      `${label}: TV uses internal scroll container`,
      JSON.stringify(m.innerScrolledContainers.slice(0, 2)),
    );
  }
  if (roomCode) {
    report.check(
      "P2",
      "F1",
      `${label}: TV in-game StageView does not duplicate room code`,
      !m.duplicatedCodeInMain,
      `roomCode=${roomCode}`,
    );
  }
  return m;
}

/* -------------------------------------------------------------------------- */
/* Class B1: Secret-safe projection scanner                                   */
/* -------------------------------------------------------------------------- */

/**
 * Scans every WS frame from `fromIndex` onward (for a given viewer) against
 * forbidden keys, forbidden substrings, and custom predicate checks.
 */
export function assertNoSecretLeak(client, { fromIndex = 0, phases = null, forbiddenKeys = [], forbiddenSubstrings = [], customCheck = null }, report, label) {
  const frames = client.rawFrames.slice(fromIndex).filter((f) => {
    const m = f.msg;
    if (m.type !== "game:update" && m.type !== "room:snapshot") return false;
    const view = m.type === "game:update" ? m.view : m.activeGame?.view;
    if (!view) return false;
    if (phases && !phases.includes(view.phase)) return false;
    return true;
  });

  const violations = [];
  for (let i = 0; i < frames.length; i += 1) {
    const { raw, msg } = frames[i];
    const view = msg.type === "game:update" ? msg.view : msg.activeGame.view;

    for (const key of forbiddenKeys) {
      if (raw.includes(`"${key}":`) && !raw.includes(`"${key}":null`) && !raw.includes(`"${key}":[]`)) {
        violations.push(`frame#${i}(${view.phase}): non-null key "${key}"`);
      }
    }
    for (const sub of forbiddenSubstrings) {
      if (!sub || String(sub).length < 2) continue;
      const escaped = JSON.stringify(String(sub)).slice(1, -1);
      if (raw.includes(escaped)) {
        violations.push(`frame#${i}(${view.phase}): leaked secret substring "${String(sub).slice(0, 24)}"`);
      }
    }
    if (customCheck) {
      const extra = customCheck(view, raw, i);
      if (Array.isArray(extra)) violations.push(...extra);
      else if (typeof extra === "string" && extra) violations.push(extra);
    }
  }

  report.check(
    "P1",
    "B1",
    `${label} (${frames.length} WS frames audited)`,
    frames.length > 0 && violations.length === 0,
    frames.length === 0 ? "0 matching frames captured" : violations.slice(0, 4).join(" | "),
    violations.length ? violations.slice(0, 8) : undefined,
  );
  return { frameCount: frames.length, violations };
}

/* -------------------------------------------------------------------------- */
/* Class C3: Pause contract rejection helper                                  */
/* -------------------------------------------------------------------------- */

export async function assertPauseRejects(client, actions, getStateSnapshot, report, label) {
  for (const { name, action } of actions) {
    const before = JSON.stringify(getStateSnapshot());
    const err = await client.actExpectError(action, 3500);
    await sleep(120);
    const after = JSON.stringify(getStateSnapshot());
    report.check(
      "P2",
      "C3",
      `${label}: ${name} rejected while paused`,
      err !== null && before === after,
      err ? `err=${err.code}:${err.message}` : `no error returned (stateChanged=${before !== after})`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Class C1: Rapid double-tap & coordinate-drift helper                       */
/* -------------------------------------------------------------------------- */

export async function assertDoubleTapAdvancesOnce(
  page,
  locator,
  { getSnapshot, isSingleAdvance, driftPx = 10, gapMs = 45, settleMs = 400 },
  report,
  label,
) {
  const box = await locator.boundingBox();
  if (!box) {
    report.finding("P2", "C1", `${label}: target control missing for double-tap test`, "boundingBox null");
    return { ok: false };
  }
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const before = getSnapshot();

  // Rapid double-tap with optional coordinate drift on 2nd tap
  await page.mouse.click(cx, cy);
  await sleep(gapMs);
  await page.mouse.click(cx + driftPx, cy + Math.round(driftPx / 2));
  await sleep(settleMs);

  const after = getSnapshot();
  const ok = isSingleAdvance(before, after);
  report.check(
    "P2",
    "C1",
    `${label} (gap=${gapMs}ms, drift=${driftPx}px)`,
    ok,
    `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`,
    ok ? undefined : { before, after, cx, cy, driftPx },
  );
  return { ok, before, after };
}


/* -------------------------------------------------------------------------- */
/* P0-class regression auditors (generic across games/forms/actions)          */
/* -------------------------------------------------------------------------- */

/**
 * P0A class: primary form controls must actually be wired.
 * Inspects every visible <form> with a text input and flags a primary/submit-looking
 * button that is type="button" with no click/pointer handler (dead mobile tap target).
 */
export async function assertFormActionControls(page, report, label) {
  const forms = await page.evaluate(() => {
    const isVisible = (el) => {
      if (!el || !(el instanceof HTMLElement)) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden";
    };
    const reactProps = (el) => {
      for (const k of Object.keys(el)) {
        if (k.startsWith("__reactProps$")) return el[k];
      }
      return null;
    };
    return [...document.querySelectorAll("form")]
      .filter(isVisible)
      .map((form, fi) => {
        const inputs = [...form.querySelectorAll("input, textarea")].filter((el) => {
          if (!isVisible(el) || el.disabled || el.readOnly) return false;
          const type = (el.getAttribute("type") || "text").toLowerCase();
          return ["text", "search", "email", "tel", "url", "password"].includes(type);
        });
        const buttons = [...form.querySelectorAll("button")]
          .filter(isVisible)
          .map((b, bi) => {
            const props = reactProps(b);
            const text = (b.innerText || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 80);
            return {
              bi,
              type: (b.getAttribute("type") || "submit").toLowerCase(),
              disabled: Boolean(b.disabled),
              text,
              className: String(b.className || "").slice(0, 140),
              hasHandler: Boolean(props && (props.onClick || props.onPointerDown || props.onMouseDown || props.onPointerUp)),
            };
          });
        return { fi, hasTextInput: inputs.length > 0, buttons };
      });
  });

  const problems = [];
  for (const form of forms) {
    if (!form.hasTextInput) continue;
    for (const btn of form.buttons) {
      // Static wiring audit includes disabled-until-filled primary buttons: a dead
      // type="button" without a handler stays dead once the input enables it.
      const looksPrimary =
        /primary|submit|cta/i.test(btn.className) ||
        /\b(lock in|submit|save|join|create|start|continue|send|confirm|answer)\b/i.test(btn.text);
      const looksSecondary = /\b(cancel|clear|reset|back|close|remove|delete|skip)\b/i.test(btn.text);
      if (looksPrimary && !looksSecondary && btn.type !== "submit" && !btn.hasHandler) {
        problems.push(btn);
      }
    }
  }
  report.check(
    "P1",
    "P0A",
    `${label}: form controls are wired (no inert primary buttons inside forms)`,
    problems.length === 0,
    problems.length ? JSON.stringify(problems.slice(0, 3)) : `formsWithTextInput=${forms.filter((f) => f.hasTextInput).length}`,
    problems.length ? problems.slice(0, 3) : undefined,
  );
  return { formCount: forms.length, problems };
}

/**
 * P0A runtime class: a real pointer tap on the primary button of a text-input form
 * must fire native form submit (catches type="button" dead buttons / keyboard-only Enter).
 */
export async function probePrimaryFormSubmit(
  page,
  report,
  label,
  { fillText = "QA probe answer", buttonRegex = /submit|lock in|answer|send|continue/i, afterClick = null } = {},
) {
  await page.evaluate(() => {
    window.__qaSubmitEvents = 0;
    if (!window.__qaSubmitHandler) {
      window.__qaSubmitHandler = () => {
        window.__qaSubmitEvents = Number(window.__qaSubmitEvents || 0) + 1;
      };
    }
    // Re-add the same handler reference; duplicate addEventListener calls with the
    // same function are ignored, and re-adding recovers if document.open/setContent
    // cleared document-level listeners in a re-used browser page.
    document.addEventListener("submit", window.__qaSubmitHandler, true);
  });
  const form = page.locator("form").filter({
    has: page.locator('input:not([type="hidden"]):not([disabled]), textarea:not([disabled])'),
  }).first();
  const visible = await form.isVisible().catch(() => false);
  if (!visible) {
    report.finding("P1", "P0A", `${label}: text-input form present for pointer submit probe`, "No visible form with enabled text input found");
    return { ok: false, submitCount: 0 };
  }
  const input = form.locator('input:not([type="hidden"]):not([disabled]), textarea:not([disabled])').first();
  await input.fill(fillText).catch(() => {});
  const button = form.locator("button").filter({ hasText: buttonRegex }).first();
  const btnCount = await button.count();
  if (btnCount !== 1 || !(await button.isVisible().catch(() => false))) {
    report.finding("P1", "P0A", `${label}: primary form submit button visible`, `matchingButtons=${btnCount}`);
    return { ok: false, submitCount: 0 };
  }
  const enabled = await button.isEnabled().catch(() => false);
  if (!enabled) {
    report.finding("P1", "P0A", `${label}: primary form submit button enabled after filling text input`, "button remained disabled");
    return { ok: false, submitCount: 0 };
  }
  await button.click();
  await sleep(260);
  const submitCount = await page.evaluate(() => Number(window.__qaSubmitEvents || 0));
  let afterOk = true;
  let afterDetail = "";
  if (typeof afterClick === "function") {
    const res = await afterClick();
    if (typeof res === "object" && res !== null) {
      afterOk = Boolean(res.ok);
      afterDetail = res.detail || "";
    } else {
      afterOk = Boolean(res);
    }
  }
  const ok = submitCount > 0 && afterOk;
  report.check(
    "P1",
    "P0A",
    `${label}: pointer tap on primary form button submits the form`,
    ok,
    `submitEvents=${submitCount}${afterDetail ? ` ${afterDetail}` : ""}`,
  );
  return { ok, submitCount };
}

/**
 * P0C class: alternate-mode copy lexicon must be absent from every captured surface
 * (setup, intro, phone, moderator, TV, etc.) after stripping documented brand chrome.
 */
export function assertModeCopyLexiconClean(surfaces, { regex, strip = (t) => t, report, ruleId = "P0C", label }) {
  const failures = [];
  for (const { name, text } of surfaces) {
    const cleaned = strip(String(text || ""));
    const m = cleaned.match(regex);
    if (m) failures.push({ surface: name, match: m[0], snippet: cleaned.replace(/\s+/g, " ").slice(0, 140) });
  }
  report.check(
    "P2",
    ruleId,
    `${label}: prohibited lexicon absent across all surfaces (${surfaces.length} captured)`,
    failures.length === 0,
    failures.length ? JSON.stringify(failures.slice(0, 4)) : "clean",
    failures.length ? failures.slice(0, 4) : undefined,
  );
  return failures;
}

/**
 * P0D class: when competing players < game minPlayers, the finished-game victory
 * actions must not expose a plain enabled Rematch that errors; they must offer a
 * role-switch recovery or disabled state with an inline reason.
 */
export async function assertRematchMinPlayerGate(page, report, label, { minPlayers, competingCount }) {
  if (competingCount >= minPlayers) {
    report.pass("P0D", `${label}: rematch gate not applicable (competing=${competingCount} >= min=${minPlayers})`);
    return { applicable: false };
  }
  const info = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("button")].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const find = (re) => buttons.filter((b) => re.test((b.innerText || "").replace(/\s+/g, " ").trim()));
    const body = document.body.innerText || "";
    return {
      rematch: find(/^(Rematch|Play Again)!?$/i).map((b) => ({ disabled: b.disabled, text: b.innerText })),
      switchBtn: find(/Switch to Playing/i).map((b) => ({ disabled: b.disabled, text: b.innerText })),
      reason: /needs at least .* competing|in play right now/i.test(body),
      errorToast: /NOT_ENOUGH_PLAYERS|needs at least .* competing/i.test(body),
    };
  });
  const enabledPlainRematch = info.rematch.some((b) => !b.disabled);
  report.check(
    "P2",
    "P0D",
    `${label}: no enabled plain Rematch/Play Again when competing=${competingCount} < minPlayers=${minPlayers}`,
    !enabledPlainRematch,
    JSON.stringify(info),
  );
  const hasEnabledSwitch = info.switchBtn.some((b) => !b.disabled);
  const hasDisabledRematchWithReason =
    info.rematch.length > 0 && info.rematch.every((b) => b.disabled) && info.reason;
  const recoveryOk = hasEnabledSwitch || hasDisabledRematchWithReason;
  report.check(
    "P2",
    "P0D",
    `${label}: insufficient-player victory screen offers role-switch recovery or clear disabled reason`,
    recoveryOk,
    JSON.stringify(info),
  );
  return { applicable: true, ...info };
}

/**
 * P0B class: secret reveal gate must be armed — secret values absent from DOM,
 * a reveal/peek control available, and any ready/ack action disabled until reveal.
 */
export async function assertSecretGateLocked(
  page,
  report,
  label,
  { secretMarkers = [], revealRegex = /reveal|peek/i, readyRegex = /ready|ack/i } = {},
) {
  const info = await page.evaluate(
    ({ revealSrc, readySrc }) => {
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden";
      };
      const revealRe = new RegExp(revealSrc, "i");
      const readyRe = new RegExp(readySrc, "i");
      const buttons = [...document.querySelectorAll("button")].filter(visible).map((b) => ({
        text: (b.innerText || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim(),
        disabled: Boolean(b.disabled),
      }));
      return {
        bodyText: document.body.innerText || "",
        revealButtons: buttons.filter((b) => revealRe.test(b.text) && !b.disabled),
        enabledReadyButtons: buttons.filter((b) => readyRe.test(b.text) && !b.disabled),
        readyButtons: buttons.filter((b) => readyRe.test(b.text)),
      };
    },
    { revealSrc: revealRegex.source, readySrc: readyRegex.source },
  );
  const markerList = secretMarkers.filter(Boolean).map(String);
  report.check(
    "P1",
    "P0B",
    `${label}: secret markers available for gate audit`,
    markerList.length > 0,
    `markers=${JSON.stringify(markerList)}`,
  );
  const leaked = markerList.filter((s) => info.bodyText.includes(s));
  report.check(
    "P1",
    "P0B",
    `${label}: secret values hidden from DOM while gate is armed`,
    markerList.length > 0 && leaked.length === 0,
    leaked.length
      ? `visible secret markers=${JSON.stringify(leaked)}`
      : markerList.length === 0
        ? "no secret markers supplied"
        : "hidden",
  );
  report.check(
    "P1",
    "P0B",
    `${label}: reveal/peek control available while gate is armed`,
    info.revealButtons.length > 0,
    `revealButtons=${info.revealButtons.length}`,
  );
  report.check(
    "P1",
    "P0B",
    `${label}: ready/ack action disabled or absent until fresh reveal`,
    info.enabledReadyButtons.length === 0,
    `enabledReady=${info.enabledReadyButtons.length} readyButtons=${info.readyButtons.length}`,
  );
  return { ...info, leaked };
}

/* ========================================================================== */
/* Class E5: Generic UI Copy & Design-System Hygiene                          */
/* ========================================================================== */

/**
 * Audits any live rendered screen for cross-cutting UI copy & standards bugs:
 *   - Broken interpolation / runtime leaks (`undefined`, `NaN`, `[object Object]`, `Invalid Date`)
 *   - Deprecated / stale UI terminology (`Subcategory`/`Subcategories`, leftover `Gaggle` branding)
 *   - Raw pictographic emoji icons (project standard requires lucide-react SVGs)
 *   - Uppercase timer unit badges (`20S` instead of `20s`, either literal or via `text-transform: uppercase`)
 */
export async function assertUiHygiene(
  page,
  report,
  label,
  { rootSel = "body", allowTerms = [] } = {},
) {
  const info = await page.evaluate(
    ({ rootSel }) => {
      const root = document.querySelector(rootSel) || document.body;
      const rawText = (root.innerText || "").replace(/https?:\/\/\S+/gi, " ");

      const runtimeMatches = [];
      const runtimeRe = /\b(undefined|NaN|Invalid Date)\b|\[object Object\]/g;
      let m;
      while ((m = runtimeRe.exec(rawText)) !== null) {
        runtimeMatches.push({
          match: m[0],
          snippet: rawText.slice(Math.max(0, m.index - 24), m.index + m[0].length + 24).replace(/\s+/g, " ").trim(),
        });
        if (runtimeMatches.length >= 5) break;
      }

      const staleMatches = [];
      const staleRe = /\b(subcategor(?:y|ies)|gaggle)\b/gi;
      while ((m = staleRe.exec(rawText)) !== null) {
        staleMatches.push({
          match: m[0],
          snippet: rawText.slice(Math.max(0, m.index - 24), m.index + m[0].length + 24).replace(/\s+/g, " ").trim(),
        });
        if (staleMatches.length >= 5) break;
      }

      const emojiMatches = [];
      const emojiRe = /\p{Emoji_Presentation}/gu;
      while ((m = emojiRe.exec(rawText)) !== null) {
        emojiMatches.push({
          match: m[0],
          snippet: rawText.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20).replace(/\s+/g, " ").trim(),
        });
        if (emojiMatches.length >= 5) break;
      }

      const uppercaseTimers = [];
      const isVisible = (el) => {
        if (!el) return false;
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const txt = (node.nodeValue || "").trim();
        if (!txt || txt.length > 10) continue;
        const parent = node.parentElement;
        if (!parent || !isVisible(parent)) continue;
        const tag = parent.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "INPUT" || tag === "TEXTAREA") continue;
        const literalUpper = /^\d{1,3}\s*S$/.test(txt);
        const cssUpper = /^\d{1,3}\s*s$/.test(txt) && getComputedStyle(parent).textTransform === "uppercase";
        if (literalUpper || cssUpper) {
          uppercaseTimers.push({ text: txt, viaCss: cssUpper, tag: tag.toLowerCase() });
          if (uppercaseTimers.length >= 5) break;
        }
      }

      return { runtimeMatches, staleMatches, emojiMatches, uppercaseTimers };
    },
    { rootSel },
  );

  const allowedSet = new Set(allowTerms.map((t) => String(t).toLowerCase()));
  const filteredStale = info.staleMatches.filter((h) => !allowedSet.has(h.match.toLowerCase()));

  report.check(
    "P1",
    "E5",
    `${label}: no broken interpolation or runtime leaks (undefined/NaN/[object Object])`,
    info.runtimeMatches.length === 0,
    info.runtimeMatches.length ? JSON.stringify(info.runtimeMatches) : "clean",
  );
  report.check(
    "P2",
    "E5",
    `${label}: no deprecated UI terminology (Subcategory/Gaggle), raw emoji icons, or uppercase timer units`,
    filteredStale.length === 0 && info.emojiMatches.length === 0 && info.uppercaseTimers.length === 0,
    JSON.stringify({
      stale: filteredStale,
      emoji: info.emojiMatches,
      uppercaseTimers: info.uppercaseTimers,
    }),
  );
  return info;
}
