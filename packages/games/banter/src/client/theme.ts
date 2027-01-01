/**
 * Banter Battle visual language — "Naija caption clash" edition of the
 * Warm Tactile Tabletop system. Plum is Banter's signature accent; sage marks
 * wins/votes, ochre marks the double-points Grand Finale & knockouts.
 *
 * Every token reads a `--g-*` custom property (with a Sunlit Clubhouse
 * fallback) so both Sunlit Clubhouse and Riso Party Zine themes work.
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
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  plumDeep: "var(--g-plum-deep, #6B2B51)",
  plumBorder: "var(--g-border-strong, #D0C2AE)",
  sage: "var(--g-sage, #287458)",
  sageBtn: "var(--g-sage-btn, #287458)",
  sageBtnText: "var(--g-sage-btn-text, #FFFFFF)",
  sageSoft: "var(--g-sage-soft, #E3F2EC)",
  sageBorder: "var(--g-sage-border, #BFE0D3)",
  terracotta: "var(--g-terracotta, #DF5435)",
  terracottaSoft: "var(--g-terracotta-soft, #FCE9E3)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  rust: "var(--g-rust, #B5442A)",
  dangerSoft: "var(--g-danger-soft, #F8E5E0)",
  ochre: "var(--g-ochre, #D79A19)",
  onOchre: "var(--g-on-ochre, #ffffff)",
  ochreSoft: "var(--g-ochre-soft, #FCF1D6)",
  ochreBorder: "var(--g-ochre-border, #EBD39A)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E4EDF9)",
  cobaltBorder: "var(--g-cobalt-border, #BFD2EE)",
  cobaltDark: "var(--g-cobalt-dark, #1F4280)",
  gold: "var(--g-ochre, #D79A19)",
  felt: "var(--g-felt, #1C1714)",
  feltCard: "var(--g-felt-card, #26201C)",
  feltCardAlt: "var(--g-felt-card-alt, #302822)",
  feltBorder: "var(--g-felt-border, #3D332B)",
  feltBorderStrong: "var(--g-felt-border-strong, rgba(247, 241, 232, 0.24))",
  feltText: "var(--g-felt-text, #F7F1E8)",
  feltMuted: "var(--g-felt-muted, #B8AEA3)",
  stageTerracotta: "var(--g-stage-terracotta, #DF5435)",
  stageSage: "var(--g-stage-sage, #57AE8E)",
  stageOchre: "var(--g-stage-ochre, #E7B44E)",
  stageCobalt: "var(--g-stage-cobalt, #7B9FE0)",
  stagePlum: "var(--g-stage-plum, #C27BA4)",
} as const;

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif)';

export const DISPLAY_FONT =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", "Georgia", serif)';

export const BANTER_CSS = `
.banter-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
}
.banter-scope *, .banter-scope *::before, .banter-scope *::after {
  box-sizing: border-box;
}
.banter-tabular { font-variant-numeric: tabular-nums; }
.banter-display { font-family: ${DISPLAY_FONT}; letter-spacing: -0.015em; }

.banter-btn {
  font-family: inherit;
  font-weight: 700;
  min-height: 40px;
  border-radius: var(--g-radius-btn, 16px);
  border: var(--g-border-w, 1px) solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  box-shadow: var(--g-btn-shadow, 0 4px 0 rgba(31, 26, 23, 0.16));
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.banter-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(31, 26, 23, 0.16));
}
.banter-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: var(--g-btn-shadow-active, 0 2px 0 rgba(31, 26, 23, 0.08));
}
.banter-scope :focus-visible {
  outline: 2px solid ${PALETTE.plum};
  outline-offset: 2px;
}
.banter-felt :focus-visible {
  outline-color: ${PALETTE.stageOchre};
}
.banter-btn-primary {
  background: ${PALETTE.plum};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.plumDeep};
}
.banter-btn-sage {
  background: ${PALETTE.sageBtn};
  color: ${PALETTE.sageBtnText};
  box-shadow: 0 4px 0 color-mix(in srgb, ${PALETTE.sageBtn} 70%, #000);
}
.banter-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.rust};
}
.banter-btn-ochre {
  background: ${PALETTE.ochre};
  color: ${PALETTE.onOchre};
  box-shadow: 0 4px 0 color-mix(in srgb, ${PALETTE.ochre} 68%, #000);
}
.banter-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  box-shadow: var(--g-btn-shadow, 0 3px 0 rgba(31, 26, 23, 0.1));
}
.banter-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: 0 4px 0 #16110E;
}

.banter-chip {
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

.banter-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 22px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(31, 26, 23, 0.05), 0 12px 28px rgba(31, 26, 23, 0.06));
}

.banter-felt {
  background:
    radial-gradient(circle at 16% 0%, rgba(138, 59, 107, 0.3), transparent 46%),
    radial-gradient(circle at 86% 10%, rgba(215, 154, 25, 0.16), transparent 42%),
    radial-gradient(circle at 50% 100%, rgba(47, 93, 168, 0.12), transparent 48%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.banter-felt-card {
  background: ${PALETTE.feltCard};
  border: var(--g-border-w, 1px) solid ${PALETTE.feltBorder};
  border-radius: var(--g-radius-card, 26px);
  box-shadow: var(--g-stage-card-shadow, 0 18px 44px rgba(0, 0, 0, 0.4));
}

.banter-input {
  font-family: inherit;
  font-size: 15px;
  font-weight: 600;
  color: inherit;
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.borderStrong};
  border-radius: 14px;
  padding: 10px 12px;
  outline: none;
  width: 100%;
  line-height: 1.4;
}
.banter-input::placeholder {
  color: ${PALETTE.muted};
  opacity: 1;
}
.banter-input:focus {
  border-color: ${PALETTE.plum};
  box-shadow: 0 0 0 3px color-mix(in srgb, ${PALETTE.plum} 22%, transparent);
}

@keyframes banterPulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: #FF7A55; }
}
.banter-clock-urgent {
  animation: banterPulseUrgent 0.8s ease-in-out infinite;
}
@keyframes banterPop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.banter-pop { animation: banterPop 0.28s ease-out; }

@keyframes banterStamp {
  0% { transform: scale(1.7) rotate(-8deg); opacity: 0; }
  55% { transform: scale(0.94) rotate(-3deg); opacity: 1; }
  75% { transform: scale(1.03) rotate(-3deg); }
  100% { transform: scale(1) rotate(-3deg); opacity: 1; }
}
.banter-stamp { animation: banterStamp 0.42s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

@keyframes banterSlideUp {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.banter-slide-up { animation: banterSlideUp 0.22s ease-out; }

@keyframes banterGrowBar {
  from { width: 0%; }
}
.banter-grow-bar { animation: banterGrowBar 0.5s ease-out; }

.banter-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.banter-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.borderStrong}; border-radius: 999px; }

@media (prefers-reduced-motion: reduce) {
  .banter-scope *,
  .banter-scope *::before,
  .banter-scope *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
}
`;
