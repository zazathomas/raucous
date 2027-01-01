/**
 * On The Dial (Wavelength) visual language.
 * Vintage radio tuner meets clubhouse game show: coral/terracotta accent,
 * warm paper cards on phones, deep felt + glowing dial on the Big Screen.
 * Every token reads from `--g-*` so Sunlit Clubhouse and Riso Party Zine
 * both theme the game seamlessly.
 */

export const PALETTE = {
  cream: "var(--g-cream, #FAF6EF)",
  card: "var(--g-card, #FFFDF9)",
  cardAlt: "var(--g-card-alt, #F5EEE3)",
  ink: "var(--g-ink, #1F1A17)",
  espresso: "var(--g-ink, #1F1A17)",
  muted: "var(--g-muted, #6F635A)",
  border: "var(--g-border, #E7DDCF)",
  borderStrong: "var(--g-border-strong, #D6C7B3)",
  accent: "var(--g-terracotta, #E05A47)",
  terracotta: "var(--g-terracotta, #E05A47)",
  terracottaSoft: "var(--g-terracotta-soft, #FBE8E2)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  rust: "var(--g-rust, #B5442A)",
  dangerSoft: "var(--g-danger-soft, #F8E5E0)",
  sage: "var(--g-sage, #2D7A5E)",
  sageSoft: "var(--g-sage-soft, #E2F2EC)",
  sageBorder: "var(--g-sage-border, #BFE0D3)",
  sageBtn: "var(--g-sage-btn, #287458)",
  sageBtnText: "var(--g-sage-btn-text, #FFFFFF)",
  ochre: "var(--g-ochre, #D99B26)",
  ochreSoft: "var(--g-ochre-soft, #FBF2DD)",
  ochreBorder: "var(--g-ochre-border, #EBD39A)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E3ECF8)",
  cobaltBorder: "var(--g-cobalt-border, #BFD2EE)",
  cobaltDark: "var(--g-cobalt-dark, #1F4280)",
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  gold: "#F4D696",
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltCardAlt: "var(--g-felt-card-alt, #312820)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
  stageAccent: "var(--g-stage-terracotta, #F0775F)",
  stageSage: "var(--g-stage-sage, #57AE8E)",
  stageOchre: "var(--g-stage-ochre, #E7B44E)",
  stageCobalt: "var(--g-stage-cobalt, #7B9FE0)",
  stagePlum: "var(--g-stage-plum, #C27BA4)",
} as const;

/** Luminance-safe ink for team-colored chips (WCAG AA in both themes). */
const TEAM_CHIP_INK: Record<string, string> = {
  "#D99B26": "#111111",
  "#E05A3A": "#111111",
  "#2D7A5E": "#FFFFFF",
  "#2F5DA8": "#FFFFFF",
};

export function teamChipInk(hex: string | null | undefined): string {
  if (!hex) return "#FFFFFF";
  return TEAM_CHIP_INK[hex.toUpperCase()] ?? "#FFFFFF";
}

/** Dial ring colors for scoring zones (phone + dark TV). */
export const ZONE_COLORS = {
  near: "#D99B26",
  close: "#E07A3F",
  bullseye: "#E05A47",
  nearDark: "#B98420",
  closeDark: "#E79257",
  bullseyeDark: "#FF7A63",
} as const;

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif)';

export const FONT_DISPLAY =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif)';

