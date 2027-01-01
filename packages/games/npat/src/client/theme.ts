/**
 * Warm Tactile Tabletop visual language for Name · Place · Animal · Thing.
 * Sage is the signature accent; terracotta = Cap!/struck, ochre = timer/lock-in,
 * cobalt = secondary info, felt = Big Screen stage.
 *
 * Every colour goes through the shared --g-* custom properties so both the
 * Sunlit Clubhouse and Riso Party Zine themes work seamlessly.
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
  sage: "var(--g-sage, #2D7A5E)",
  sageBtn: "var(--g-sage-btn, #2D7A5E)",
  sageBtnText: "var(--g-sage-btn-text, #FFFFFF)",
  sageSoft: "var(--g-sage-soft, #E2F2EC)",
  sageBorder: "var(--g-sage-border, #BFE0D3)",
  terracotta: "var(--g-terracotta, #E05A3A)",
  terracottaSoft: "var(--g-terracotta-soft, #FBE8E2)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  rust: "var(--g-rust, #B5442A)",
  ochre: "var(--g-ochre, #D99B26)",
  ochreSoft: "var(--g-ochre-soft, #FBF2DD)",
  ochreBorder: "var(--g-ochre-border, #EBD39A)",
  gold: "var(--g-stage-ochre, #F4D696)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E3ECF8)",
  cobaltBorder: "var(--g-cobalt-border, #BFD2EE)",
  cobaltDark: "var(--g-cobalt-dark, #1F4280)",
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltCardAlt: "var(--g-felt-card-alt, #312820)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
  stageSage: "var(--g-stage-sage, #57AE8E)",
  stageTerracotta: "var(--g-stage-terracotta, #E05A3A)",
  stageOchre: "var(--g-stage-ochre, #E7B44E)",
  stageCobalt: "var(--g-stage-cobalt, #7B9FE0)",
  stagePlum: "var(--g-stage-plum, #C27BA4)",
} as const;

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif)';

export const DISPLAY_FONT_STACK =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", "Georgia", serif)';

export const NPAT_CSS = `
.npat-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
}
.npat-scope *, .npat-scope *::before, .npat-scope *::after {
  box-sizing: border-box;
}
.npat-tabular { font-variant-numeric: tabular-nums; }
.npat-display { font-family: ${DISPLAY_FONT_STACK}; }

.npat-btn {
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
  gap: 7px;
}
.npat-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(31, 26, 23, 0.16));
}
.npat-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}
.npat-btn-primary {
  background: ${PALETTE.sageBtn};
  color: ${PALETTE.sageBtnText};
  box-shadow: 0 4px 0 var(--g-sage-shadow, #1F5B45);
}
.npat-btn-sage {
  background: ${PALETTE.sage};
  color: #FFFFFF;
  box-shadow: 0 4px 0 #1F5B45;
}
.npat-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.rust};
}
.npat-btn-ochre {
  background: ${PALETTE.ochre};
  color: var(--g-on-ochre, #ffffff);
  box-shadow: 0 4px 0 #A87518;
}
.npat-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  box-shadow: 0 3px 0 rgba(31, 26, 23, 0.1);
}
.npat-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: 0 4px 0 #16110E;
}

.npat-chip {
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

.npat-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 22px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(31, 26, 23, 0.05), 0 12px 28px rgba(31, 26, 23, 0.06));
}

.npat-felt {
  background:
    radial-gradient(circle at 18% 0%, rgba(45, 122, 94, 0.28), transparent 46%),
    radial-gradient(circle at 86% 12%, rgba(217, 155, 38, 0.15), transparent 42%),
    radial-gradient(circle at 50% 100%, rgba(224, 90, 58, 0.1), transparent 48%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.npat-felt-card {
  background: ${PALETTE.feltCard};
  border: var(--g-border-w, 1px) solid ${PALETTE.feltBorder};
  border-radius: var(--g-radius-card, 26px);
  box-shadow: var(--g-stage-card-shadow, 0 18px 44px rgba(0, 0, 0, 0.4));
}

.npat-input {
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
}
.npat-input::placeholder {
  color: ${PALETTE.muted};
  opacity: 1;
  font-weight: 500;
}
.npat-input:focus {
  border-color: ${PALETTE.sage};
  box-shadow: 0 0 0 3px ${PALETTE.sageSoft};
}
.npat-input:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

@keyframes npatPulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: ${PALETTE.terracotta}; }
}
.npat-clock-urgent {
  animation: npatPulseUrgent 0.8s ease-in-out infinite;
}
@keyframes npatPop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.npat-pop { animation: npatPop 0.28s ease-out; }

@keyframes npatSpinLetter {
  0% { transform: rotate(-14deg) scale(0.62); opacity: 0.25; filter: blur(5px); }
  40% { transform: rotate(10deg) scale(1.12); opacity: 1; filter: blur(0); }
  70% { transform: rotate(-5deg) scale(0.98); }
  100% { transform: rotate(0deg) scale(1); }
}
.npat-spin-letter { animation: npatSpinLetter 0.9s cubic-bezier(0.2, 0.9, 0.3, 1.15) infinite; }

@keyframes npatStamp {
  0% { transform: scale(1.7) rotate(-8deg); opacity: 0; }
  55% { transform: scale(0.94) rotate(-3deg); opacity: 1; }
  75% { transform: scale(1.03) rotate(-3deg); }
  100% { transform: scale(1) rotate(-3deg); opacity: 1; }
}
.npat-stamp { animation: npatStamp 0.42s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

@keyframes npatSlideUp {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.npat-slide-up { animation: npatSlideUp 0.22s ease-out; }

@keyframes npatGrowBar {
  from { width: 0%; }
}
.npat-grow-bar { animation: npatGrowBar 0.5s ease-out; }

@keyframes npatShake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-4px); }
  75% { transform: translateX(4px); }
}
.npat-shake { animation: npatShake 0.28s ease-in-out; }

@keyframes npatFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
.npat-float { animation: npatFloat 3s ease-in-out infinite; }

.npat-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.npat-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.borderStrong}; border-radius: 999px; }
.npat-felt .npat-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.feltBorder}; }

/* Keyboard focus visibility */
.npat-scope button:focus-visible,
.npat-scope a:focus-visible,
.npat-scope input:focus-visible,
.npat-scope select:focus-visible,
.npat-scope textarea:focus-visible,
.npat-scope [tabindex]:focus-visible {
  outline: 3px solid ${PALETTE.sage};
  outline-offset: 2px;
}
.npat-felt button:focus-visible,
.npat-felt a:focus-visible,
.npat-felt input:focus-visible,
.npat-felt [tabindex]:focus-visible {
  outline-color: var(--g-felt-text, #F7F0E6);
}

/* Respect reduced-motion preferences */
@media (prefers-reduced-motion: reduce) {
  .npat-scope *,
  .npat-scope *::before,
  .npat-scope *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .npat-clock-urgent,
  .npat-pop,
  .npat-slide-up,
  .npat-stamp,
  .npat-grow-bar,
  .npat-flip-in,
  .npat-spin-letter,
  .npat-shake,
  .npat-float {
    animation: none !important;
  }
}
`;
