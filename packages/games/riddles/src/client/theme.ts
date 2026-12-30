/**
 * Riddle Me This visual language — Jester's Parchment & Zine.
 *
 * The signature accent is a royal jester purple (#6B3FA0) trimmed with
 * playful gold. Every surface, ink and border flows through the shared `--g-*`
 * custom properties so Sunlit Clubhouse gets warm parchment cards while Riso
 * Party Zine gets bold ink-offset cards with hot plum accents.
 */

export const RIDDLES_STYLE_ID = "raucous-riddles-styles";

export const PALETTE = {
  accent: "var(--rdl-accent, #6B3FA0)",
  accentStrong: "var(--rdl-accent-strong, #52307C)",
  accentSoft:
    "var(--rdl-accent-soft, color-mix(in srgb, #6B3FA0 12%, var(--g-card, #FFFFFF)))",
  accentBorder:
    "var(--rdl-accent-border, color-mix(in srgb, #6B3FA0 38%, var(--g-border, #E3D9C8)))",
  accentShadow: "var(--rdl-accent-shadow, #3B215C)",
  gold: "var(--rdl-gold, var(--g-ochre, #D99B26))",
  goldSoft: "var(--rdl-gold-soft, var(--g-ochre-soft, #FFF4D6))",
  goldBorder: "var(--rdl-gold-border, var(--g-ochre-border, #EBD39A))",
  goldText: "var(--rdl-gold-text, #8A6012)",
  cream: "var(--g-cream, #FBF7EE)",
  card: "var(--rdl-card, var(--g-card, #FFFFFF))",
  cardAlt: "var(--rdl-card-alt, var(--g-card-alt, #F3ECDF))",
  ink: "var(--rdl-ink, var(--g-ink, #1E1814))",
  inkSoft:
    "var(--rdl-ink-soft, var(--g-ink-soft, color-mix(in srgb, var(--g-ink, #1E1814) 82%, var(--g-muted, #6D6258))))",
  muted: "var(--rdl-muted, var(--g-ink-muted, var(--g-muted, #6D6258)))",
  border: "var(--rdl-border, var(--g-border, #E3D9C8))",
  borderStrong: "var(--rdl-border-strong, var(--g-border-strong, #D0C2AE))",
  sage: "var(--g-sage, #287458)",
  sageSoft: "var(--g-sage-soft, #E3F2EC)",
  sageBorder: "var(--g-sage-border, #BFE0D3)",
  terracotta: "var(--g-terracotta, #C94124)",
  terracottaSoft: "var(--g-terracotta-soft, #FCE9E3)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  rust: "var(--g-rust, #B5442A)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E4EDF9)",
  cobaltBorder: "var(--g-cobalt-border, #BFD2EE)",
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  danger: "var(--rdl-danger, var(--g-terracotta, #C94124))",
  dangerStrong: "var(--rdl-danger-strong, var(--g-rust, #B5442A))",
  dangerSoft: "var(--rdl-danger-soft, var(--g-terracotta-soft, #FCE9E3))",
  dangerBorder: "var(--rdl-danger-border, var(--g-terracotta-border, #F0BFB1))",
  success: "var(--rdl-success, var(--g-sage, #287458))",
  successSoft: "var(--rdl-success-soft, var(--g-sage-soft, #E3F2EC))",
  successBorder: "var(--rdl-success-border, var(--g-sage-border, #BFE0D3))",
} as const;

export const FONT_STACK =
  'var(--g-font-body, var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif))';

export const DISPLAY_FONT_STACK =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", "Georgia", serif)';

export const RIDDLES_CSS = `
.rdl-scope {
  --rdl-accent: #6B3FA0;
  --rdl-accent-strong: #52307C;
  --rdl-accent-soft: color-mix(in srgb, #6B3FA0 12%, var(--g-card, #FFFFFF));
  --rdl-accent-border: color-mix(in srgb, #6B3FA0 38%, var(--g-border, #E3D9C8));
  --rdl-accent-shadow: #3B215C;
  --rdl-focus: #6B3FA0;
  --rdl-gold: var(--g-ochre, #D99B26);
  --rdl-gold-soft: var(--g-ochre-soft, #FFF4D6);
  --rdl-gold-border: var(--g-ochre-border, #EBD39A);
  --rdl-gold-text: #8A6012;
  --rdl-card: var(--g-card, #FFFFFF);
  --rdl-card-alt: var(--g-card-alt, #F3ECDF);
  --rdl-ink: var(--g-ink, #1E1814);
  --rdl-ink-soft: var(--g-ink-soft, color-mix(in srgb, var(--g-ink, #1E1814) 82%, var(--g-muted, #6D6258)));
  --rdl-muted: var(--g-ink-muted, var(--g-muted, #6D6258));
  --rdl-border: var(--g-border, #E3D9C8);
  --rdl-border-strong: var(--g-border-strong, #D0C2AE);
  --rdl-danger: var(--g-terracotta, #C94124);
  --rdl-danger-strong: var(--g-rust, #B5442A);
  --rdl-danger-soft: var(--g-terracotta-soft, #FCE9E3);
  --rdl-danger-border: var(--g-terracotta-border, #F0BFB1);
  --rdl-success: var(--g-sage, #287458);
  --rdl-success-soft: var(--g-sage-soft, #E3F2EC);
  --rdl-success-border: var(--g-sage-border, #BFE0D3);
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
.rdl-scope *,
.rdl-scope *::before,
.rdl-scope *::after {
  box-sizing: border-box;
}
.rdl-tabular { font-variant-numeric: tabular-nums; }
.rdl-display { font-family: ${DISPLAY_FONT_STACK}; }
.rdl-wrap {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.rdl-nowrap { white-space: nowrap; }

/* Riso Party Zine overrides */
html[data-theme="riso"] .rdl-scope {
  --rdl-accent: var(--g-plum, #E33999);
  --rdl-accent-strong: #111111;
  --rdl-accent-soft: var(--g-plum-soft, #FCE0F1);
  --rdl-accent-border: #111111;
  --rdl-accent-shadow: #111111;
  --rdl-focus: #111111;
  --rdl-gold: var(--g-ochre, #FFD400);
  --rdl-gold-soft: var(--g-ochre-soft, #FFF4B8);
  --rdl-gold-border: var(--g-ochre-border, #111111);
  --rdl-gold-text: #111111;
  --rdl-card: var(--g-card, #FFFFFF);
  --rdl-card-alt: var(--g-card-alt, #EFE8D6);
  --rdl-ink: var(--g-ink, #111111);
  --rdl-muted: var(--g-muted, #4A4640);
  --rdl-border: var(--g-border, #111111);
  --rdl-border-strong: var(--g-border-strong, #111111);
}

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

.rdl-btn {
  font-family: inherit;
  font-weight: 700;
  min-height: 44px;
  border-radius: var(--g-radius-btn, 14px);
  border: var(--g-border-w, 1px) solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  box-shadow: var(--g-btn-shadow, 0 3px 0 rgba(30, 24, 20, 0.16));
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
.rdl-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(30, 24, 20, 0.14));
}
.rdl-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}
.rdl-btn-primary {
  background: ${PALETTE.accent};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.accentShadow};
}
.rdl-btn-primary:active:not(:disabled) {
  box-shadow: 0 1px 0 ${PALETTE.accentShadow};
}
.rdl-btn-gold {
  background: #F3C14B;
  color: #1E1814;
  border-color: #C79222;
  box-shadow: 0 4px 0 #A87518;
}
.rdl-btn-gold:active:not(:disabled) {
  box-shadow: 0 1px 0 #A87518;
}
.rdl-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  box-shadow: 0 3px 0 rgba(30, 24, 20, 0.08);
}
.rdl-btn-danger {
  background: ${PALETTE.danger};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.dangerStrong};
}
.rdl-btn-danger:active:not(:disabled) {
  box-shadow: 0 1px 0 ${PALETTE.dangerStrong};
}
.rdl-btn-armed {
  background: ${PALETTE.dangerStrong};
  color: #FFFFFF;
  border-color: ${PALETTE.gold};
  box-shadow: 0 4px 0 color-mix(in srgb, #7A2A16 85%, #000000);
}
.rdl-btn-armed:active:not(:disabled) {
  box-shadow: 0 1px 0 color-mix(in srgb, #7A2A16 85%, #000000);
}
.rdl-btn-dark {
  background: ${PALETTE.ink};
  color: var(--g-cream, #FBF7EE);
  border-color: transparent;
  box-shadow: 0 4px 0 color-mix(in srgb, #000000 55%, var(--g-ink, #1E1814));
}
.rdl-btn-dark:active:not(:disabled) {
  box-shadow: 0 1px 0 color-mix(in srgb, #000000 55%, var(--g-ink, #1E1814));
}

html[data-theme="riso"] .rdl-btn {
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 10px !important;
  box-shadow: 3px 3px 0 var(--g-ink, #111111) !important;
}
html[data-theme="riso"] .rdl-btn:active:not(:disabled) {
  transform: translate(2px, 2px) !important;
  box-shadow: 1px 1px 0 var(--g-ink, #111111) !important;
}
html[data-theme="riso"] .rdl-btn-primary {
  background: var(--rdl-accent);
  color: #111111;
}
html[data-theme="riso"] .rdl-btn-danger {
  background: var(--g-terracotta, #D4380D);
  color: #FFFFFF;
}
html[data-theme="riso"] .rdl-btn-armed {
  background: var(--g-terracotta, #D4380D);
  color: #FFFFFF;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .rdl-btn-gold {
  background: var(--g-ochre, #FFD400);
  color: #111111;
  border-color: var(--g-ink, #111111);
}
html[data-theme="riso"] .rdl-btn-dark {
  background: var(--g-ink, #111111);
  color: var(--g-cream, #F6F1E3);
}
html[data-theme="riso"] .rdl-btn[aria-pressed="true"] {
  background: var(--rdl-accent) !important;
  color: #111111 !important;
}

/* -------------------------------------------------------------------------- */
/* Surfaces, chips, inputs, option cards                                      */
/* -------------------------------------------------------------------------- */

.rdl-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 20px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(30, 24, 20, 0.05), 0 10px 26px rgba(30, 24, 20, 0.05));
  min-width: 0;
  max-width: 100%;
}
.rdl-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
  border: 1px solid transparent;
  max-width: 100%;
  min-width: 0;
  overflow-wrap: anywhere;
}
.rdl-input {
  font-family: inherit;
  font-size: 16px;
  font-weight: 700;
  color: ${PALETTE.ink};
  background: ${PALETTE.card};
  border: 1.5px solid ${PALETTE.borderStrong};
  border-radius: var(--g-radius-btn, 14px);
  padding: 11px 13px;
  outline: none;
  width: 100%;
  min-width: 0;
  min-height: 48px;
}
.rdl-input::placeholder {
  color: ${PALETTE.muted};
  opacity: 0.78;
  font-weight: 500;
}
.rdl-input:focus {
  border-color: ${PALETTE.accent};
  box-shadow: 0 0 0 3px ${PALETTE.accentSoft};
}
.rdl-input:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}
.rdl-option {
  font-family: inherit;
  color: ${PALETTE.ink};
  background: ${PALETTE.cardAlt};
  border: 1.5px solid ${PALETTE.border};
  border-radius: 16px;
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.05);
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  min-width: 0;
  min-height: 44px;
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}
.rdl-option[aria-pressed="true"] {
  background: ${PALETTE.accentSoft};
  border-color: ${PALETTE.accent};
  box-shadow: 0 4px 0 ${PALETTE.accentBorder};
}
.rdl-option:active:not(:disabled) {
  transform: translateY(1px);
}
.rdl-option:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  box-shadow: none;
}
html[data-theme="riso"] .rdl-card {
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 12px !important;
  box-shadow: 4px 4px 0 var(--g-ink, #111111) !important;
}
html[data-theme="riso"] .rdl-option {
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 12px !important;
  box-shadow: 3px 3px 0 var(--g-ink, #111111) !important;
}
html[data-theme="riso"] .rdl-option[aria-pressed="true"] {
  background: var(--rdl-accent-soft) !important;
}
html[data-theme="riso"] .rdl-chip {
  border-width: 1.5px;
  font-weight: 800;
}
html[data-theme="riso"] .rdl-input {
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 10px !important;
}

/* -------------------------------------------------------------------------- */
/* Jester riddle card & hero badge                                            */
/* -------------------------------------------------------------------------- */

.rdl-riddle-card {
  position: relative;
  overflow: hidden;
  background:
    linear-gradient(
      178deg,
      var(--rdl-card) 0%,
      color-mix(in srgb, var(--rdl-card) 93%, var(--rdl-gold)) 100%
    );
  border: 1.5px solid ${PALETTE.accentBorder};
  border-radius: var(--g-radius-card, 20px);
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.06), 0 12px 26px rgba(30, 24, 20, 0.08);
  padding: 19px 15px 14px;
  min-width: 0;
  max-width: 100%;
}
.rdl-riddle-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 6px;
  background: repeating-linear-gradient(
    90deg,
    ${PALETTE.accent} 0 16px,
    ${PALETTE.gold} 16px 32px
  );
  pointer-events: none;
}
html[data-theme="riso"] .rdl-riddle-card {
  background: var(--rdl-card);
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 12px !important;
  box-shadow: 5px 5px 0 var(--g-ink, #111111) !important;
}
html[data-theme="riso"] .rdl-riddle-card::before {
  height: 8px;
  background: repeating-linear-gradient(
    90deg,
    var(--rdl-accent) 0 14px,
    var(--g-ochre, #FFD400) 14px 28px
  );
  border-bottom: 2px solid var(--g-ink, #111111);
}

.rdl-joker-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: ${PALETTE.accentSoft};
  color: ${PALETTE.accentStrong};
  border: 2px solid ${PALETTE.accentBorder};
  box-shadow: 0 4px 0 ${PALETTE.accentBorder};
  flex-shrink: 0;
}
html[data-theme="riso"] .rdl-joker-badge {
  background: var(--g-ochre, #FFD400) !important;
  color: #111111 !important;
  border: 2px solid var(--g-ink, #111111) !important;
  box-shadow: 3px 3px 0 var(--g-ink, #111111) !important;
}

/* -------------------------------------------------------------------------- */
/* Turn / steal / paused / outcome banners                                    */
/* -------------------------------------------------------------------------- */

.rdl-turn-banner {
  background: ${PALETTE.accentSoft};
  border: 1.5px solid ${PALETTE.accentBorder};
  border-radius: 16px;
  color: ${PALETTE.ink};
  padding: 11px 13px;
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
}
.rdl-turn-banner--mine {
  border-color: ${PALETTE.accent};
  box-shadow: 0 3px 0 ${PALETTE.accentBorder};
}
html[data-theme="riso"] .rdl-turn-banner {
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 12px !important;
  box-shadow: 3px 3px 0 var(--g-ink, #111111) !important;
}
html[data-theme="riso"] .rdl-turn-banner--mine {
  background: var(--rdl-accent-soft);
}

.rdl-steal-banner {
  background: linear-gradient(135deg, ${PALETTE.danger}, ${PALETTE.dangerStrong});
  color: #FFFFFF;
  border: 1.5px solid ${PALETTE.dangerStrong};
  border-radius: 18px;
  box-shadow: 0 4px 0 color-mix(in srgb, #7A2A16 70%, transparent);
  padding: 12px 13px;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  animation: rdlStealPulse 1.7s ease-in-out infinite;
}
html[data-theme="riso"] .rdl-steal-banner {
  background: var(--g-terracotta, #D4380D);
  color: #FFFFFF;
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 12px !important;
  box-shadow: 4px 4px 0 var(--g-ink, #111111) !important;
}

.rdl-paused-banner {
  background: ${PALETTE.goldSoft};
  border: 1.5px solid ${PALETTE.goldBorder};
  color: ${PALETTE.goldText};
  border-radius: 16px;
  padding: 12px 13px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
}
html[data-theme="riso"] .rdl-paused-banner {
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 12px !important;
  box-shadow: 3px 3px 0 var(--g-ink, #111111) !important;
}

.rdl-outcome {
  border-radius: 18px;
  border: 1.5px solid ${PALETTE.border};
  padding: 12px 13px;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}
.rdl-outcome--solved {
  background: ${PALETTE.successSoft};
  border-color: ${PALETTE.successBorder};
  color: ${PALETTE.success};
}
.rdl-outcome--stolen {
  background: ${PALETTE.dangerSoft};
  border-color: ${PALETTE.dangerBorder};
  color: ${PALETTE.danger};
}
.rdl-outcome--unsolved {
  background: ${PALETTE.accentSoft};
  border-color: ${PALETTE.accentBorder};
  color: ${PALETTE.accentStrong};
}
.rdl-outcome--skipped {
  background: ${PALETTE.cardAlt};
  border-color: ${PALETTE.border};
  color: ${PALETTE.muted};
}
html[data-theme="riso"] .rdl-outcome {
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 12px !important;
  box-shadow: 3px 3px 0 var(--g-ink, #111111) !important;
}

/* -------------------------------------------------------------------------- */
/* Joker's clue, spoiler card, attempts, timers                               */
/* -------------------------------------------------------------------------- */

.rdl-clue {
  background: ${PALETTE.goldSoft};
  border: 1.5px dashed ${PALETTE.goldBorder};
  border-radius: 14px;
  color: ${PALETTE.ink};
  padding: 10px 12px;
  min-width: 0;
}
html[data-theme="riso"] .rdl-clue {
  background: var(--g-ochre-soft, #FFF4B8);
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 10px !important;
}

.rdl-spoiler-card {
  background:
    linear-gradient(
      180deg,
      var(--rdl-card) 0%,
      color-mix(in srgb, var(--rdl-card) 72%, var(--rdl-gold-soft)) 100%
    );
  border: 2px dashed ${PALETTE.goldBorder};
  border-radius: var(--g-radius-card, 20px);
  box-shadow: 0 2px 0 rgba(30, 24, 20, 0.05);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
html[data-theme="riso"] .rdl-spoiler-card {
  background: var(--g-ochre-soft, #FFF4B8);
  border: 2px solid var(--g-ink, #111111) !important;
  border-radius: 12px !important;
  box-shadow: 4px 4px 0 var(--g-ink, #111111) !important;
}

.rdl-attempt-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  border: 1px solid ${PALETTE.border};
  background: ${PALETTE.cardAlt};
  color: ${PALETTE.ink};
  max-width: 100%;
  min-width: 0;
  overflow-wrap: anywhere;
}
.rdl-attempt-chip--wrong .rdl-attempt-guess {
  text-decoration: line-through;
  opacity: 0.82;
}
.rdl-attempt-chip--pass {
  background: ${PALETTE.goldSoft};
  border-color: ${PALETTE.goldBorder};
  color: ${PALETTE.goldText};
}
.rdl-attempt-chip--timeout {
  background: ${PALETTE.dangerSoft};
  border-color: ${PALETTE.dangerBorder};
  color: ${PALETTE.rust};
}
.rdl-attempt-chip--correct,
.rdl-attempt-chip--override {
  background: ${PALETTE.successSoft};
  border-color: ${PALETTE.successBorder};
  color: ${PALETTE.success};
}
html[data-theme="riso"] .rdl-attempt-chip {
  border: 1.5px solid var(--g-ink, #111111) !important;
}
html[data-theme="riso"] .rdl-attempt-chip--pass {
  background: var(--g-ochre-soft, #FFF4B8);
  color: #111111;
}

.rdl-timer-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 999px;
  font-weight: 800;
  font-size: 13px;
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border: 1.5px solid ${PALETTE.borderStrong};
}
.rdl-timer-pill--urgent {
  background: ${PALETTE.danger};
  color: #FFFFFF;
  border-color: ${PALETTE.dangerStrong};
  animation: rdlUrgentPulse 0.9s ease-in-out infinite;
}
html[data-theme="riso"] .rdl-timer-pill {
  border: 1.5px solid var(--g-ink, #111111) !important;
}
html[data-theme="riso"] .rdl-timer-pill--urgent {
  background: var(--g-terracotta, #D4380D);
  color: #FFFFFF;
  border-color: var(--g-ink, #111111) !important;
}

.rdl-progress-track {
  height: 6px;
  border-radius: 999px;
  background: ${PALETTE.cardAlt};
  border: 1px solid ${PALETTE.border};
  overflow: hidden;
  min-width: 0;
}
.rdl-progress-fill {
  height: 100%;
  border-radius: 999px;
  background: ${PALETTE.accent};
  transition: width 0.12s linear;
}
.rdl-progress-fill--urgent {
  background: ${PALETTE.danger};
}

/* -------------------------------------------------------------------------- */
/* Animations                                                                 */
/* -------------------------------------------------------------------------- */

@keyframes rdlPop {
  0% { transform: scale(0.86); opacity: 0.35; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.rdl-pop { animation: rdlPop 0.26s ease-out; }
@keyframes rdlSlideUp {
  from { transform: translateY(12px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.rdl-slide-up { animation: rdlSlideUp 0.22s ease-out; }
@keyframes rdlFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}
.rdl-float { animation: rdlFloat 2.8s ease-in-out infinite; }
@keyframes rdlStealPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.012); }
}
@keyframes rdlUrgentPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.06); }
}
@keyframes rdlStamp {
  0% { transform: scale(1.4) rotate(-5deg); opacity: 0; }
  60% { transform: scale(0.96) rotate(-2deg); opacity: 1; }
  100% { transform: scale(1) rotate(-2deg); opacity: 1; }
}
.rdl-stamp { animation: rdlStamp 0.36s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

/* -------------------------------------------------------------------------- */
/* Scrollbars                                                                 */
/* -------------------------------------------------------------------------- */

.rdl-scroll::-webkit-scrollbar { width: 7px; height: 7px; }
.rdl-scroll::-webkit-scrollbar-thumb {
  background: ${PALETTE.borderStrong};
  border-radius: 999px;
}

/* -------------------------------------------------------------------------- */
/* Keyboard focus visibility                                                  */
/* -------------------------------------------------------------------------- */

.rdl-scope button:focus-visible,
.rdl-scope a:focus-visible,
.rdl-scope select:focus-visible,
.rdl-scope textarea:focus-visible,
.rdl-scope [tabindex]:focus-visible {
  outline: 3px solid var(--rdl-focus);
  outline-offset: 2px;
}
.rdl-scope input:focus-visible {
  outline: 3px solid var(--rdl-focus);
  outline-offset: 2px;
}

/* -------------------------------------------------------------------------- */
/* Reduced motion                                                             */
/* -------------------------------------------------------------------------- */

@media (prefers-reduced-motion: reduce) {
  .rdl-scope *,
  .rdl-scope *::before,
  .rdl-scope *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .rdl-pop,
  .rdl-slide-up,
  .rdl-float,
  .rdl-steal-banner,
  .rdl-timer-pill--urgent,
  .rdl-stamp {
    animation: none !important;
  }
  .rdl-btn:active:not(:disabled),
  .rdl-option:active:not(:disabled) {
    transform: none !important;
  }
}
`;

/**
 * Inject the scoped `.rdl-*` stylesheet exactly once into the document head.
 * Safe to call from any client component effect (and a no-op during SSR).
 */
export function ensureRiddlesStyles(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(RIDDLES_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = RIDDLES_STYLE_ID;
  style.textContent = RIDDLES_CSS;
  document.head.appendChild(style);
}
