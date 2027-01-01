/**
 * Do or Drink visual language: late-night party table with a crimson accent.
 * Every surface uses Raucous CSS custom properties with warm Clubhouse fallbacks
 * so both Sunlit Clubhouse and Riso Party Zine themes apply automatically.
 */

export const PALETTE = {
  cream: "var(--g-cream, #FBF7EE)",
  card: "var(--g-card, #FFFFFF)",
  cardAlt: "var(--g-card-alt, #F3ECDF)",
  ink: "var(--g-ink, #1E1814)",
  espresso: "var(--g-ink, #1E1814)",
  muted: "var(--g-muted, #6D6258)",
  border: "var(--g-border, #E3D9C8)",
  borderStrong: "var(--g-border-strong, #D0C2AE)",
  crimson: "var(--g-crimson, #C93B52)",
  crimsonDark: "var(--g-crimson-dark, #9E263C)",
  crimsonSoft: "var(--g-crimson-soft, #FBE4E8)",
  crimsonBorder: "var(--g-crimson-border, #F0B7C2)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E4EDF9)",
  cobaltBorder: "var(--g-cobalt-border, #BFD2EE)",
  cobaltDark: "var(--g-cobalt-dark, #1F4280)",
  sage: "var(--g-sage, #287458)",
  sageBtn: "var(--g-sage-btn, #287458)",
  sageBtnText: "var(--g-sage-btn-text, #FFFFFF)",
  sageSoft: "var(--g-sage-soft, #E3F2EC)",
  sageBorder: "var(--g-sage-border, #BFE0D3)",
  terracotta: "var(--g-terracotta, #DF5435)",
  terracottaSoft: "var(--g-terracotta-soft, #FCE9E3)",
  rust: "var(--g-rust, #B5442A)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  ochre: "var(--g-ochre, #D79A19)",
  onOchre: "var(--g-on-ochre, #ffffff)",
  ochreSoft: "var(--g-ochre-soft, #FCF1D6)",
  ochreBorder: "var(--g-ochre-border, #EBD39A)",
  gold: "var(--g-stage-ochre, #E7B44E)",
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  felt: "var(--g-felt, #1C1714)",
  feltCard: "var(--g-felt-card, #26201C)",
  feltCardAlt: "var(--g-felt-card-alt, #302822)",
  feltBorder: "var(--g-felt-border, #3D332B)",
  feltBorderStrong: "var(--g-felt-border-strong, rgba(247, 241, 232, 0.24))",
  feltText: "var(--g-felt-text, #F7F1E8)",
  feltMuted: "var(--g-felt-muted, #B8AEA3)",
  stageOchre: "var(--g-stage-ochre, #E7B44E)",
  stageSage: "var(--g-stage-sage, #57AE8E)",
  stageTerracotta: "var(--g-stage-terracotta, #DF5435)",
  stageCobalt: "var(--g-stage-cobalt, #7B9FE0)",
  stagePlum: "var(--g-stage-plum, #C27BA4)",
  stageCrimson: "var(--g-stage-crimson, #E8647A)",
} as const;

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Plus Jakarta Sans", "Avenir Next", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif)';

export const DISPLAY_FONT_STACK =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", "Georgia", serif)';

export const DOORDRINK_CSS = `
.doordrink-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
}
.doordrink-scope *, .doordrink-scope *::before, .doordrink-scope *::after {
  box-sizing: border-box;
}
.doordrink-tabular { font-variant-numeric: tabular-nums; }
.doordrink-display { font-family: ${DISPLAY_FONT_STACK}; }

.doordrink-btn {
  font-family: inherit;
  font-weight: 700;
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: var(--g-radius-btn, 16px);
  border: var(--g-border-w, 1px) solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  box-shadow: var(--g-btn-shadow, 0 4px 0 rgba(30, 24, 20, 0.16));
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.doordrink-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(30, 24, 20, 0.14));
}
.doordrink-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.doordrink-scope :focus-visible {
  outline: 2px solid ${PALETTE.crimson};
  outline-offset: 2px;
}
.doordrink-felt :focus-visible {
  outline-color: ${PALETTE.stageOchre};
}
.doordrink-btn-primary {
  background: ${PALETTE.crimson};
  color: #FFFFFF;
}
.doordrink-btn-sage {
  background: ${PALETTE.sageBtn};
  color: ${PALETTE.sageBtnText};
}
.doordrink-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
}
.doordrink-btn-ochre {
  background: ${PALETTE.ochre};
  color: ${PALETTE.onOchre};
}
.doordrink-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
}
.doordrink-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
}

.doordrink-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  border: 1px solid transparent;
  white-space: nowrap;
}
/* Dark TV stage chips stay readable at 10-foot viewing distance. */
.doordrink-felt .doordrink-chip {
  font-size: 13px;
}

.doordrink-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 22px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(30, 24, 20, 0.05), 0 12px 28px rgba(30, 24, 20, 0.06));
}

.doordrink-input {
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  color: inherit;
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.borderStrong};
  border-radius: var(--g-radius-btn, 12px);
  padding: 8px 11px;
  outline: none;
  width: 100%;
}
.doordrink-input:focus {
  border-color: ${PALETTE.crimson};
  box-shadow: 0 0 0 3px rgba(201, 59, 82, 0.18);
}

.doordrink-felt {
  background:
    radial-gradient(circle at 14% 0%, rgba(201, 59, 82, 0.32), transparent 46%),
    radial-gradient(circle at 86% 8%, rgba(231, 180, 78, 0.2), transparent 42%),
    radial-gradient(circle at 50% 100%, rgba(47, 93, 168, 0.16), transparent 50%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.doordrink-felt .doordrink-card {
  background: ${PALETTE.feltCard};
  border-color: ${PALETTE.feltBorder};
}
.doordrink-felt-card {
  background: ${PALETTE.feltCard};
  border: var(--g-border-w, 1px) solid ${PALETTE.feltBorder};
  border-radius: calc(var(--g-radius-card, 22px) + 4px);
  box-shadow: var(--g-stage-card-shadow, 0 18px 44px rgba(0, 0, 0, 0.4));
}
.doordrink-felt .doordrink-btn-ghost {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorderStrong};
}

@keyframes doordrinkPulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: #FF7A55; }
}
.doordrink-clock-urgent {
  animation: doordrinkPulseUrgent 0.8s ease-in-out infinite;
}
@keyframes doordrinkPop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.doordrink-pop { animation: doordrinkPop 0.28s ease-out; }

@keyframes doordrinkStamp {
  0% { transform: scale(1.7) rotate(-8deg); opacity: 0; }
  55% { transform: scale(0.94) rotate(-3deg); opacity: 1; }
  75% { transform: scale(1.03) rotate(-3deg); }
  100% { transform: scale(1) rotate(-3deg); opacity: 1; }
}
.doordrink-stamp { animation: doordrinkStamp 0.42s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

@keyframes doordrinkSlideUp {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.doordrink-slide-up { animation: doordrinkSlideUp 0.22s ease-out; }

@keyframes doordrinkGrowBar {
  from { width: 0%; }
}
.doordrink-grow-bar { animation: doordrinkGrowBar 0.55s cubic-bezier(0.2, 0.8, 0.2, 1); }

@keyframes doordrinkCrownDrop {
  0% { transform: translateY(-18px) rotate(-12deg) scale(0.8); opacity: 0; }
  60% { transform: translateY(3px) rotate(4deg) scale(1.08); opacity: 1; }
  100% { transform: translateY(0) rotate(0deg) scale(1); opacity: 1; }
}
.doordrink-crown-drop { animation: doordrinkCrownDrop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

@keyframes doordrinkDotPulse {
  0%, 80%, 100% { transform: scale(0.7); opacity: 0.35; }
  40% { transform: scale(1); opacity: 1; }
}
.doordrink-dot-pulse { animation: doordrinkDotPulse 1.2s ease-in-out infinite; }

.doordrink-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.doordrink-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.borderStrong}; border-radius: 999px; }

@media (prefers-reduced-motion: reduce) {
  .doordrink-scope *,
  .doordrink-scope *::before,
  .doordrink-scope *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
}
`;
