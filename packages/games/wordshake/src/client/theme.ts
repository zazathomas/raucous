/**
 * Word Shake visual language — Tactile Ceramic Letter Tiles.
 *
 * The signature accent is a fresh teal-jade (#0B735A) that sits beside the
 * shared `--g-*` custom properties. Every surface, border and ink colour flows
 * through `--g-*` tokens so both Sunlit Clubhouse and Riso Party Zine look
 * intentional (Clubhouse gets warm ceramic tiles, Riso gets ink-offset tiles).
 */

export const WORDSHAKE_STYLE_ID = "wordshake-theme";

export const PALETTE = {
  accent: "var(--wsh-accent, #0B735A)",
  accentStrong: "var(--wsh-accent-strong, #0A6B53)",
  accentSoft: "var(--wsh-accent-soft, color-mix(in srgb, #0B735A 13%, var(--g-card, #FFFFFF)))",
  accentBorder: "var(--wsh-accent-border, color-mix(in srgb, #0B735A 38%, var(--g-border, #E7DDCF)))",
  accentShadow: "var(--wsh-accent-shadow, #085442)",
  cream: "var(--g-cream, #FAF6EF)",
  card: "var(--g-card, #FFFDF9)",
  cardAlt: "var(--g-card-alt, #F5EEE3)",
  ink: "var(--g-ink, #1F1A17)",
  espresso: "var(--g-ink, #1F1A17)",
  muted: "var(--g-muted, #6F635A)",
  border: "var(--g-border, #E7DDCF)",
  borderStrong: "var(--g-border-strong, #D6C7B3)",
  sage: "var(--g-sage, #2D7A5E)",
  sageSoft: "var(--g-sage-soft, #E2F2EC)",
  sageBorder: "var(--g-sage-border, #BFE0D3)",
  terracotta: "var(--g-terracotta, #E05A3A)",
  terracottaSoft: "var(--g-terracotta-soft, #FBE8E2)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  rust: "var(--g-rust, #B5442A)",
  ochre: "var(--g-ochre, #D99B26)",
  ochreSoft: "var(--g-ochre-soft, #FBF2DD)",
  ochreBorder: "var(--g-ochre-border, #EBD39A)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E3ECF8)",
  cobaltBorder: "var(--g-cobalt-border, #BFD2EE)",
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
  stageOchre: "var(--g-stage-ochre, #F4D696)",
} as const;

export const FONT_STACK =
  'var(--g-font-sans, var(--g-font-body, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif))';

export const DISPLAY_FONT_STACK =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", "Georgia", serif)';

export const WORDSHAKE_CSS = `
.wsh-scope {
  --wsh-accent: #0B735A;
  --wsh-accent-strong: #0A6B53;
  --wsh-accent-soft: color-mix(in srgb, #0B735A 13%, var(--g-card, #FFFFFF));
  --wsh-accent-border: color-mix(in srgb, #0B735A 38%, var(--g-border, #E7DDCF));
  --wsh-accent-shadow: #085442;
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
  -webkit-text-size-adjust: 100%;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow-wrap: anywhere;
}
.wsh-scope *,
.wsh-scope *::before,
.wsh-scope *::after {
  box-sizing: border-box;
}
.wsh-tabular { font-variant-numeric: tabular-nums; }
.wsh-display { font-family: ${DISPLAY_FONT_STACK}; }
.wsh-wrap {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.wsh-nowrap {
  white-space: nowrap;
}

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

.wsh-btn {
  font-family: inherit;
  font-weight: 700;
  min-height: 40px;
  border-radius: var(--g-radius-btn, 14px);
  border: var(--g-border-w, 1px) solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  box-shadow: var(--g-btn-shadow, 0 4px 0 rgba(31, 26, 23, 0.16));
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
  text-align: center;
}
.wsh-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(31, 26, 23, 0.16));
}
.wsh-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}
.wsh-btn-primary {
  background: ${PALETTE.accent};
  color: #FFFFFF;
  box-shadow: 0 4px 0 var(--wsh-accent-shadow);
}
.wsh-btn-primary:active:not(:disabled) {
  box-shadow: 0 1px 0 var(--wsh-accent-shadow);
}
.wsh-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.rust};
}
.wsh-btn-ochre {
  background: ${PALETTE.ochre};
  color: var(--g-on-ochre, #FFFFFF);
  box-shadow: 0 4px 0 #A87518;
}
.wsh-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  box-shadow: 0 3px 0 rgba(31, 26, 23, 0.1);
}
.wsh-btn-dark {
  background: ${PALETTE.feltCard};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: 0 4px 0 #16110E;
}
.wsh-btn-armed {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  border-color: transparent;
  box-shadow: 0 4px 0 ${PALETTE.rust};
}

/* -------------------------------------------------------------------------- */
/* Surfaces, chips, inputs                                                    */
/* -------------------------------------------------------------------------- */

.wsh-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 20px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(31, 26, 23, 0.05), 0 10px 26px rgba(31, 26, 23, 0.05));
  min-width: 0;
  max-width: 100%;
}
.wsh-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
  border: 1px solid transparent;
  max-width: 100%;
  min-width: 0;
  overflow-wrap: anywhere;
}
.wsh-input {
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  color: ${PALETTE.ink};
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.borderStrong};
  border-radius: var(--g-radius-btn, 12px);
  padding: 9px 12px;
  outline: none;
  width: 100%;
  min-width: 0;
  min-height: 42px;
}
.wsh-input::placeholder {
  color: ${PALETTE.muted};
  opacity: 1;
  font-weight: 500;
}
.wsh-input:focus {
  border-color: ${PALETTE.accent};
  box-shadow: 0 0 0 3px ${PALETTE.accentSoft};
}
.wsh-input:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

/* -------------------------------------------------------------------------- */
/* Letter board & tactile ceramic tiles                                       */
/* -------------------------------------------------------------------------- */

.wsh-board-wrap {
  position: relative;
  width: 100%;
  max-width: min(284px, 100%);
  margin: 0 auto;
  min-width: 0;
}
@media (min-width: 520px) {
  .wsh-board-wrap {
    max-width: 368px;
  }
}
.wsh-board-wrap.wsh-shake-burst {
  animation: wshBoardBurst 0.62s cubic-bezier(0.22, 1, 0.36, 1);
}
.wsh-board-grid {
  position: relative;
  display: grid;
  width: 100%;
  gap: 0;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.wsh-board-cell {
  position: relative;
  z-index: 2;
  display: block;
  -webkit-appearance: none;
  appearance: none;
  padding: 4%;
  aspect-ratio: 1 / 1;
  min-width: 0;
  min-height: 0;
  margin: 0;
  border: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  -webkit-touch-callout: none;
}
.wsh-board-cell:disabled {
  cursor: default;
}
.wsh-board-cell:focus {
  outline: none;
}
.wsh-board-grid--static .wsh-board-cell {
  cursor: default;
}
.wsh-board-cell[aria-disabled="true"] {
  cursor: default;
}

.wsh-tile {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: calc(var(--g-radius-btn, 14px) + 2px);
  border: var(--g-border-w, 1px) solid
    color-mix(in srgb, var(--g-ink, #1F1A17) 20%, var(--g-border-strong, #D6C7B3));
  background:
    radial-gradient(circle at 28% 16%, rgba(255, 255, 255, 0.85), transparent 46%),
    linear-gradient(
      162deg,
      color-mix(in srgb, var(--g-card, #FFFDF9) 90%, #FFF2D6) 0%,
      var(--g-card, #FFFDF9) 54%,
      var(--g-card-alt, #F5EEE3) 100%
    );
  color: var(--g-ink, #1F1A17);
  font-family: ${DISPLAY_FONT_STACK};
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.01em;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow:
    0 2px 0 color-mix(in srgb, var(--g-ink, #1F1A17) 18%, var(--g-border-strong, #D6C7B3)),
    0 6px 12px rgba(31, 26, 23, 0.12),
    inset 0 1px 0 rgba(255, 255, 255, 0.78);
  transition: transform 0.09s ease, box-shadow 0.09s ease, background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  overflow: hidden;
}
.wsh-board-grid[data-grid="4"] .wsh-tile {
  font-size: clamp(20px, 7.2vw, 36px);
}
.wsh-board-grid[data-grid="3"] .wsh-tile {
  font-size: clamp(26px, 9.4vw, 46px);
}
.wsh-board-mini .wsh-board-wrap {
  max-width: 268px;
}
.wsh-board-mini .wsh-board-grid[data-grid="4"] .wsh-tile {
  font-size: 16px;
  border-radius: 10px;
}
.wsh-board-mini .wsh-board-grid[data-grid="3"] .wsh-tile {
  font-size: 19px;
  border-radius: 10px;
}
.wsh-board-mini .wsh-tile-value {
  font-size: 8px;
}
.wsh-board-mini .wsh-board-cell {
  padding: 3%;
}

.wsh-tile-letter {
  line-height: 1;
  transform: translateY(-1px);
  pointer-events: none;
}
.wsh-tile-value {
  position: absolute;
  right: 8%;
  bottom: 6%;
  font-family: ${FONT_STACK};
  font-size: clamp(9px, 2.5vw, 12px);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  opacity: 0.66;
  pointer-events: none;
}
.wsh-tile--selected .wsh-tile-value {
  opacity: 0.92;
}

.wsh-tile--selected {
  background:
    radial-gradient(circle at 30% 18%, rgba(255, 255, 255, 0.28), transparent 46%),
    linear-gradient(165deg, color-mix(in srgb, #0B735A 82%, #FFFFFF) 0%, #0B735A 54%, #0A6B53 100%);
  color: #FFFFFF;
  border-color: #0A6B53;
  transform: translateY(-2px) scale(1.04);
  box-shadow:
    0 0 0 3px color-mix(in srgb, #0B735A 32%, transparent),
    0 4px 0 #085442,
    0 10px 20px rgba(15, 139, 109, 0.28);
  z-index: 2;
}
.wsh-tile--last::after {
  content: "";
  position: absolute;
  inset: 8%;
  border-radius: inherit;
  border: 2px dashed rgba(255, 255, 255, 0.72);
  pointer-events: none;
  animation: wshPulseLast 1.2s ease-in-out infinite;
}
.wsh-tile--flash-good {
  animation: wshFlashGood 0.52s ease-out;
}
.wsh-tile--flash-bad {
  animation: wshFlashBad 0.46s ease-out;
}
.wsh-svg-overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  z-index: 1;
}

/* Riso edition: ink-offset ceramic tiles */
html[data-theme="riso"] .wsh-tile {
  box-shadow: 3px 3px 0 var(--g-ink, #1F1A17);
}
html[data-theme="riso"] .wsh-tile.wsh-tile--selected {
  background: #0D7F63;
  color: #FFFFFF;
  border-color: var(--g-ink, #111111);
  box-shadow:
    3px 3px 0 var(--g-ink, #111111),
    0 0 0 3px rgba(15, 195, 138, 0.45);
}

/* -------------------------------------------------------------------------- */
/* Animations                                                                 */
/* -------------------------------------------------------------------------- */

@keyframes wshBoardBurst {
  0% { transform: rotate(0deg) scale(1); }
  18% { transform: rotate(-2.4deg) scale(1.035); }
  36% { transform: rotate(2.2deg) scale(1.04); }
  54% { transform: rotate(-1.4deg) scale(1.02); }
  72% { transform: rotate(0.9deg) scale(1.01); }
  100% { transform: rotate(0deg) scale(1); }
}
@keyframes wshPulseLast {
  0%, 100% { opacity: 0.35; transform: scale(0.97); }
  50% { opacity: 0.95; transform: scale(1); }
}
@keyframes wshFlashGood {
  0% { background: #0B735A; color: #FFFFFF; transform: translateY(-2px) scale(1.08); }
  60% { background: color-mix(in srgb, #0B735A 55%, #FFFFFF); color: #FFFFFF; transform: scale(1.02); }
  100% { transform: translateY(-2px) scale(1.04); }
}
@keyframes wshFlashBad {
  0% { background: ${PALETTE.terracotta}; color: #FFFFFF; transform: translateX(-3px); }
  35% { transform: translateX(3px); }
  70% { transform: translateX(-2px); }
  100% { transform: translateX(0); }
}
@keyframes wshPop {
  0% { transform: scale(0.84); opacity: 0.3; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.wsh-pop { animation: wshPop 0.26s ease-out; }
@keyframes wshPraiseIn {
  0% { transform: translateY(6px) scale(0.94); opacity: 0; }
  55% { transform: translateY(-1px) scale(1.03); opacity: 1; }
  100% { transform: translateY(0) scale(1); opacity: 1; }
}
.wsh-praise { animation: wshPraiseIn 0.24s ease-out; }
@keyframes wshSlideUp {
  from { transform: translateY(18px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.wsh-slide-up { animation: wshSlideUp 0.22s ease-out; }
@keyframes wshStamp {
  0% { transform: scale(1.5) rotate(-6deg); opacity: 0; }
  55% { transform: scale(0.95) rotate(-3deg); opacity: 1; }
  100% { transform: scale(1) rotate(-3deg); opacity: 1; }
}
.wsh-stamp { animation: wshStamp 0.38s cubic-bezier(0.2, 0.9, 0.3, 1.2); }
@keyframes wshFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-5px); }
}
.wsh-float { animation: wshFloat 2.8s ease-in-out infinite; }
@keyframes wshClockUrgent {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.06); }
}
.wsh-clock-urgent { animation: wshClockUrgent 0.8s ease-in-out infinite; }

/* -------------------------------------------------------------------------- */
/* Scrollbars                                                                 */
/* -------------------------------------------------------------------------- */

.wsh-scroll::-webkit-scrollbar { width: 7px; height: 7px; }
.wsh-scroll::-webkit-scrollbar-thumb {
  background: ${PALETTE.borderStrong};
  border-radius: 999px;
}

/* -------------------------------------------------------------------------- */
/* Keyboard focus visibility                                                  */
/* -------------------------------------------------------------------------- */

.wsh-scope button:focus-visible,
.wsh-scope a:focus-visible,
.wsh-scope input:focus-visible,
.wsh-scope select:focus-visible,
.wsh-scope textarea:focus-visible,
.wsh-scope [tabindex]:focus-visible {
  outline: 3px solid #0B735A;
  outline-offset: 2px;
}
.wsh-board-cell:focus-visible .wsh-tile {
  outline: 3px solid #0B735A;
  outline-offset: 2px;
}

/* -------------------------------------------------------------------------- */
/* Reduced motion                                                             */
/* -------------------------------------------------------------------------- */

@media (prefers-reduced-motion: reduce) {
  .wsh-scope *,
  .wsh-scope *::before,
  .wsh-scope *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .wsh-board-wrap.wsh-shake-burst,
  .wsh-tile--flash-good,
  .wsh-tile--flash-bad,
  .wsh-tile--last::after,
  .wsh-pop,
  .wsh-praise,
  .wsh-slide-up,
  .wsh-stamp,
  .wsh-float,
  .wsh-clock-urgent {
    animation: none !important;
  }
  .wsh-tile--selected {
    transform: none !important;
  }
  .wsh-btn:active:not(:disabled) {
    transform: none !important;
  }
}
`;

/**
 * Inject the scoped `.wsh-*` stylesheet exactly once into the document head.
 * Safe to call from any client component effect (and a no-op during SSR).
 */
export function ensureWordShakeTheme(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(WORDSHAKE_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = WORDSHAKE_STYLE_ID;
  style.textContent = WORDSHAKE_CSS;
  document.head.appendChild(style);
}
