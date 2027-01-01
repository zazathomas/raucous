/**
 * Last Peek visual language — Tactical First-Person Scope.
 *
 * Signature accents layered beside the shared `--g-*` tokens:
 *   - Ember crimson (#D94F2B)  — reticles, lock CTAs, Overcharge
 *   - Hot gold      (#D99B26)  — Hot Window, streak flames, Overcharge armed
 *   - Jade          (#0F8B6D)  — Clean Escape, hit confirm, ready states
 *
 * Every card, chip, button and input flows through `--g-*` (with `--lp-*`
 * fallbacks) so both Sunlit Clubhouse and Riso Party Zine look intentional.
 * Higher-specificity `html[data-theme="riso"]` selectors are used for zine
 * overrides instead of slapping `!important` onto base backgrounds, keeping
 * pressed / selected / hot / overheated states crisp in both themes.
 */

export const LASTPEEK_STYLE_ID = "lastpeek-theme";

export const PALETTE = {
  accent: "var(--lp-accent, #B83F20)",
  accentStrong: "var(--lp-accent-strong, #A9391D)",
  accentSoft:
    "var(--lp-accent-soft, color-mix(in srgb, #B83F20 12%, var(--g-card, #FFFFFF)))",
  accentBorder:
    "var(--lp-accent-border, color-mix(in srgb, #B83F20 38%, var(--g-border, #E7DDCF)))",
  accentShadow: "var(--lp-accent-shadow, #7E2812)",
  gold: "var(--lp-gold, #D99B26)",
  goldStrong: "var(--lp-gold-strong, #A87518)",
  goldSoft:
    "var(--lp-gold-soft, color-mix(in srgb, #D99B26 16%, var(--g-card, #FFFFFF)))",
  goldBorder:
    "var(--lp-gold-border, color-mix(in srgb, #D99B26 48%, var(--g-border, #E7DDCF)))",
  goldText: "var(--lp-gold-text, #8A6012)",
  jade: "var(--lp-jade, #0B735A)",
  jadeStrong: "var(--lp-jade-strong, #0A6B53)",
  jadeSoft:
    "var(--lp-jade-soft, color-mix(in srgb, #0B735A 13%, var(--g-card, #FFFFFF)))",
  jadeBorder:
    "var(--lp-jade-border, color-mix(in srgb, #0B735A 38%, var(--g-border, #E7DDCF)))",
  cream: "var(--g-cream, #FAF6EF)",
  card: "var(--lp-card, var(--g-card, #FFFDF9))",
  cardAlt: "var(--lp-card-alt, var(--g-card-alt, #F5EEE3))",
  ink: "var(--lp-ink, var(--g-ink, #1F1A17))",
  muted: "var(--lp-muted, var(--g-muted, #6F635A))",
  border: "var(--lp-border, var(--g-border, #E7DDCF))",
  borderStrong: "var(--lp-border-strong, var(--g-border-strong, #D6C7B3))",
  terracotta: "var(--g-terracotta, #E05A3A)",
  terracottaSoft: "var(--g-terracotta-soft, #FBE8E2)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  rust: "var(--g-rust, #B5442A)",
  ochre: "var(--g-ochre, #D99B26)",
  ochreSoft: "var(--g-ochre-soft, #FBF2DD)",
  ochreBorder: "var(--g-ochre-border, #EBD39A)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E4EDF9)",
  cobaltBorder: "var(--g-cobalt-border, #BFD2EE)",
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
} as const;

export const FONT_STACK =
  'var(--g-font-body, var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif))';

export const DISPLAY_FONT_STACK =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", "Georgia", serif)';

export const LASTPEEK_CSS = `
.lp-scope {
  --lp-accent: #B83F20;
  --lp-accent-strong: #A9391D;
  --lp-accent-soft: color-mix(in srgb, #B83F20 12%, var(--g-card, #FFFFFF));
  --lp-accent-border: color-mix(in srgb, #B83F20 38%, var(--g-border, #E7DDCF));
  --lp-accent-shadow: #7E2812;
  --lp-gold: #D99B26;
  --lp-gold-strong: #A87518;
  --lp-gold-soft: color-mix(in srgb, #D99B26 16%, var(--g-card, #FFFFFF));
  --lp-gold-border: color-mix(in srgb, #D99B26 48%, var(--g-border, #E7DDCF));
  --lp-gold-text: #8A6012;
  --lp-jade: #0B735A;
  --lp-jade-strong: #0A6B53;
  --lp-jade-soft: color-mix(in srgb, #0B735A 13%, var(--g-card, #FFFFFF));
  --lp-jade-border: color-mix(in srgb, #0B735A 38%, var(--g-border, #E7DDCF));
  --lp-focus: #B83F20;
  --lp-card: var(--g-card, #FFFDF9);
  --lp-card-alt: var(--g-card-alt, #F5EEE3);
  --lp-ink: var(--g-ink, #1F1A17);
  --lp-muted: var(--g-muted, #6F635A);
  --lp-border: var(--g-border, #E7DDCF);
  --lp-border-strong: var(--g-border-strong, #D6C7B3);
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
  -webkit-text-size-adjust: 100%;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-wrap: anywhere;
}
.lp-scope *,
.lp-scope *::before,
.lp-scope *::after {
  box-sizing: border-box;
}
.lp-tabular { font-variant-numeric: tabular-nums; }
.lp-display { font-family: ${DISPLAY_FONT_STACK}; }
.lp-wrap {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  word-break: break-word;
  white-space: normal;
}
.lp-nowrap { white-space: nowrap; }
.lp-ellipsis {
  display: block;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow-wrap: normal;
  word-break: normal;
}

.lp-view-root,
.lp-mod-root {
  background: var(--g-cream, #FAF6EF);
  border-radius: var(--g-radius-card, 20px);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 320px;
  max-width: 100%;
  min-width: 0;
  overflow-x: hidden;
}
.lp-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.lp-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.lp-row-wrap {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  min-width: 0;
}
.lp-spread {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.lp-grow { flex: 1; min-width: 0; }

/* -------------------------------------------------------------------------- */
/* Riso Party Zine token swap (higher specificity, no !important)             */
/* -------------------------------------------------------------------------- */

html[data-theme="riso"] .lp-scope {
  --lp-accent: var(--g-terracotta, #D4380D);
  --lp-accent-soft: color-mix(in srgb, #D4380D 16%, var(--g-card, #FFFDF9));
  --lp-accent-border: var(--g-ink, #111111);
  --lp-accent-shadow: #111111;
  --lp-gold: var(--g-ochre, #FFD400);
  --lp-gold-strong: #111111;
  --lp-gold-soft: var(--g-ochre-soft, #FFF4B8);
  --lp-gold-border: #111111;
  --lp-gold-text: #111111;
  --lp-jade: var(--g-sage, #0F8B6D);
  --lp-jade-strong: #111111;
  --lp-jade-border: #111111;
  --lp-focus: #111111;
  --lp-card: var(--g-card, #FFFFFF);
  --lp-card-alt: var(--g-card-alt, #EFE8D6);
  --lp-ink: var(--g-ink, #111111);
  --lp-muted: var(--g-muted, #4A4640);
  --lp-border: var(--g-border, #111111);
  --lp-border-strong: var(--g-border-strong, #111111);
}

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

.lp-btn {
  font-family: inherit;
  font-weight: 800;
  font-size: 13.5px;
  min-height: 44px;
  border-radius: var(--g-radius-btn, 14px);
  border: var(--g-border-w, 1px) solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease,
    border-color 0.15s ease, color 0.15s ease;
  box-shadow: var(--g-btn-shadow, 0 4px 0 rgba(31, 26, 23, 0.16));
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
  padding: 10px 13px;
  text-align: center;
  line-height: 1.15;
}
.lp-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(31, 26, 23, 0.16));
}
.lp-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}
.lp-btn-primary {
  background: ${PALETTE.accent};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.accentShadow};
}
.lp-btn-primary:active:not(:disabled) {
  box-shadow: 0 1px 0 ${PALETTE.accentShadow};
}
.lp-btn-gold {
  background: ${PALETTE.gold};
  color: #1F1A17;
  border-color: ${PALETTE.goldStrong};
  box-shadow: 0 4px 0 ${PALETTE.goldStrong};
}
.lp-btn-jade {
  background: ${PALETTE.jade};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.jadeStrong};
}
.lp-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  box-shadow: 0 3px 0 rgba(31, 26, 23, 0.1);
}
.lp-btn-dark {
  background: ${PALETTE.feltCard};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: 0 4px 0 #16110E;
}
.lp-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.rust};
}
.lp-btn-armed {
  background: ${PALETTE.rust};
  color: #FFFFFF;
  border-color: ${PALETTE.gold};
  box-shadow: 0 4px 0 #6E2412;
}

.lp-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  min-width: 40px;
  min-height: 40px;
  padding: 0;
  border-radius: 12px;
  border: 1.5px solid ${PALETTE.borderStrong};
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  cursor: pointer;
  transition: transform 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.1);
  -webkit-tap-highlight-color: transparent;
}
.lp-icon-btn:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: none;
}

/* -------------------------------------------------------------------------- */
/* Surfaces, chips, inputs, option cards                                      */
/* -------------------------------------------------------------------------- */

.lp-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1.5px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 18px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(31, 26, 23, 0.05), 0 8px 20px rgba(31, 26, 23, 0.05));
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-width: 0;
  max-width: 100%;
}
.lp-card--tight {
  padding: 11px 12px;
  gap: 8px;
}
.lp-card--arena {
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(circle at 88% -10%, color-mix(in srgb, #D94F2B 16%, transparent), transparent 55%),
    linear-gradient(168deg, ${PALETTE.card} 0%, color-mix(in srgb, ${PALETTE.card} 92%, #D99B26) 100%);
  border-color: ${PALETTE.accentBorder};
}
.lp-card--arena::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 5px;
  background: repeating-linear-gradient(
    90deg,
    ${PALETTE.accent} 0 18px,
    ${PALETTE.gold} 18px 36px,
    ${PALETTE.jade} 36px 54px
  );
  pointer-events: none;
}
.lp-card--dark {
  background: linear-gradient(168deg, ${PALETTE.feltCard} 0%, #191411 100%);
  border-color: ${PALETTE.feltBorder};
  color: ${PALETTE.feltText};
}

.lp-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 800;
  letter-spacing: 0.01em;
  line-height: 1.2;
  border: 1px solid transparent;
  max-width: 100%;
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: nowrap;
  flex-shrink: 0;
}
.lp-chip > svg {
  flex-shrink: 0;
}
.lp-chip--wrap,
.lp-chip.lp-wrap {
  white-space: normal;
  flex-shrink: 1;
}
.lp-chip--neutral {
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.muted};
  border-color: ${PALETTE.border};
}
.lp-chip--accent {
  background: ${PALETTE.accentSoft};
  color: ${PALETTE.accentStrong};
  border-color: ${PALETTE.accentBorder};
}
.lp-chip--gold {
  background: ${PALETTE.goldSoft};
  color: ${PALETTE.goldText};
  border-color: ${PALETTE.goldBorder};
}
.lp-chip--jade {
  background: ${PALETTE.jadeSoft};
  color: ${PALETTE.jade};
  border-color: ${PALETTE.jadeBorder};
}
.lp-chip--danger {
  background: ${PALETTE.terracottaSoft};
  color: ${PALETTE.rust};
  border-color: ${PALETTE.terracottaBorder};
}
.lp-chip--dark {
  background: rgba(18, 13, 11, 0.78);
  color: #F9F3EA;
  border-color: rgba(255, 255, 255, 0.18);
}
.lp-chip--score {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  font-weight: 900;
}

.lp-input {
  font-family: inherit;
  font-size: 16px;
  font-weight: 700;
  color: ${PALETTE.ink};
  background: ${PALETTE.card};
  border: 1.5px solid ${PALETTE.borderStrong};
  border-radius: var(--g-radius-btn, 12px);
  padding: 10px 12px;
  outline: none;
  width: 100%;
  min-width: 0;
  min-height: 44px;
}
.lp-input::placeholder {
  color: ${PALETTE.muted};
  opacity: 1;
  font-weight: 500;
}
.lp-input:focus {
  border-color: ${PALETTE.accent};
  box-shadow: 0 0 0 3px ${PALETTE.accentSoft};
}
.lp-input:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.lp-option {
  font-family: inherit;
  color: ${PALETTE.ink};
  background: ${PALETTE.cardAlt};
  border: 1.5px solid ${PALETTE.border};
  border-radius: 16px;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.05);
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease,
    border-color 0.15s ease;
  min-width: 0;
  min-height: 44px;
  text-align: left;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  -webkit-tap-highlight-color: transparent;
}
.lp-option[aria-pressed="true"] {
  background: ${PALETTE.accentSoft};
  border-color: ${PALETTE.accent};
  box-shadow: 0 4px 0 ${PALETTE.accentBorder};
}
.lp-option:active:not(:disabled) {
  transform: translateY(1px);
}
.lp-option:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  box-shadow: none;
}

.lp-kicker {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${PALETTE.muted};
  line-height: 1.2;
}
.lp-title {
  font-weight: 800;
  font-size: 15px;
  color: ${PALETTE.ink};
  line-height: 1.2;
  margin: 0;
}
.lp-hint {
  font-size: 12px;
  font-weight: 600;
  color: ${PALETTE.muted};
  line-height: 1.4;
  margin: 0;
}

/* Timer + progress ---------------------------------------------------------- */

.lp-timer-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 999px;
  font-weight: 900;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border: 1.5px solid ${PALETTE.borderStrong};
}
.lp-timer-pill--urgent {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  border-color: ${PALETTE.rust};
  animation: lpUrgentPulse 0.9s ease-in-out infinite;
}
.lp-timer-pill--paused {
  background: ${PALETTE.goldSoft};
  color: ${PALETTE.goldText};
  border-color: ${PALETTE.goldBorder};
}
.lp-progress-track {
  height: 8px;
  border-radius: 999px;
  background: ${PALETTE.cardAlt};
  border: 1px solid ${PALETTE.border};
  overflow: hidden;
  min-width: 0;
  width: 100%;
}
.lp-progress-fill {
  height: 100%;
  border-radius: 999px;
  background: ${PALETTE.accent};
  transition: width 0.12s linear;
}
.lp-progress-fill--urgent { background: ${PALETTE.terracotta}; }
.lp-progress-fill--paused { background: ${PALETTE.gold}; }
.lp-progress-fill--gold { background: ${PALETTE.gold}; }

/* Toggle switch row --------------------------------------------------------- */

.lp-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  min-height: 54px;
  border-radius: 16px;
  border: 1.5px solid ${PALETTE.border};
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.ink};
  cursor: pointer;
  font-family: inherit;
  text-align: left;
  transition: background 0.15s ease, border-color 0.15s ease;
  -webkit-tap-highlight-color: transparent;
}
.lp-toggle[aria-checked="true"] {
  background: ${PALETTE.accentSoft};
  border-color: ${PALETTE.accent};
}
.lp-toggle:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.lp-toggle__icon {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${PALETTE.card};
  color: ${PALETTE.muted};
  border: 1px solid ${PALETTE.border};
  flex-shrink: 0;
}
.lp-toggle[aria-checked="true"] .lp-toggle__icon {
  background: ${PALETTE.accent};
  color: #FFFFFF;
  border-color: ${PALETTE.accent};
}
.lp-toggle__track {
  width: 44px;
  height: 26px;
  border-radius: 999px;
  background: ${PALETTE.borderStrong};
  position: relative;
  flex-shrink: 0;
  transition: background 0.15s ease;
}
.lp-toggle[aria-checked="true"] .lp-toggle__track {
  background: ${PALETTE.accent};
}
.lp-toggle__thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #FFFFFF;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
  transition: left 0.15s ease;
}
.lp-toggle[aria-checked="true"] .lp-toggle__thumb {
  left: 20px;
}

/* Banners ------------------------------------------------------------------- */

.lp-banner {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1.5px solid ${PALETTE.border};
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.ink};
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.4;
  min-width: 0;
}
.lp-banner--gold {
  background: ${PALETTE.goldSoft};
  border-color: ${PALETTE.goldBorder};
  color: ${PALETTE.goldText};
}
.lp-banner--ember {
  background: ${PALETTE.accentSoft};
  border-color: ${PALETTE.accentBorder};
  color: ${PALETTE.accentStrong};
}
.lp-banner--jade {
  background: ${PALETTE.jadeSoft};
  border-color: ${PALETTE.jadeBorder};
  color: ${PALETTE.jade};
}
.lp-banner--dark {
  background: ${PALETTE.feltCard};
  border-color: ${PALETTE.feltBorder};
  color: ${PALETTE.feltText};
}

.lp-empty {
  background: ${PALETTE.cardAlt};
  border: 1px dashed ${PALETTE.borderStrong};
  border-radius: 14px;
  padding: 12px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${PALETTE.muted};
  line-height: 1.45;
  text-align: center;
}

/* Avatar wrappers ----------------------------------------------------------- */

.lp-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  padding: 0;
  line-height: 0;
  border: 2px solid var(--g-card, #FFFDF9);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}

/* -------------------------------------------------------------------------- */
/* ArenaScene — first-person scope viewport                                   */
/* -------------------------------------------------------------------------- */

.lp-arena-stage {
  position: relative;
  width: 100%;
  max-width: 100%;
  border-radius: 18px;
  overflow: hidden;
  border: 1.5px solid ${PALETTE.borderStrong};
  background: #10131f;
  box-shadow: 0 6px 18px rgba(15, 14, 24, 0.28);
  isolation: isolate;
  min-width: 0;
}
.lp-arena-stage--shake {
  animation: lpImpactShake 0.44s cubic-bezier(0.36, 0.07, 0.19, 0.97);
}
.lp-arena-svg {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 390 / 292;
}
.lp-arena-overlay {
  position: absolute;
  inset: 0;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  cursor: crosshair;
  z-index: 3;
}
.lp-arena-overlay--static {
  pointer-events: none;
  cursor: default;
}
.lp-arena-overlay--disabled {
  cursor: not-allowed;
  pointer-events: none;
}
.lp-aim-hotspot {
  position: absolute;
  background: transparent;
  border: 0;
  padding: 0;
  margin: 0;
  cursor: crosshair;
  -webkit-tap-highlight-color: transparent;
}
.lp-aim-hotspot:disabled {
  cursor: not-allowed;
}
.lp-arena-topbar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 4;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
  padding: 8px;
  pointer-events: none;
  flex-wrap: wrap;
}
.lp-arena-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.03em;
  line-height: 1.25;
  background: rgba(14, 12, 20, 0.78);
  color: #F7F1E6;
  border: 1px solid rgba(255, 255, 255, 0.2);
  backdrop-filter: blur(2px);
  max-width: 100%;
  min-width: 0;
  white-space: nowrap;
  flex-shrink: 0;
}
.lp-arena-pill--gold {
  background: rgba(160, 108, 12, 0.88);
  color: #FFF8E1;
  border-color: rgba(255, 224, 140, 0.55);
}
.lp-arena-pill--ember {
  background: rgba(148, 38, 16, 0.9);
  color: #FFF1EA;
  border-color: rgba(255, 174, 132, 0.6);
  animation: lpOverchargeGlow 1.15s ease-in-out infinite;
}
.lp-arena-pill--jade {
  background: rgba(11, 104, 82, 0.9);
  color: #EDFFF9;
  border-color: rgba(160, 244, 220, 0.55);
}
.lp-arena-hint {
  position: absolute;
  left: 50%;
  bottom: 8px;
  transform: translateX(-50%);
  z-index: 4;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(14, 12, 20, 0.8);
  color: #FBF5E9;
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  border: 1px solid rgba(255, 255, 255, 0.18);
  pointer-events: none;
  white-space: nowrap;
  max-width: calc(100% - 16px);
  overflow: hidden;
  text-overflow: ellipsis;
}
.lp-arena-cover-tag {
  position: absolute;
  left: 8px;
  bottom: 8px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(14, 12, 20, 0.74);
  color: #E8F4EF;
  font-size: 10px;
  font-weight: 800;
  border: 1px solid rgba(160, 244, 220, 0.35);
  pointer-events: none;
}
.lp-arena-stamp {
  position: absolute;
  left: 50%;
  top: 14%;
  transform: translateX(-50%) rotate(-3deg);
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 16px;
  border-radius: 12px;
  font-family: ${DISPLAY_FONT_STACK};
  font-weight: 900;
  font-size: clamp(17px, 5.2vw, 24px);
  letter-spacing: 0.01em;
  line-height: 1.1;
  color: #FFFFFF;
  text-align: center;
  white-space: nowrap;
  box-shadow: 0 5px 0 rgba(0, 0, 0, 0.28), 0 10px 24px rgba(0, 0, 0, 0.3);
  animation: lpStampIn 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.25) both;
  pointer-events: none;
}
.lp-arena-stamp--hit {
  background: linear-gradient(135deg, #0F8B6D, #0A6B53);
  border: 2px solid #B9F3E2;
}
.lp-arena-stamp--overcharge {
  background: linear-gradient(135deg, #C94124, #8A3B12);
  border: 2px solid #FFE9A8;
}
.lp-arena-stamp--miss {
  background: linear-gradient(135deg, #3B3742, #26222E);
  border: 2px solid rgba(255, 255, 255, 0.28);
  color: #F1ECF9;
}
.lp-arena-avatar-slot {
  position: absolute;
  z-index: 4;
  transform: translate(-50%, -50%);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}
.lp-arena-avatar-pop {
  width: clamp(42px, 12vw, 60px);
  height: clamp(42px, 12vw, 60px);
  border-radius: 50%;
  overflow: hidden;
  border: 3px solid ${PALETTE.gold};
  background: ${PALETTE.card};
  box-shadow: 0 0 0 3px rgba(18, 13, 11, 0.55), 0 8px 18px rgba(0, 0, 0, 0.45);
  animation: lpRevealPop 0.36s cubic-bezier(0.22, 1.2, 0.36, 1) both;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.lp-arena-avatar-pop--hit {
  border-color: #FFDF8C;
  box-shadow: 0 0 0 3px rgba(217, 79, 43, 0.9), 0 0 24px rgba(255, 176, 84, 0.85);
}
.lp-arena-smirk {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(14, 12, 20, 0.86);
  color: #FFE28A;
  font-size: 9.5px;
  font-weight: 900;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  border: 1px solid rgba(255, 226, 138, 0.45);
  animation: lpRevealPop 0.42s cubic-bezier(0.22, 1.2, 0.36, 1) both;
  white-space: nowrap;
}

/* SVG element animations ---------------------------------------------------- */

.lp-reticle-lock {
  transform-box: fill-box;
  transform-origin: center;
  animation: lpReticleLock 1.05s ease-in-out infinite;
}
.lp-reticle-overcharge {
  filter: drop-shadow(0 0 6px rgba(255, 170, 80, 0.95));
}
.lp-hot-frame {
  animation: lpHotGlow 1.5s ease-in-out infinite;
}
.lp-hot-glow {
  animation: lpHotGlow 1.5s ease-in-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}
.lp-hazard {
  animation: lpHazardScroll 1.1s linear infinite;
}
.lp-smoke {
  animation: lpSmokeShimmer 1.8s ease-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}
.lp-smoke--b {
  animation-delay: 0.6s;
}
.lp-smoke--c {
  animation-delay: 1.1s;
}
.lp-muzzle-flash {
  transform-box: fill-box;
  transform-origin: center;
  animation: lpMuzzleFlash 0.34s ease-out both;
}
.lp-tracer-beam {
  stroke-dasharray: 220;
  stroke-dashoffset: 220;
  animation: lpTracerStreak 0.52s cubic-bezier(0.16, 0.84, 0.44, 1) both;
}
.lp-tracer-beam--hit {
  filter: drop-shadow(0 0 5px rgba(255, 196, 92, 0.95));
}
.lp-tracer-beam--miss {
  filter: drop-shadow(0 0 4px rgba(226, 214, 196, 0.55));
}
.lp-impact-ring {
  transform-box: fill-box;
  transform-origin: center;
  animation: lpImpactRing 0.62s ease-out both;
}
.lp-impact-ring--b { animation-delay: 0.08s; }
.lp-impact-ring--c { animation-delay: 0.16s; }
.lp-impact-spark {
  transform-box: fill-box;
  transform-origin: center;
  animation: lpImpactSpark 0.48s ease-out both;
}
.lp-shatter {
  animation: lpShatterLines 0.55s ease-out both;
}
.lp-avatar-fade {
  animation: lpAvatarFade 0.3s ease-out both;
}
.lp-laser-line {
  stroke-dasharray: 5 7;
  animation: lpLaserPulse 1.4s linear infinite;
}

/* -------------------------------------------------------------------------- */
/* Rival selector, cover selector, tactical bar                               */
/* -------------------------------------------------------------------------- */

.lp-rival-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  min-width: 0;
  max-width: 100%;
}
.lp-rival-grid--many {
  grid-template-columns: 1fr;
}
.lp-rival-btn {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  min-height: 58px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  padding: 8px 9px;
  border-radius: 14px;
  border: 1.5px solid ${PALETTE.border};
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  cursor: pointer;
  font-family: inherit;
  text-align: left;
  transition: transform 0.08s ease, border-color 0.15s ease, background 0.15s ease;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.08);
  -webkit-tap-highlight-color: transparent;
}
.lp-rival-btn[aria-pressed="true"] {
  background: ${PALETTE.accentSoft};
  border-color: ${PALETTE.accent};
  box-shadow: 0 4px 0 ${PALETTE.accentBorder};
}
.lp-rival-btn:active {
  transform: translateY(1px);
}
.lp-rival-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
}
.lp-rival-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  min-width: 0;
  max-width: 100%;
}
.lp-rival-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 9.5px;
  font-weight: 800;
  line-height: 1.3;
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.muted};
  border: 1px solid ${PALETTE.border};
  max-width: 100%;
  min-width: 0;
  white-space: nowrap;
}
.lp-rival-chip__key {
  opacity: 0.8;
}
.lp-rival-btn--dossier {
  flex: 1 1 auto;
  max-width: 100%;
  min-width: 0;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  cursor: default;
  background: ${PALETTE.cardAlt};
  border-color: ${PALETTE.border};
  box-shadow: none;
}
.lp-peeks {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.lp-peek-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 3px;
  border-radius: 6px;
  font-size: 9.5px;
  font-weight: 900;
  line-height: 1;
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.muted};
  border: 1px solid ${PALETTE.border};
}
.lp-peek-dot--latest {
  background: ${PALETTE.accent};
  color: #FFFFFF;
  border-color: ${PALETTE.accent};
}
.lp-peek-dot--hot {
  background: ${PALETTE.gold};
  color: #1F1A17;
  border-color: ${PALETTE.goldStrong};
}
.lp-peek-dot--empty {
  opacity: 0.45;
  background: transparent;
  border-style: dashed;
}
.lp-peek-arrow {
  font-size: 9px;
  color: ${PALETTE.muted};
  line-height: 1;
}

.lp-cover-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  min-width: 0;
}
.lp-cover-btn {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 68px;
  padding: 8px 4px;
  border-radius: 15px;
  border: 1.5px solid ${PALETTE.borderStrong};
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  font-family: inherit;
  cursor: pointer;
  transition: transform 0.08s ease, background 0.15s ease, border-color 0.15s ease,
    box-shadow 0.15s ease;
  box-shadow: 0 3px 0 rgba(31, 26, 23, 0.1);
  min-width: 0;
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
}
.lp-cover-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: 0 1px 0 rgba(31, 26, 23, 0.1);
}
.lp-cover-btn[aria-pressed="true"] {
  background: var(--lp-accent);
  border-color: ${PALETTE.accentStrong};
  color: #FFFFFF;
  box-shadow: 0 5px 0 ${PALETTE.accentShadow}, 0 8px 14px rgba(217, 79, 43, 0.28);
  transform: translateY(-1px);
}
.lp-cover-btn[aria-pressed="true"] .lp-cover-letter {
  color: #FFFFFF;
}
.lp-cover-btn[aria-pressed="true"] .lp-cover-label {
  color: #FFFFFF;
  font-weight: 800;
}
.lp-cover-btn[aria-pressed="true"] .lp-cover-badge,
.lp-cover-btn[aria-pressed="true"] .lp-cover-badge--selected {
  background: #FFFFFF;
  color: #A9391D;
  border-color: #FFFFFF;
}
.lp-cover-btn--hot {
  border-color: ${PALETTE.gold};
  background: ${PALETTE.goldSoft};
  box-shadow: 0 3px 0 ${PALETTE.goldBorder};
}
.lp-cover-btn--hot[aria-pressed="true"] {
  background: var(--lp-accent);
  border-color: ${PALETTE.accentStrong};
  color: #FFFFFF;
  box-shadow: 0 5px 0 ${PALETTE.accentShadow}, 0 8px 14px rgba(217, 79, 43, 0.28);
  transform: translateY(-1px);
}
.lp-cover-btn--overheated,
.lp-cover-btn--overheated:disabled {
  background: repeating-linear-gradient(
    135deg,
    color-mix(in srgb, ${PALETTE.cardAlt} 88%, #D94F2B) 0 8px,
    ${PALETTE.cardAlt} 8px 16px
  );
  border-color: ${PALETTE.border};
  color: ${PALETTE.muted};
  opacity: 1;
  cursor: not-allowed;
  box-shadow: none;
}
.lp-cover-letter {
  font-family: ${DISPLAY_FONT_STACK};
  font-weight: 900;
  font-size: 21px;
  line-height: 1;
  letter-spacing: -0.01em;
}
.lp-cover-label {
  font-size: 10.5px;
  font-weight: 700;
  color: ${PALETTE.muted};
  line-height: 1.15;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-cover-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 9px;
  font-weight: 900;
  letter-spacing: 0.02em;
  line-height: 1.3;
  background: ${PALETTE.card};
  color: ${PALETTE.muted};
  border: 1px solid ${PALETTE.border};
  white-space: nowrap;
  max-width: 100%;
}
.lp-cover-badge--hot {
  background: ${PALETTE.gold};
  color: #1F1A17;
  border-color: ${PALETTE.goldStrong};
}
.lp-cover-badge--overheated {
  background: ${PALETTE.rust};
  color: #FFFFFF;
  border-color: ${PALETTE.rust};
}
.lp-cover-badge--selected {
  background: ${PALETTE.accent};
  color: #FFFFFF;
  border-color: ${PALETTE.accent};
}

.lp-tactical-bar {
  display: flex;
  align-items: stretch;
  gap: 8px;
  min-width: 0;
}
.lp-overcharge-btn {
  flex: 0 0 auto;
  min-width: 92px;
  max-width: 122px;
  min-height: 56px;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 6px 8px;
  border-radius: 15px;
  border: 1.5px solid ${PALETTE.goldBorder};
  background: ${PALETTE.card};
  color: ${PALETTE.goldText};
  font-family: inherit;
  font-weight: 900;
  font-size: 12px;
  cursor: pointer;
  box-shadow: 0 3px 0 rgba(31, 26, 23, 0.1);
  transition: transform 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  -webkit-tap-highlight-color: transparent;
  line-height: 1.15;
}
.lp-overcharge-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: none;
}
.lp-overcharge-btn--armed {
  background: linear-gradient(160deg, #9C3418 0%, #7A2A10 100%);
  color: #FFF9EC;
  border-color: ${PALETTE.accentStrong};
  box-shadow: 0 4px 0 ${PALETTE.accentShadow};
  animation: lpOverchargeGlow 1.2s ease-in-out infinite;
}
.lp-overcharge-btn--used,
.lp-overcharge-btn:disabled {
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.muted};
  border-color: ${PALETTE.border};
  cursor: not-allowed;
  opacity: 0.85;
  box-shadow: none;
  animation: none;
}
.lp-overcharge-btn--armed:disabled {
  background: linear-gradient(160deg, #9C3418 0%, #7A2A10 100%);
  color: #FFF9EC;
  border-color: ${PALETTE.accentStrong};
  opacity: 1;
  box-shadow: 0 3px 0 ${PALETTE.accentShadow};
  animation: none;
}
.lp-overcharge-sub {
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.03em;
  opacity: 1;
}

.lp-lock-btn {
  flex: 1 1 auto;
  min-height: 56px;
  max-width: 100%;
  font-size: 16px;
  font-weight: 900;
  letter-spacing: 0.02em;
  border-radius: 15px;
  padding: 10px 12px;
}
.lp-lock-btn > span {
  max-width: 100%;
  min-width: 0;
}
.lp-lock-btn--locked {
  background: ${PALETTE.jade};
  color: #FFFFFF;
  border-color: ${PALETTE.jadeStrong};
  box-shadow: 0 4px 0 ${PALETTE.jadeStrong};
}
.lp-lock-btn--locked:disabled {
  opacity: 1;
  cursor: default;
  background: ${PALETTE.jade};
  color: #FFFFFF;
  border-color: ${PALETTE.jadeStrong};
  box-shadow: 0 4px 0 ${PALETTE.jadeStrong};
}
.lp-lock-btn--update {
  background: ${PALETTE.gold};
  color: #1F1A17;
  border-color: ${PALETTE.goldStrong};
  box-shadow: 0 4px 0 ${PALETTE.goldStrong};
}
.lp-lock-btn__sub {
  display: block;
  max-width: 100%;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.03em;
  opacity: 0.9;
  margin-top: 1px;
  overflow-wrap: anywhere;
  white-space: normal;
}

.lp-gm-bar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1.5px dashed ${PALETTE.borderStrong};
  min-width: 0;
}

/* -------------------------------------------------------------------------- */
/* Reveal / podium / moderator panels                                         */
/* -------------------------------------------------------------------------- */

.lp-highlight-banner {
  background:
    linear-gradient(140deg, color-mix(in srgb, ${PALETTE.accent} 92%, #000000) 0%, ${PALETTE.rust} 58%, ${PALETTE.gold} 130%);
  color: #FFF8F1;
  border: 1.5px solid ${PALETTE.accentStrong};
  border-radius: 16px;
  padding: 12px 14px;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  box-shadow: 0 4px 0 ${PALETTE.accentShadow};
  animation: lpSlideUp 0.24s ease-out;
}
.lp-highlight-headline {
  font-family: ${DISPLAY_FONT_STACK};
  font-size: clamp(16px, 4.4vw, 20px);
  font-weight: 900;
  line-height: 1.15;
  margin: 0;
  color: #FFFFFF;
}
.lp-highlight-subline {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  margin: 3px 0 0;
  color: rgba(255, 248, 241, 0.9);
}

.lp-escape-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border-radius: 16px;
  border: 1.5px solid ${PALETTE.border};
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.ink};
  min-width: 0;
}
.lp-escape-card--jade {
  background: ${PALETTE.jadeSoft};
  border-color: ${PALETTE.jadeBorder};
}
.lp-escape-card--gold {
  background: ${PALETTE.goldSoft};
  border-color: ${PALETTE.goldBorder};
}
.lp-escape-card--ember {
  background: ${PALETTE.terracottaSoft};
  border-color: ${PALETTE.terracottaBorder};
}

.lp-incoming-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.lp-chip.lp-incoming-shot {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  width: 100%;
  max-width: 100%;
  padding: 6px 10px;
  border-radius: 12px;
  font-size: 11px;
  line-height: 1.35;
  white-space: normal;
  flex-shrink: 1;
}
.lp-incoming-shot > svg {
  flex-shrink: 0;
  margin-top: 2px;
}
.lp-incoming-shot__body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 0;
}
.lp-incoming-shot__name {
  font-weight: 800;
}
.lp-incoming-shot__detail {
  min-width: 0;
  overflow-wrap: anywhere;
}

.lp-reveal-action-bar {
  display: flex;
  align-items: stretch;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.lp-reveal-action-bar > .lp-btn {
  min-height: 52px;
}

.lp-delta-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.lp-delta-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px 4px 5px;
  border-radius: 999px;
  border: 1px solid ${PALETTE.border};
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  font-size: 11.5px;
  font-weight: 800;
  max-width: 100%;
  min-width: 0;
}
.lp-delta-pill--positive {
  background: ${PALETTE.jadeSoft};
  border-color: ${PALETTE.jadeBorder};
  color: ${PALETTE.jadeStrong};
}
.lp-delta-pill--me {
  border-color: ${PALETTE.accent};
  box-shadow: 0 0 0 1.5px ${PALETTE.accentSoft};
}
.lp-delta-pill__num {
  font-variant-numeric: tabular-nums;
  font-weight: 900;
}

.lp-team-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: 10px;
  min-width: 0;
}
.lp-team-cards--stack {
  grid-template-columns: 1fr;
}
.lp-team-card {
  background: ${PALETTE.card};
  border: 1.5px solid ${PALETTE.border};
  border-top: 5px solid ${PALETTE.borderStrong};
  border-radius: 14px;
  padding: 11px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}
.lp-team-card__score {
  font-family: ${DISPLAY_FONT_STACK};
  font-weight: 900;
  font-size: 24px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: ${PALETTE.ink};
}

.lp-standings-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}
.lp-standing-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 10px;
  border-radius: 13px;
  border: 1px solid ${PALETTE.border};
  background: ${PALETTE.card};
  min-width: 0;
}
.lp-standing-row--me {
  border-color: ${PALETTE.accent};
  background: ${PALETTE.accentSoft};
}
.lp-standing-rank {
  width: 26px;
  height: 26px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.muted};
  border: 1px solid ${PALETTE.border};
  flex-shrink: 0;
}
.lp-standing-rank--1 {
  background: ${PALETTE.gold};
  color: #1F1A17;
  border-color: ${PALETTE.goldStrong};
}

.lp-award-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 148px), 1fr));
  gap: 9px;
  min-width: 0;
}
.lp-award-card {
  background: ${PALETTE.card};
  border: 1.5px solid ${PALETTE.goldBorder};
  border-radius: 14px;
  padding: 11px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  position: relative;
  overflow: hidden;
}
.lp-award-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(90deg, ${PALETTE.gold}, ${PALETTE.accent});
}
.lp-award-title {
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${PALETTE.goldText};
}
.lp-award-name {
  font-family: ${DISPLAY_FONT_STACK};
  font-size: 16px;
  font-weight: 900;
  line-height: 1.15;
  color: ${PALETTE.ink};
}
.lp-award-stat {
  font-size: 11.5px;
  font-weight: 700;
  color: ${PALETTE.muted};
  line-height: 1.3;
}

.lp-podium-winner {
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(circle at 50% 0%, color-mix(in srgb, ${PALETTE.gold} 40%, transparent), transparent 62%),
    linear-gradient(170deg, ${PALETTE.card} 0%, color-mix(in srgb, ${PALETTE.card} 86%, ${PALETTE.gold}) 100%);
  border: 2px solid ${PALETTE.goldBorder};
  border-radius: 18px;
  padding: 16px 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
  min-width: 0;
}
.lp-podium-trophy {
  width: 50px;
  height: 50px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${PALETTE.gold};
  color: #1F1A17;
  border: 2px solid ${PALETTE.goldStrong};
  box-shadow: 0 4px 0 ${PALETTE.goldBorder};
  animation: lpFloat 2.8s ease-in-out infinite;
}

.lp-cheat-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.lp-cheat-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
}
.lp-cheat-icon {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid transparent;
}
.lp-cheat-icon--ember {
  background: ${PALETTE.accentSoft};
  color: ${PALETTE.accentStrong};
  border-color: ${PALETTE.accentBorder};
}
.lp-cheat-icon--gold {
  background: ${PALETTE.goldSoft};
  color: ${PALETTE.goldText};
  border-color: ${PALETTE.goldBorder};
}
.lp-cheat-icon--jade {
  background: ${PALETTE.jadeSoft};
  color: ${PALETTE.jade};
  border-color: ${PALETTE.jadeBorder};
}

.lp-sightline-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-radius: 12px;
  background: ${PALETTE.cardAlt};
  border: 1px solid ${PALETTE.border};
  font-size: 12px;
  font-weight: 700;
  color: ${PALETTE.ink};
  min-width: 0;
}

.lp-clock-big {
  font-family: ${DISPLAY_FONT_STACK};
  font-size: 44px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: ${PALETTE.ink};
  flex-shrink: 0;
}
.lp-clock-big--urgent { color: ${PALETTE.accent}; }
.lp-clock-big--paused { color: ${PALETTE.goldText}; }
.lp-clock-big--jade { color: ${PALETTE.jade}; }

/* Setup helpers ------------------------------------------------------------- */

.lp-option-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 158px), 1fr));
  gap: 10px;
  min-width: 0;
}
.lp-pack-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 168px), 1fr));
  gap: 10px;
  min-width: 0;
}
.lp-pill-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.lp-pill-btn {
  min-height: 40px;
  padding: 7px 12px;
  font-size: 12px;
  font-weight: 800;
  border-radius: 999px;
  border: 1.5px solid ${PALETTE.borderStrong};
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  cursor: pointer;
  font-family: inherit;
  line-height: 1.15;
  -webkit-tap-highlight-color: transparent;
}
.lp-pill-btn[aria-pressed="true"] {
  background: ${PALETTE.accent};
  border-color: ${PALETTE.accent};
  color: #FFFFFF;
}
.lp-pill-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.lp-pack-check {
  width: 18px;
  height: 18px;
  border-radius: 6px;
  border: 2px solid ${PALETTE.borderStrong};
  background: transparent;
  color: #FFFFFF;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}
.lp-option[aria-pressed="true"] .lp-pack-check {
  background: ${PALETTE.accent};
  border-color: ${PALETTE.accent};
}

/* -------------------------------------------------------------------------- */
/* Keyboard focus visibility                                                  */
/* -------------------------------------------------------------------------- */

.lp-scope button:focus-visible,
.lp-scope a:focus-visible,
.lp-scope input:focus-visible,
.lp-scope select:focus-visible,
.lp-scope textarea:focus-visible,
.lp-scope [tabindex]:focus-visible {
  outline: 3px solid var(--lp-focus, #D94F2B);
  outline-offset: 2px;
}
.lp-scope .lp-aim-hotspot:focus-visible {
  outline: 3px dashed #FFE28A;
  outline-offset: -4px;
}

/* -------------------------------------------------------------------------- */
/* Riso Party Zine overrides (higher specificity through html[data-theme])    */
/* -------------------------------------------------------------------------- */

html[data-theme="riso"] .lp-card {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 4px 4px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-card--arena {
  background:
    radial-gradient(circle at 88% -10%, color-mix(in srgb, #D94F2B 18%, transparent), transparent 55%),
    var(--g-card, #FFFFFF);
}
html[data-theme="riso"] .lp-card--arena::before {
  height: 6px;
  border-bottom: 2px solid var(--g-ink, #111111);
  background: repeating-linear-gradient(
    90deg,
    #D94F2B 0 14px,
    var(--g-ochre, #FFD400) 14px 28px,
    var(--g-sage, #0F8B6D) 28px 42px
  );
}
html[data-theme="riso"] .lp-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 10px;
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-btn:active:not(:disabled) {
  transform: translate(2px, 2px);
  box-shadow: 1px 1px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-btn-primary {
  background: var(--lp-accent);
  color: #FFFFFF;
}
html[data-theme="riso"] .lp-btn-ghost {
  background: var(--g-card, #FFFFFF);
  color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-btn-gold {
  background: var(--lp-gold);
  color: #111111;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-btn-jade {
  background: var(--lp-jade);
  color: #FFFFFF;
}
html[data-theme="riso"] .lp-btn-danger,
html[data-theme="riso"] .lp-btn-armed {
  background: var(--g-terracotta, #D4380D);
  color: #FFFFFF;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-icon-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 10px;
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-option,
html[data-theme="riso"] .lp-toggle {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-option[aria-pressed="true"],
html[data-theme="riso"] .lp-toggle[aria-checked="true"] {
  background: var(--lp-accent-soft);
}
html[data-theme="riso"] .lp-input {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 10px;
}
html[data-theme="riso"] .lp-chip {
  border-width: 1.5px;
  font-weight: 800;
}
html[data-theme="riso"] .lp-banner,
html[data-theme="riso"] .lp-delta-pill,
html[data-theme="riso"] .lp-team-card,
html[data-theme="riso"] .lp-standing-row,
html[data-theme="riso"] .lp-award-card,
html[data-theme="riso"] .lp-escape-card,
html[data-theme="riso"] .lp-podium-winner,
html[data-theme="riso"] .lp-sightline-item {
  border-width: 2px;
  border-color: var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-highlight-banner {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 4px 4px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-timer-pill {
  border: 1.5px solid var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-timer-pill--urgent {
  background: var(--g-terracotta, #D4380D);
  color: #FFFFFF;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-rival-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-rival-btn[aria-pressed="true"] {
  background: var(--lp-accent-soft);
  border-color: var(--lp-accent);
}
html[data-theme="riso"] .lp-rival-btn--dossier {
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-rival-chip {
  border-width: 1.5px;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-cover-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-cover-btn[aria-pressed="true"],
html[data-theme="riso"] .lp-cover-btn--hot[aria-pressed="true"] {
  background: var(--lp-accent);
  border-color: var(--g-ink, #111111);
  color: #FFFFFF;
  box-shadow: 4px 4px 0 var(--g-ink, #111111);
  transform: translate(-1px, -1px);
}
html[data-theme="riso"] .lp-cover-btn[aria-pressed="true"] .lp-cover-letter,
html[data-theme="riso"] .lp-cover-btn[aria-pressed="true"] .lp-cover-label {
  color: #FFFFFF;
}
html[data-theme="riso"] .lp-cover-btn[aria-pressed="true"] .lp-cover-badge,
html[data-theme="riso"] .lp-cover-btn[aria-pressed="true"] .lp-cover-badge--selected {
  background: #FFFFFF;
  color: #A9391D;
  border-color: #FFFFFF;
}
html[data-theme="riso"] .lp-cover-btn--hot {
  background: var(--lp-gold-soft);
  border-color: var(--lp-gold);
}
html[data-theme="riso"] .lp-cover-btn--overheated,
html[data-theme="riso"] .lp-cover-btn--overheated:disabled {
  background: repeating-linear-gradient(
    135deg,
    color-mix(in srgb, var(--lp-card-alt) 84%, #D94F2B) 0 8px,
    var(--lp-card-alt) 8px 16px
  );
  border-color: var(--g-ink, #111111);
  box-shadow: none;
}
html[data-theme="riso"] .lp-overcharge-btn {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 2px 2px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-overcharge-btn--armed {
  background: linear-gradient(160deg, var(--lp-gold) 0%, #D94F2B 100%);
  color: #111111;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-overcharge-btn--used,
html[data-theme="riso"] .lp-overcharge-btn:disabled {
  background: var(--g-card-alt, #EFE8D6);
  color: var(--g-muted, #4A4640);
  box-shadow: none;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-overcharge-btn--armed:disabled {
  background: linear-gradient(160deg, var(--lp-gold) 0%, #D94F2B 100%);
  color: #111111;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-lock-btn--locked,
html[data-theme="riso"] .lp-lock-btn--locked:disabled {
  opacity: 1;
  background: var(--lp-jade);
  color: #FFFFFF;
  border-color: var(--g-ink, #111111);
  box-shadow: 3px 3px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-lock-btn--update {
  background: var(--lp-gold);
  color: #111111;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-arena-stage {
  border: 2px solid var(--g-ink, #111111);
  border-radius: 12px;
  box-shadow: 4px 4px 0 var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-pill-btn {
  border: 1.5px solid var(--g-ink, #111111);
}
html[data-theme="riso"] .lp-pill-btn[aria-pressed="true"] {
  background: var(--lp-accent);
  border-color: var(--g-ink, #111111);
  color: #FFFFFF;
}
html[data-theme="riso"] .lp-empty {
  border: 2px dashed var(--g-ink, #111111);
  border-radius: 12px;
}

/* -------------------------------------------------------------------------- */
/* Keyframes (all prefixed lp*)                                               */
/* -------------------------------------------------------------------------- */

@keyframes lpReticleLock {
  0%, 100% { transform: scale(1); opacity: 0.92; }
  50% { transform: scale(1.09); opacity: 1; }
}
@keyframes lpMuzzleFlash {
  0% { transform: scale(0.35); opacity: 0; }
  22% { transform: scale(1.18); opacity: 1; }
  100% { transform: scale(1.7); opacity: 0; }
}
@keyframes lpTracerStreak {
  0% { stroke-dashoffset: 220; opacity: 0; }
  14% { opacity: 1; }
  56% { stroke-dashoffset: 0; opacity: 1; }
  100% { stroke-dashoffset: 0; opacity: 0; }
}
@keyframes lpImpactShake {
  0%, 100% { transform: translate(0, 0); }
  15% { transform: translate(-3px, 2px); }
  30% { transform: translate(3px, -2px); }
  45% { transform: translate(-2px, 1px); }
  60% { transform: translate(2px, -1px); }
  80% { transform: translate(-1px, 0); }
}
@keyframes lpImpactRing {
  0% { transform: scale(0.25); opacity: 0.95; }
  100% { transform: scale(1.75); opacity: 0; }
}
@keyframes lpImpactSpark {
  0% { transform: scale(0.4); opacity: 1; }
  100% { transform: scale(1.5); opacity: 0; }
}
@keyframes lpShatterLines {
  0% { opacity: 0; transform: scale(0.7); }
  35% { opacity: 1; transform: scale(1.03); }
  100% { opacity: 0.9; transform: scale(1); }
}
@keyframes lpAvatarFade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes lpHotGlow {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
@keyframes lpSmokeShimmer {
  0% { transform: translateY(0); opacity: 0.4; }
  55% { transform: translateY(-6px); opacity: 0.72; }
  100% { transform: translateY(-12px); opacity: 0; }
}
@keyframes lpHazardScroll {
  to { stroke-dashoffset: -24; }
}
@keyframes lpOverchargeGlow {
  0%, 100% { filter: brightness(1); }
  50% { filter: brightness(1.14); }
}
@keyframes lpRevealPop {
  0% { transform: translateY(14px) scale(0.72); opacity: 0; }
  58% { transform: translateY(-3px) scale(1.06); opacity: 1; }
  100% { transform: translateY(0) scale(1); opacity: 1; }
}
@keyframes lpStampIn {
  0% { transform: translateX(-50%) scale(1.55) rotate(-6deg); opacity: 0; }
  60% { transform: translateX(-50%) scale(0.95) rotate(-2deg); opacity: 1; }
  100% { transform: translateX(-50%) scale(1) rotate(-2deg); opacity: 1; }
}
@keyframes lpUrgentPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.05); }
}
@keyframes lpSlideUp {
  from { transform: translateY(10px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
@keyframes lpFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}
@keyframes lpLaserPulse {
  from { stroke-dashoffset: 24; }
  to { stroke-dashoffset: 0; }
}
@keyframes lpPop {
  0% { transform: scale(0.88); opacity: 0.4; }
  60% { transform: scale(1.03); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}
.lp-pop { animation: lpPop 0.24s ease-out both; }
.lp-slide-up { animation: lpSlideUp 0.22s ease-out both; }

/* -------------------------------------------------------------------------- */
/* Reduced motion                                                             */
/* -------------------------------------------------------------------------- */

@media (prefers-reduced-motion: reduce) {
  .lp-scope *,
  .lp-scope *::before,
  .lp-scope *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .lp-arena-stage--shake,
  .lp-reticle-lock,
  .lp-hot-frame,
  .lp-hot-glow,
  .lp-hazard,
  .lp-smoke,
  .lp-muzzle-flash,
  .lp-tracer-beam,
  .lp-impact-ring,
  .lp-impact-spark,
  .lp-shatter,
  .lp-arena-stamp,
  .lp-arena-avatar-pop,
  .lp-arena-smirk,
  .lp-highlight-banner,
  .lp-podium-trophy,
  .lp-pop,
  .lp-slide-up,
  .lp-timer-pill--urgent,
  .lp-overcharge-btn--armed,
  .lp-arena-pill--ember,
  .lp-laser-line {
    animation: none !important;
  }
  .lp-tracer-beam {
    stroke-dashoffset: 0 !important;
    opacity: 1 !important;
  }
  .lp-btn:active:not(:disabled),
  .lp-cover-btn:active:not(:disabled),
  .lp-rival-btn:active,
  .lp-icon-btn:active:not(:disabled),
  .lp-overcharge-btn:active:not(:disabled),
  .lp-option:active:not(:disabled) {
    transform: none !important;
  }
}
`;

/**
 * Inject the scoped `.lp-*` stylesheet exactly once into the document head.
 * Safe to call from any client component effect (and a no-op during SSR).
 */
export function ensureLastPeekTheme(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(LASTPEEK_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = LASTPEEK_STYLE_ID;
  style.textContent = LASTPEEK_CSS;
  document.head.appendChild(style);
}

/** Alias kept for callers that follow the `ensure...Styles` naming convention. */
export const ensureLastPeekStyles = ensureLastPeekTheme;

/* -------------------------------------------------------------------------- */
/* Shared tiny helpers used by client components                              */
/* -------------------------------------------------------------------------- */

export function formatLastPeekSeconds(remainingMs: number): string {
  return `${Math.max(0, Math.ceil(remainingMs / 1000))}s`;
}