export const WAVELENGTH_CSS = `
.wl-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
}
.wl-scope *, .wl-scope *::before, .wl-scope *::after {
  box-sizing: border-box;
}
.wl-tabular { font-variant-numeric: tabular-nums; }

.wl-btn {
  font-family: inherit;
  font-weight: 800;
  border-radius: var(--g-radius-btn, 16px);
  border: var(--g-border-w, 1px) solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  box-shadow: var(--g-btn-shadow, 0 4px 0 rgba(31, 26, 23, 0.16));
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.wl-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(31, 26, 23, 0.16));
}
.wl-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}
.wl-scope :focus-visible {
  outline: 2px solid ${PALETTE.accent};
  outline-offset: 2px;
}
.wl-felt :focus-visible {
  outline-color: ${PALETTE.stageOchre};
}
.wl-btn-primary {
  background: ${PALETTE.accent};
  color: #FFFFFF;
  border-color: ${PALETTE.terracottaBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #B5442A);
}
.wl-btn-sage {
  background: ${PALETTE.sageBtn};
  color: ${PALETTE.sageBtnText};
  border-color: ${PALETTE.sageBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #1F5B45);
}
.wl-btn-ochre {
  background: ${PALETTE.ochre};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.ochreBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #A87518);
}
.wl-btn-cobalt {
  background: ${PALETTE.cobalt};
  color: #FFFFFF;
  border-color: ${PALETTE.cobaltBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #1F4280);
}
.wl-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  box-shadow: var(--g-btn-shadow, 0 3px 0 rgba(31, 26, 23, 0.1));
}
.wl-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #16110E);
}

.wl-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  flex-shrink: 0;
  white-space: nowrap;
  border: 1px solid transparent;
  white-space: nowrap;
}

.wl-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 22px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(31, 26, 23, 0.05), 0 12px 28px rgba(31, 26, 23, 0.06));
}

.wl-felt {
  background:
    radial-gradient(circle at 18% 0%, rgba(224, 90, 71, 0.26), transparent 46%),
    radial-gradient(circle at 84% 10%, rgba(217, 155, 38, 0.16), transparent 44%),
    radial-gradient(circle at 50% 100%, rgba(45, 122, 94, 0.15), transparent 50%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.wl-felt-card {
  background: ${PALETTE.feltCard};
  border: var(--g-border-w, 1px) solid ${PALETTE.feltBorder};
  border-radius: 26px;
  box-shadow: var(--g-stage-card-shadow, 0 18px 44px rgba(0, 0, 0, 0.4));
}

.wl-input {
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  color: inherit;
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.borderStrong};
  border-radius: 12px;
  padding: 8px 11px;
  outline: none;
  width: 100%;
}
.wl-input:focus {
  border-color: ${PALETTE.accent};
  box-shadow: 0 0 0 3px rgba(224, 90, 71, 0.18);
}

/* Dial mechanics */
.wl-dial-svg {
  display: block;
  width: 100%;
  height: auto;
  touch-action: none;
  overflow: visible;
}
.wl-dial-hit {
  cursor: grab;
  touch-action: none;
}
.wl-dial-hit:active { cursor: grabbing; }

.wl-needle {
  transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1);
}
.wl-needle-instant {
  transition: none;
}

.wl-shutter-wing {
  transform-origin: center;
  transform-box: fill-box;
  transition: transform 0.72s cubic-bezier(0.18, 0.86, 0.28, 1), opacity 0.55s ease 0.12s;
}
.wl-shutter-open-left {
  transform: translateX(-82px) rotate(-5deg);
  opacity: 0;
}
.wl-shutter-open-right {
  transform: translateX(82px) rotate(5deg);
  opacity: 0;
}

.wl-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 44px;
  background: transparent;
  cursor: pointer;
}
.wl-range:focus {
  outline: none;
}
.wl-range::-webkit-slider-runnable-track {
  height: 8px;
  border-radius: 999px;
  background: ${PALETTE.cardAlt};
  border: 1px solid ${PALETTE.border};
}
.wl-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 30px;
  height: 30px;
  margin-top: -12px;
  border-radius: 50%;
  background: ${PALETTE.accent};
  border: 3px solid #FFFFFF;
  box-shadow: 0 3px 10px rgba(31, 26, 23, 0.28);
}
.wl-range::-moz-range-track {
  height: 8px;
  border-radius: 999px;
  background: ${PALETTE.cardAlt};
  border: 1px solid ${PALETTE.border};
}
.wl-range::-moz-range-thumb {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: ${PALETTE.accent};
  border: 3px solid #FFFFFF;
  box-shadow: 0 3px 10px rgba(31, 26, 23, 0.28);
}

@keyframes wlPulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: #FF7A63; }
}
.wl-clock-urgent { animation: wlPulseUrgent 0.8s ease-in-out infinite; }

@keyframes wlPop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.wl-pop { animation: wlPop 0.28s ease-out; }

@keyframes wlStamp {
  0% { transform: scale(1.7) rotate(-8deg); opacity: 0; }
  55% { transform: scale(0.94) rotate(-3deg); opacity: 1; }
  75% { transform: scale(1.03) rotate(-3deg); }
  100% { transform: scale(1) rotate(-3deg); opacity: 1; }
}
.wl-stamp { animation: wlStamp 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

@keyframes wlSlideUp {
  from { transform: translateY(22px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.wl-slide-up { animation: wlSlideUp 0.24s ease-out; }

@keyframes wlFlash {
  0% { opacity: 0; transform: translateY(-8px) scale(0.96); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
.wl-flash { animation: wlFlash 0.24s ease-out; }

@keyframes wlGlow {
  0%, 100% { filter: drop-shadow(0 0 4px rgba(224, 90, 71, 0.45)); }
  50% { filter: drop-shadow(0 0 18px rgba(255, 122, 99, 0.9)); }
}
.wl-glow { animation: wlGlow 1.6s ease-in-out infinite; }

@keyframes wlNeedleBob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3px); }
}
.wl-bob { animation: wlNeedleBob 1.4s ease-in-out infinite; }

@media (prefers-reduced-motion: reduce) {
  .wl-scope *,
  .wl-scope *::before,
  .wl-scope *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
  .wl-shutter-wing { transition: none !important; }
}
`;
