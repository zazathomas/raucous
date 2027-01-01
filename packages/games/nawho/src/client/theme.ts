/**
 * Warm Tactile Tabletop visual language for Na Who?.
 * Ochre is the signature accent (crowns, winners, table-shaker energy);
 * sage = chill, terracotta = spicy, cobalt = cool secondary actions.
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
} as const;

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Plus Jakarta Sans", "Avenir Next", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif)';

export const DISPLAY_FONT_STACK =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", "Georgia", serif)';

export const NAWHO_CSS = `
.nawho-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
}
.nawho-scope *, .nawho-scope *::before, .nawho-scope *::after {
  box-sizing: border-box;
}
.nawho-tabular { font-variant-numeric: tabular-nums; }
.nawho-display { font-family: ${DISPLAY_FONT_STACK}; }

.nawho-btn {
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
.nawho-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(30, 24, 20, 0.14));
}
.nawho-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.nawho-scope :focus-visible {
  outline: 2px solid ${PALETTE.cobalt};
  outline-offset: 2px;
}
.nawho-felt :focus-visible {
  outline-color: ${PALETTE.stageOchre};
}
.nawho-btn-primary {
  background: ${PALETTE.cobalt};
  color: #FFFFFF;
}
.nawho-btn-sage {
  background: ${PALETTE.sageBtn};
  color: ${PALETTE.sageBtnText};
}
.nawho-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
}
.nawho-btn-ochre {
  background: ${PALETTE.ochre};
  color: ${PALETTE.onOchre};
}
.nawho-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
}
.nawho-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
}

.nawho-chip {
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

.nawho-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 22px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(30, 24, 20, 0.05), 0 12px 28px rgba(30, 24, 20, 0.06));
}

.nawho-input {
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  color: inherit;
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.borderStrong};
  border-radius: var(--g-radius-btn, 12px);
  padding: 8px 11px;
  outline: none;
  width: 100%;
}
.nawho-input:focus {
  border-color: ${PALETTE.cobalt};
  box-shadow: 0 0 0 3px rgba(47, 93, 168, 0.18);
}

.nawho-felt {
  background:
    radial-gradient(circle at 16% 0%, rgba(217, 155, 38, 0.26), transparent 46%),
    radial-gradient(circle at 86% 10%, rgba(224, 90, 58, 0.18), transparent 42%),
    radial-gradient(circle at 50% 100%, rgba(47, 93, 168, 0.14), transparent 50%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.nawho-felt .nawho-card {
  background: ${PALETTE.feltCard};
  border-color: ${PALETTE.feltBorder};
}
.nawho-felt-card {
  background: ${PALETTE.feltCard};
  border: var(--g-border-w, 1px) solid ${PALETTE.feltBorder};
  border-radius: calc(var(--g-radius-card, 22px) + 4px);
  box-shadow: var(--g-stage-card-shadow, 0 18px 44px rgba(0, 0, 0, 0.4));
}
.nawho-felt .nawho-btn-ghost {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorderStrong};
}

@keyframes nawhoPulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: #FF7A55; }
}
.nawho-clock-urgent {
  animation: nawhoPulseUrgent 0.8s ease-in-out infinite;
}
@keyframes nawhoPop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.nawho-pop { animation: nawhoPop 0.28s ease-out; }

@keyframes nawhoStamp {
  0% { transform: scale(1.7) rotate(-8deg); opacity: 0; }
  55% { transform: scale(0.94) rotate(-3deg); opacity: 1; }
  75% { transform: scale(1.03) rotate(-3deg); }
  100% { transform: scale(1) rotate(-3deg); opacity: 1; }
}
.nawho-stamp { animation: nawhoStamp 0.42s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

@keyframes nawhoSlideUp {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.nawho-slide-up { animation: nawhoSlideUp 0.22s ease-out; }

@keyframes nawhoGrowBar {
  from { width: 0%; }
}
.nawho-grow-bar { animation: nawhoGrowBar 0.55s cubic-bezier(0.2, 0.8, 0.2, 1); }

@keyframes nawhoCrownDrop {
  0% { transform: translateY(-18px) rotate(-12deg) scale(0.8); opacity: 0; }
  60% { transform: translateY(3px) rotate(4deg) scale(1.08); opacity: 1; }
  100% { transform: translateY(0) rotate(0deg) scale(1); opacity: 1; }
}
.nawho-crown-drop { animation: nawhoCrownDrop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

@keyframes nawhoDotPulse {
  0%, 80%, 100% { transform: scale(0.7); opacity: 0.35; }
  40% { transform: scale(1); opacity: 1; }
}
.nawho-dot-pulse { animation: nawhoDotPulse 1.2s ease-in-out infinite; }

.nawho-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.nawho-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.borderStrong}; border-radius: 999px; }

@media (prefers-reduced-motion: reduce) {
  .nawho-scope *,
  .nawho-scope *::before,
  .nawho-scope *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
}
`;
