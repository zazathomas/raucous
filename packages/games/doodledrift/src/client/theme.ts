/**
 * Doodle Drift visual language — Sketchbook Studio & Riso Zine.
 *
 * Two intentional worlds layered on top of the shared `--g-*` tokens:
 *   - Sunlit Clubhouse: warm sketchbook cream paper (#FFFDF7) with a delicate
 *     dot grid, Copic marker swatches, paper-taped polaroids, terracotta ink.
 *   - Riso Party Zine (`html[data-theme="riso"]`): bold 2px ink frames, hard
 *     offset drop shadows, halftone stamps, punchy comic speech bubbles.
 *
 * Riso overrides use higher specificity (`html[data-theme="riso"] .dd-*`) and
 * never slap `!important` onto interactive swatches or selected states, so
 * active rings stay crisp in both themes.
 */

import { useEffect } from "react";

export const DOODLEDRIFT_STYLE_ID = "raucous-doodledrift-theme";

export const FONT_STACK =
  'var(--g-font-body, var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif))';

export const DISPLAY_FONT_STACK =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", "Georgia", serif)';

export const PALETTE = {
  accent: "var(--dd-accent, #B83F20)",
  accentStrong: "var(--dd-accent-strong, #A9391D)",
  accentSoft:
    "var(--dd-accent-soft, color-mix(in srgb, #B83F20 12%, var(--g-card, #FFFFFF)))",
  accentBorder:
    "var(--dd-accent-border, color-mix(in srgb, #B83F20 42%, var(--g-border, #E3D9C8)))",
  paper: "var(--dd-paper, #FFFDF7)",
  paperLine: "var(--dd-paper-line, #E7DCC8)",
  card: "var(--dd-card, var(--g-card, #FFFFFF))",
  cardAlt: "var(--dd-card-alt, var(--g-card-alt, #F3ECDF))",
  ink: "var(--dd-ink, var(--g-ink, #1E1814))",
  muted: "var(--dd-muted, var(--g-muted, #6D6258))",
  border: "var(--dd-border, var(--g-border, #E3D9C8))",
  borderStrong: "var(--dd-border-strong, var(--g-border-strong, #D0C2AE))",
  terracotta: "var(--g-terracotta, #C94124)",
  terracottaSoft: "var(--g-terracotta-soft, #FCE9E3)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  rust: "var(--g-rust, #B5442A)",
  sage: "var(--g-sage, #287458)",
  sageSoft: "var(--g-sage-soft, #E3F2EC)",
  ochre: "var(--g-ochre, #885700)",
  ochreSoft: "var(--g-ochre-soft, #FFF4D6)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E4EDF9)",
  felt: "var(--g-felt, #1C1714)",
  feltCard: "var(--g-felt-card, #26201C)",
  feltBorder: "var(--g-felt-border, #3D332B)",
  feltText: "var(--g-felt-text, #F7F1E8)",
  feltMuted: "var(--g-felt-muted, #B8AEA3)",
} as const;

export const DOODLEDRIFT_CSS = `
:root {
  --dd-gold-soft: var(--g-ochre-soft, #FFF4D6);
  --dd-gold-ink: #8A6012;
}

.dd-shell,
.dd-stage-root,
.dd-svg-frame,
.dd-canvas-shell {
  --dd-accent: #B83F20;
  --dd-accent-strong: #A9391D;
  --dd-accent-soft: color-mix(in srgb, #B83F20 12%, var(--g-card, #FFFFFF));
  --dd-accent-border: color-mix(in srgb, #B83F20 42%, var(--g-border, #E3D9C8));
  --dd-paper: #FFFDF7;
  --dd-paper-line: #E7DCC8;
  --dd-card: var(--g-card, #FFFFFF);
  --dd-card-alt: var(--g-card-alt, #F3ECDF);
  --dd-ink: var(--g-ink, #1E1814);
  --dd-muted: var(--g-muted, #6D6258);
  --dd-border: var(--g-border, #E3D9C8);
  --dd-border-strong: var(--g-border-strong, #D0C2AE);
  --dd-focus: #B83F20;
  --dd-gold-soft: var(--g-ochre-soft, #FFF4D6);
  --dd-gold-ink: #8A6012;
  --dd-shadow-card: var(--g-card-shadow, 0 2px 0 rgba(30, 24, 20, 0.06), 0 8px 20px rgba(30, 24, 20, 0.05));
  --dd-shadow-btn: var(--g-btn-shadow, 0 3px 0 rgba(30, 24, 20, 0.16));
  --dd-shadow-btn-active: var(--g-btn-shadow-active, 0 1px 0 rgba(30, 24, 20, 0.14));
  --dd-radius-card: var(--g-radius-card, 20px);
  --dd-radius-btn: var(--g-radius-btn, 14px);
  --dd-radius-sm: 10px;
}

/* -------------------------------------------------------------------------- */
/* Riso Party Zine token swap (higher specificity, no !important)             */
/* -------------------------------------------------------------------------- */

html[data-theme="riso"] .dd-shell,
html[data-theme="riso"] .dd-stage-root,
html[data-theme="riso"] .dd-svg-frame,
html[data-theme="riso"] .dd-canvas-shell {
  --dd-accent: var(--g-terracotta, #D4380D);
  --dd-accent-strong: var(--g-rust, #C83A10);
  --dd-accent-soft: color-mix(in srgb, #D4380D 16%, var(--g-card, #FFFFFF));
  --dd-accent-border: var(--g-ink, #111111);
  --dd-paper: #FFFDF7;
  --dd-paper-line: #111111;
  --dd-card: var(--g-card, #FFFFFF);
  --dd-card-alt: var(--g-card-alt, #EFE8D6);
  --dd-ink: var(--g-ink, #111111);
  --dd-muted: var(--g-muted, #4A4640);
  --dd-border: var(--g-border, #111111);
  --dd-border-strong: var(--g-border-strong, #111111);
  --dd-focus: var(--g-cobalt, #234DF2);
  --dd-gold-soft: var(--g-ochre-soft, #FFF4B8);
  --dd-gold-ink: var(--g-ink, #111111);
  --dd-shadow-card: var(--g-card-shadow, 4px 4px 0 #111111);
  --dd-shadow-btn: var(--g-btn-shadow, 3px 3px 0 #111111);
  --dd-shadow-btn-active: var(--g-btn-shadow-active, 1px 1px 0 #111111);
  --dd-radius-card: var(--g-radius-card, 12px);
  --dd-radius-btn: var(--g-radius-btn, 10px);
  --dd-radius-sm: 8px;
}

/* -------------------------------------------------------------------------- */
/* Shell & layout primitives                                                  */
/* -------------------------------------------------------------------------- */

.dd-shell {
  font-family: ${FONT_STACK};
  color: var(--dd-ink);
  background: var(--g-cream, #FBF7EE);
  border-radius: var(--dd-radius-card);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow-x: hidden;
  box-sizing: border-box;
  overflow-wrap: anywhere;
  -webkit-font-smoothing: antialiased;
  -webkit-text-size-adjust: 100%;
}
.dd-shell *,
.dd-shell *::before,
.dd-shell *::after,
.dd-stage-root *,
.dd-stage-root *::before,
.dd-stage-root *::after,
.dd-svg-frame *,
.dd-svg-frame *::before,
.dd-svg-frame *::after,
.dd-canvas-shell *,
.dd-canvas-shell *::before,
.dd-canvas-shell *::after {
  box-sizing: border-box;
}

.dd-shell,
.dd-shell * {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.dd-tabular { font-variant-numeric: tabular-nums; }
.dd-display { font-family: ${DISPLAY_FONT_STACK}; }
.dd-wrap { min-width: 0; max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
.dd-grow { flex: 1 1 auto; min-width: 0; }
.dd-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  max-width: 100%;
}
.dd-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
}
.dd-spread {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
}

/* -------------------------------------------------------------------------- */
/* HUD                                                                        */
/* -------------------------------------------------------------------------- */

.dd-hud {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 10px;
  background: var(--dd-card);
  border: var(--g-border-w, 1px) solid var(--dd-border);
  border-radius: var(--dd-radius-btn);
  box-shadow: var(--dd-shadow-card);
  min-width: 0;
  max-width: 100%;
}
.dd-hud-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  max-width: 100%;
  min-height: 28px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--dd-card-alt);
  border: 1px solid var(--dd-border);
  color: var(--dd-muted);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.15;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.dd-hud-chip--accent {
  background: var(--dd-accent-soft);
  border-color: var(--dd-accent-border);
  color: var(--dd-accent-strong);
}
.dd-hud-timer {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: ${DISPLAY_FONT_STACK};
  font-size: 17px;
  font-weight: 800;
  line-height: 1;
  color: var(--dd-ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dd-hud-timer--urgent {
  color: var(--dd-accent-strong);
  animation: dd-urgent-pulse 1s ease-in-out infinite;
}

/* -------------------------------------------------------------------------- */
/* Cards                                                                      */
/* -------------------------------------------------------------------------- */

.dd-card {
  background: var(--dd-card);
  border: var(--g-border-w, 1px) solid var(--dd-border);
  border-radius: var(--dd-radius-card);
  box-shadow: var(--dd-shadow-card);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  min-width: 0;
  max-width: 100%;
}
.dd-card-title {
  font-family: ${DISPLAY_FONT_STACK};
  font-size: 17px;
  font-weight: 800;
  line-height: 1.2;
  color: var(--dd-ink);
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}
.dd-card-sub {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--dd-muted);
  min-width: 0;
  overflow-wrap: anywhere;
}
.dd-eyebrow {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--dd-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
}
.dd-eyebrow.dd-wrap {
  white-space: normal;
  flex-shrink: 1;
  max-width: 100%;
}

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

.dd-btn {
  appearance: none;
  -webkit-appearance: none;
  font-family: inherit;
  font-weight: 800;
  font-size: 14px;
  min-height: 44px;
  padding: 10px 14px;
  border-radius: var(--dd-radius-btn);
  border: var(--g-border-w, 1px) solid transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  cursor: pointer;
  box-shadow: var(--dd-shadow-btn);
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.12s ease,
    border-color 0.12s ease, color 0.12s ease;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  min-width: 0;
  text-align: center;
  line-height: 1.15;
}
.dd-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: var(--dd-shadow-btn-active);
}
.dd-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}
.dd-btn-primary {
  background: var(--dd-accent);
  color: #FFFFFF;
  border-color: var(--dd-accent-strong);
  box-shadow: 0 4px 0 var(--dd-accent-strong);
}
.dd-btn-primary:active:not(:disabled) {
  box-shadow: 0 1px 0 var(--dd-accent-strong);
}
.dd-btn-ghost {
  background: var(--dd-card);
  color: var(--dd-ink);
  border-color: var(--dd-border-strong);
  box-shadow: 0 3px 0 rgba(30, 24, 20, 0.1);
}
.dd-btn-jade {
  background: var(--g-sage-btn, #287458);
  color: var(--g-sage-btn-text, #FFFFFF);
  border-color: color-mix(in srgb, var(--g-sage-btn, #287458) 70%, #000000);
  box-shadow: 0 4px 0 color-mix(in srgb, var(--g-sage-btn, #287458) 65%, #000000);
}
.dd-btn-jade:active:not(:disabled) {
  box-shadow: 0 1px 0 color-mix(in srgb, var(--g-sage-btn, #287458) 65%, #000000);
}

/* -------------------------------------------------------------------------- */
/* Sketchbook SVG frame                                                       */
/* -------------------------------------------------------------------------- */

.dd-svg-frame {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  min-width: 0;
  max-width: 100%;
  border-radius: var(--dd-radius-card);
  overflow: hidden;
  background: var(--dd-paper, #FFFDF7);
  border: var(--g-border-w, 1px) solid var(--dd-border);
  box-shadow: var(--dd-shadow-card);
}
.dd-svg-frame--stage {
  border-radius: 20px;
}
.dd-svg {
  display: block;
  width: 100%;
  height: 100%;
}
.dd-svg-stroke {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.dd-svg-tape {
  pointer-events: none;
}

.dd-svg-shield,
.dd-svg-blank {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 18px;
  text-align: center;
  min-width: 0;
}
.dd-svg-shield {
  background:
    radial-gradient(circle, rgba(160, 136, 108, 0.16) 1px, transparent 1.2px) 0 0 / 20px 20px,
    linear-gradient(160deg, rgba(255, 253, 247, 0.94), rgba(243, 236, 223, 0.92));
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  color: var(--dd-muted);
}
.dd-svg-shield-icon,
.dd-svg-blank-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--dd-muted);
}
.dd-svg-shield-title,
.dd-svg-blank-title {
  font-family: ${DISPLAY_FONT_STACK};
  font-size: 14.5px;
  font-weight: 800;
  line-height: 1.2;
  color: var(--dd-ink);
}
.dd-svg-shield-sub,
.dd-svg-blank-sub {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--dd-muted);
  max-width: 30ch;
}
.dd-svg-blank {
  background:
    radial-gradient(circle, rgba(160, 136, 108, 0.22) 1.2px, transparent 1.4px) 0 0 / 24px 24px,
    var(--dd-paper, #FFFDF7);
  color: var(--dd-muted);
}
.dd-svg-blank::before {
  content: "";
  position: absolute;
  inset: 14px;
  border: 1.5px dashed var(--dd-border-strong);
  border-radius: calc(var(--dd-radius-card) - 6px);
  opacity: 0.55;
  pointer-events: none;
}
.dd-svg-frame--stage .dd-svg-shield-title,
.dd-svg-frame--stage .dd-svg-blank-title {
  font-size: 24px;
}
.dd-svg-frame--stage .dd-svg-shield-sub,
.dd-svg-frame--stage .dd-svg-blank-sub {
  font-size: 15px;
  max-width: 34ch;
}

/* -------------------------------------------------------------------------- */
/* Canvas drawing studio                                                      */
/* -------------------------------------------------------------------------- */

.dd-canvas-wrap {
  width: 100%;
  max-width: 310px;
  margin: 0 auto;
  min-width: 0;
}
@media (max-width: 420px) {
  .dd-canvas-wrap {
    max-width: 276px;
  }
}
.dd-canvas-shell {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}
.dd-canvas-frame {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  background-color: #FFFDF7;
  background-image: radial-gradient(
    circle,
    rgba(160, 136, 108, 0.3) 1px,
    transparent 1.2px
  );
  background-size: 20px 20px;
  border: 1.5px solid var(--dd-border-strong);
  border-radius: var(--dd-radius-card);
  overflow: hidden;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.6),
    0 2px 0 rgba(30, 24, 20, 0.06);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.dd-canvas-frame--disabled {
  opacity: 0.88;
}
.dd-canvas-el {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  background: transparent;
  cursor: crosshair;
}
.dd-canvas-el--locked {
  pointer-events: none;
  cursor: default;
}
.dd-canvas-hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  pointer-events: none;
  text-align: center;
  color: var(--dd-muted);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.01em;
  opacity: 0.68;
}

.dd-toolbar {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  min-width: 0;
  max-width: 100%;
}

.dd-swatch-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  width: 100%;
  min-width: 0;
}
.dd-swatch {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 44px;
  min-height: 40px;
  padding: 0 4px;
  margin: 0;
  background: var(--dd-card);
  border: 1.5px solid var(--dd-border-strong);
  border-radius: 12px;
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.08);
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.12s ease, border-color 0.12s ease,
    background 0.12s ease;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
}
.dd-swatch:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.dd-swatch:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: none;
}
.dd-swatch[aria-pressed="true"] {
  border-color: var(--dd-accent);
  background: var(--dd-accent-soft);
  box-shadow: inset 0 0 0 1px var(--dd-accent);
}
.dd-swatch-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 999px;
  border: 2px solid rgba(26, 23, 21, 0.14);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35),
    0 1px 2px rgba(26, 23, 21, 0.18);
  flex-shrink: 0;
  transition: transform 0.1s ease, box-shadow 0.12s ease, border-color 0.12s ease;
}
.dd-swatch[aria-pressed="true"] .dd-swatch-dot {
  transform: scale(1.08);
  border-color: #FFFFFF;
  box-shadow: 0 0 0 1.5px var(--dd-accent), 0 2px 4px rgba(26, 23, 21, 0.22);
}
.dd-swatch-dot--eraser {
  background: #FFFDF7;
  color: var(--dd-ink);
  border-style: dashed;
  border-color: var(--dd-border-strong);
}

.dd-tool-row {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  min-width: 0;
}
.dd-brush-group {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1 1 auto;
  min-width: 0;
}
.dd-brush-btn {
  appearance: none;
  -webkit-appearance: none;
  flex: 1 1 0;
  min-width: 40px;
  min-height: 42px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--dd-card);
  color: var(--dd-ink);
  border: var(--g-border-w, 1px) solid var(--dd-border-strong);
  border-radius: var(--dd-radius-btn);
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.1);
  cursor: pointer;
  transition: transform 0.08s ease, background 0.12s ease, border-color 0.12s ease,
    box-shadow 0.12s ease, color 0.12s ease;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
}
.dd-brush-btn:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: none;
}
.dd-brush-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}
.dd-brush-btn[aria-pressed="true"] {
  background: var(--dd-accent-soft);
  border-color: var(--dd-accent);
  color: var(--dd-accent-strong);
  box-shadow: inset 0 0 0 1px var(--dd-accent), 0 2px 0 rgba(30, 24, 20, 0.08);
}
.dd-brush-dot {
  display: block;
  border-radius: 999px;
  background: currentColor;
  flex-shrink: 0;
}

.dd-tool-btn {
  appearance: none;
  -webkit-appearance: none;
  flex: 0 0 auto;
  width: 42px;
  min-width: 42px;
  min-height: 42px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--dd-card);
  color: var(--dd-ink);
  border: var(--g-border-w, 1px) solid var(--dd-border-strong);
  border-radius: var(--dd-radius-btn);
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.1);
  cursor: pointer;
  transition: transform 0.08s ease, background 0.12s ease, border-color 0.12s ease,
    box-shadow 0.12s ease;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
}
.dd-tool-btn:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: none;
}
.dd-tool-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  box-shadow: none;
}

.dd-ink-meter {
  margin-left: auto;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  min-width: 36px;
  padding: 0 2px;
  font-size: 11.5px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--dd-muted);
  white-space: nowrap;
}
.dd-ink-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  padding: 4px 9px;
  border-radius: 999px;
  background: var(--g-terracotta-soft, #FCE9E3);
  border: 1px solid var(--g-terracotta-border, #F0BFB1);
  color: var(--g-rust, #B5442A);
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.2;
  max-width: 100%;
}

/* -------------------------------------------------------------------------- */
/* Polaroids, speech bubbles, stamps                                          */
/* -------------------------------------------------------------------------- */

.dd-polaroid {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 10px 12px;
  background: #FFFDF7;
  border: var(--g-border-w, 1px) solid var(--dd-border);
  border-radius: 14px;
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.06), 0 10px 22px rgba(30, 24, 20, 0.1);
  min-width: 0;
  max-width: 100%;
  transform-origin: center;
}
.dd-polaroid::before {
  content: "";
  position: absolute;
  top: -8px;
  left: 50%;
  width: 64px;
  height: 18px;
  transform: translateX(-50%) rotate(-2deg);
  background: color-mix(in srgb, #E8A317 36%, #FFFFFF);
  border: 1px solid color-mix(in srgb, #E8A317 42%, transparent);
  border-radius: 3px;
  opacity: 0.92;
  pointer-events: none;
}
.dd-polaroid--tilt-l {
  transform: rotate(-1.2deg);
}
.dd-polaroid--tilt-r {
  transform: rotate(1.2deg);
}
.dd-polaroid--active {
  border-color: var(--dd-accent);
  box-shadow: 0 0 0 2px var(--dd-accent-soft), 0 12px 26px rgba(30, 24, 20, 0.14);
}
.dd-polaroid-caption {
  font-family: ${DISPLAY_FONT_STACK};
  font-size: 14px;
  font-weight: 700;
  line-height: 1.25;
  color: var(--g-ink, #1E1814);
  text-align: center;
  min-width: 0;
  overflow-wrap: anywhere;
}
.dd-polaroid-meta {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--g-muted, #6D6258);
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.dd-speech-bubble {
  position: relative;
  background: var(--dd-card);
  color: var(--dd-ink);
  border: var(--g-border-w, 1px) solid var(--dd-border-strong);
  border-radius: 16px;
  padding: 10px 12px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.06);
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.dd-speech-bubble::after {
  content: "";
  position: absolute;
  left: 22px;
  bottom: -7px;
  width: 12px;
  height: 12px;
  background: inherit;
  border-right: var(--g-border-w, 1px) solid var(--dd-border-strong);
  border-bottom: var(--g-border-w, 1px) solid var(--dd-border-strong);
  transform: rotate(45deg) skew(6deg, 6deg);
}
.dd-speech-bubble--quote {
  font-family: ${DISPLAY_FONT_STACK};
  font-size: 17px;
  font-weight: 700;
}
.dd-speech-bubble--muted {
  color: var(--dd-muted);
  font-style: italic;
}
.dd-speech-bubble--tail-right::after {
  left: auto;
  right: 22px;
}

.dd-stamp {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border: 2px solid var(--dd-accent);
  border-radius: 8px;
  color: var(--dd-accent-strong);
  background: color-mix(in srgb, var(--dd-accent) 8%, transparent);
  font-family: ${DISPLAY_FONT_STACK};
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  transform: rotate(-2deg);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  max-width: 100%;
}
.dd-stamp--jade {
  border-color: var(--g-sage, #287458);
  color: var(--g-sage, #287458);
  background: var(--g-sage-soft, #E3F2EC);
  transform: rotate(2deg);
}
.dd-stamp--muted {
  border-color: var(--dd-border-strong);
  color: var(--dd-muted);
  background: var(--dd-card-alt);
  transform: rotate(0deg);
}

/* -------------------------------------------------------------------------- */
/* Option buttons (Identify-phase multiple choice)                            */
/* -------------------------------------------------------------------------- */

.dd-option-btn {
  appearance: none;
  -webkit-appearance: none;
  width: 100%;
  min-height: 48px;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  padding: 10px 12px;
  background: var(--dd-card);
  color: var(--dd-ink);
  border: var(--g-border-w, 1px) solid var(--dd-border-strong);
  border-radius: var(--dd-radius-btn);
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.1);
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.25;
  cursor: pointer;
  transition: transform 0.08s ease, border-color 0.12s ease, background 0.12s ease,
    box-shadow 0.12s ease;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  min-width: 0;
  max-width: 100%;
}
.dd-option-btn:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: none;
}
.dd-option-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  box-shadow: none;
}
.dd-option-btn[aria-pressed="true"] {
  background: var(--dd-accent-soft);
  border-color: var(--dd-accent);
  box-shadow: inset 0 0 0 1px var(--dd-accent), 0 2px 0 rgba(30, 24, 20, 0.08);
}
.dd-option-letter {
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--dd-card-alt);
  border: 1px solid var(--dd-border);
  font-size: 12px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--dd-muted);
}
.dd-option-btn[aria-pressed="true"] .dd-option-letter {
  background: var(--dd-accent);
  border-color: var(--dd-accent);
  color: #FFFFFF;
}
.dd-option-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

/* -------------------------------------------------------------------------- */
/* Big Screen TV stage containers                                             */
/* -------------------------------------------------------------------------- */

.dd-stage-root {
  font-family: ${FONT_STACK};
  color: var(--g-felt-text, #F7F1E8);
  width: 100%;
  max-width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow-x: hidden;
  box-sizing: border-box;
  overflow-wrap: anywhere;
  -webkit-font-smoothing: antialiased;
}
.dd-stage-card {
  background: color-mix(in srgb, var(--g-felt-card, #26201C) 92%, transparent);
  border: 1px solid var(--g-felt-border, #3D332B);
  border-radius: 18px;
  padding: 16px;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dd-premiere-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 18px;
  align-items: start;
  width: 100%;
  min-width: 0;
  max-width: 100%;
}
.dd-envelope-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;
  width: 100%;
  min-width: 0;
  max-width: 100%;
}

@media (max-width: 820px) {
  .dd-premiere-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
}
@media (max-width: 420px) {
  .dd-envelope-grid {
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: 10px;
  }
}

/* -------------------------------------------------------------------------- */
/* Riso Party Zine component overrides (no !important on states)              */
/* -------------------------------------------------------------------------- */

html[data-theme="riso"] .dd-hud {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 10px;
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-hud-chip {
  border: 1.5px solid var(--g-ink, #111111);
  border-radius: 6px;
  background: var(--dd-card-alt);
  color: var(--dd-ink);
}
html[data-theme="riso"] .dd-hud-chip--accent {
  background: var(--dd-accent-soft);
  border-color: var(--g-ink, #111111);
  color: var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-hud-timer {
  font-family: ${DISPLAY_FONT_STACK};
  font-weight: 900;
}
html[data-theme="riso"] .dd-hud-timer--urgent {
  color: var(--dd-accent);
}

html[data-theme="riso"] .dd-card {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 4px 4px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-card-title {
  font-weight: 900;
  letter-spacing: 0.01em;
}
html[data-theme="riso"] .dd-eyebrow {
  color: var(--g-ink, #111111);
}

html[data-theme="riso"] .dd-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 10px;
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-btn-primary {
  background: var(--dd-accent);
  color: #FFFFFF;
  border-color: var(--g-ink, #111111);
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-btn-ghost {
  background: var(--dd-card);
  color: var(--dd-ink);
  border-color: var(--g-ink, #111111);
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-btn-jade {
  background: var(--g-sage-btn, #8AE62E);
  color: var(--g-sage-btn-text, #111111);
  border-color: var(--g-ink, #111111);
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-btn:active:not(:disabled) {
  box-shadow: 1px 1px 0 var(--g-ink, #111111);
}

html[data-theme="riso"] .dd-svg-frame {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 4px 4px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-svg-frame--stage {
  border-radius: 14px;
  box-shadow: 6px 6px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-svg-shield-icon,
html[data-theme="riso"] .dd-svg-blank-icon {
  color: var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-svg-blank::before {
  border: 2px dashed var(--g-ink, #111111);
  opacity: 0.45;
}

html[data-theme="riso"] .dd-canvas-frame {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 3px 3px 0 var(--g-ink, #111111),
    inset 0 0 0 1px rgba(255, 255, 255, 0.6);
}
html[data-theme="riso"] .dd-canvas-hint {
  color: var(--g-ink, #111111);
}

html[data-theme="riso"] .dd-swatch {
  border-radius: 8px;
  border: 2px solid var(--g-ink, #111111);
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-swatch[aria-pressed="true"] {
  border-color: var(--g-ink, #111111);
  background: var(--dd-accent-soft);
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
  transform: translate(-1px, -1px);
}
html[data-theme="riso"] .dd-swatch-dot {
  border: 2px solid var(--g-ink, #111111);
  box-shadow: none;
}
html[data-theme="riso"] .dd-swatch[aria-pressed="true"] .dd-swatch-dot {
  border-color: var(--g-ink, #111111);
  box-shadow: 0 0 0 2px var(--g-ochre, #FFD400);
}
html[data-theme="riso"] .dd-swatch-dot--eraser {
  background: #FFFDF7;
  color: var(--g-ink, #111111);
  border-style: dashed;
  border-color: var(--g-ink, #111111);
}

html[data-theme="riso"] .dd-brush-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 8px;
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-brush-btn[aria-pressed="true"] {
  background: var(--dd-accent);
  color: #FFFFFF;
  border-color: var(--g-ink, #111111);
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
  transform: translate(-1px, -1px);
}
html[data-theme="riso"] .dd-tool-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 8px;
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-tool-btn:active:not(:disabled) {
  box-shadow: none;
}
html[data-theme="riso"] .dd-brush-btn:active:not(:disabled) {
  box-shadow: none;
}
html[data-theme="riso"] .dd-ink-chip {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 8px;
  background: var(--g-ochre-soft, #FFF4B8);
  color: var(--g-ink, #111111);
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
}

html[data-theme="riso"] .dd-polaroid {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 8px;
  box-shadow: 4px 4px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-polaroid::before {
  background: var(--g-ochre, #FFD400);
  border: 2px solid var(--g-ink, #111111);
  border-radius: 2px;
  opacity: 1;
}
html[data-theme="riso"] .dd-polaroid--active {
  border-color: var(--g-ink, #111111);
  box-shadow: 4px 4px 0 var(--dd-accent), 0 0 0 2px var(--dd-accent);
}

html[data-theme="riso"] .dd-speech-bubble {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 10px;
  box-shadow: 4px 4px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-speech-bubble::after {
  border-right: 2px solid var(--g-ink, #111111);
  border-bottom: 2px solid var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-speech-bubble--quote {
  font-weight: 900;
}

html[data-theme="riso"] .dd-stamp {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 6px;
  background-color: var(--g-ochre-soft, #FFF4B8);
  background-image: radial-gradient(
    circle,
    rgba(17, 17, 17, 0.22) 1px,
    transparent 1.2px
  );
  background-size: 5px 5px;
  color: var(--g-ink, #111111);
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-stamp--jade {
  background-color: var(--g-sage-soft, #E5FAD0);
  color: var(--g-ink, #111111);
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-stamp--muted {
  background-color: var(--dd-card-alt);
  color: var(--g-ink, #111111);
  transform: rotate(0deg);
}

html[data-theme="riso"] .dd-option-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 8px;
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-option-btn[aria-pressed="true"] {
  background: var(--dd-accent-soft);
  border-color: var(--g-ink, #111111);
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
  transform: translate(-1px, -1px);
}
html[data-theme="riso"] .dd-option-letter {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 6px;
  background: var(--dd-card);
  color: var(--g-ink, #111111);
}
html[data-theme="riso"] .dd-option-btn[aria-pressed="true"] .dd-option-letter {
  background: var(--dd-accent);
  border-color: var(--g-ink, #111111);
  color: #FFFFFF;
}

html[data-theme="riso"] .dd-stage-card {
  background: var(--g-felt-card, #1B1B1B);
  border: 2px solid var(--g-felt-border, #F6F1E3);
  border-radius: 12px;
  box-shadow: 5px 5px 0 var(--g-felt-border-strong, #FF5C2B);
}

/* -------------------------------------------------------------------------- */
/* Focus visibility                                                           */
/* -------------------------------------------------------------------------- */

.dd-shell :is(button, [role="button"], a, input, select, textarea):focus-visible,
.dd-stage-root :is(button, [role="button"], a, input, select, textarea):focus-visible,
.dd-canvas-shell :is(button, [role="button"], a, input, select, textarea):focus-visible,
.dd-svg-frame :is(button, [role="button"], a):focus-visible {
  outline: 3px solid var(--dd-focus);
  outline-offset: 2px;
}

/* -------------------------------------------------------------------------- */
/* Animations                                                                 */
/* -------------------------------------------------------------------------- */

@keyframes dd-stroke-draw {
  from { stroke-dashoffset: 1; }
  to { stroke-dashoffset: 0; }
}
.dd-stroke-anim {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation-name: dd-stroke-draw;
  animation-duration: 320ms;
  animation-timing-function: cubic-bezier(0.32, 0.72, 0.32, 1);
  animation-fill-mode: both;
}

@keyframes dd-urgent-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}

@keyframes dd-pop-in {
  from { transform: scale(0.92); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}
.dd-pop {
  animation: dd-pop-in 0.22s ease-out both;
}

/* -------------------------------------------------------------------------- */
/* Reduced motion                                                             */
/* -------------------------------------------------------------------------- */

@media (prefers-reduced-motion: reduce) {
  .dd-shell *,
  .dd-shell *::before,
  .dd-shell *::after,
  .dd-stage-root *,
  .dd-stage-root *::before,
  .dd-stage-root *::after,
  .dd-svg-frame *,
  .dd-svg-frame *::before,
  .dd-svg-frame *::after,
  .dd-canvas-shell *,
  .dd-canvas-shell *::before,
  .dd-canvas-shell *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .dd-stroke-anim,
  .dd-svg-frame .dd-stroke-anim,
  .dd-shell .dd-stroke-anim,
  .dd-stage-root .dd-stroke-anim {
    animation: none !important;
    stroke-dashoffset: 0 !important;
    opacity: 1 !important;
  }
  .dd-swatch:active:not(:disabled),
  .dd-brush-btn:active:not(:disabled),
  .dd-tool-btn:active:not(:disabled),
  .dd-btn:active:not(:disabled),
  .dd-option-btn:active:not(:disabled),
  .dd-hud-timer--urgent,
  .dd-pop {
    animation: none !important;
    transform: none !important;
  }
}
`;

/**
 * Inject the scoped `.dd-*` stylesheet exactly once into the document head.
 * Safe to call from any client component effect (and a no-op during SSR).
 */
export function ensureDoodleDriftTheme(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(DOODLEDRIFT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = DOODLEDRIFT_STYLE_ID;
  style.textContent = DOODLEDRIFT_CSS;
  document.head.appendChild(style);
}

/** Alias kept for callers that follow the `ensure...Styles` naming convention. */
export const ensureDoodleDriftStyles = ensureDoodleDriftTheme;

/**
 * React hook that guarantees the Doodle Drift stylesheet is present.
 * Idempotent: mounting several client components never duplicates the tag.
 */
export function useDoodleDriftTheme(): void {
  useEffect(() => {
    ensureDoodleDriftTheme();
  }, []);
}
