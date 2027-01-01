/**
 * Warm Tactile Tabletop visual language for Imposter.
 * Berry plum (#8A3B6B) is the signature accent, with sage for Crewmates and
 * terracotta for Imposter alerts. Dark club felt is reserved for the stage.
 */

export const PALETTE = {
  cream: "var(--g-cream, #FAF6EF)",
  card: "var(--g-card, #FFFDF9)",
  cardAlt: "var(--g-card-alt, #F5EEE3)",
  espresso: "var(--g-ink, #1F1A17)",
  ink: "var(--g-ink, #1F1A17)",
  muted: "var(--g-muted, #6F635A)",
  border: "var(--g-border, #E7DDCF)",
  borderStrong: "var(--g-border-strong, #D6C7B3)",
  sage: "var(--g-sage, #2D7A5E)",
  sageSoft: "var(--g-sage-soft, #E2F2EC)",
  terracotta: "var(--g-terracotta, #E05A3A)",
  terracottaSoft: "var(--g-terracotta-soft, #FBE8E2)",
  rust: "var(--g-rust, #B5442A)",
  ochre: "var(--g-ochre, #D99B26)",
  ochreSoft: "var(--g-ochre-soft, #FBF2DD)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E3ECF8)",
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  plumDeep: "var(--g-plum-deep, #6B2B51)",
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltCardAlt: "var(--g-felt-card-alt, #312820)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
} as const;

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif)';

export const IMPOSTER_CSS = `
.imposter-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.espresso};
  -webkit-font-smoothing: antialiased;
}
.imposter-scope *, .imposter-scope *::before, .imposter-scope *::after {
  box-sizing: border-box;
}
.imposter-tabular { font-variant-numeric: tabular-nums; }

.imposter-btn {
  font-family: inherit;
  font-weight: 700;
  border-radius: 16px;
  border: 1px solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  box-shadow: 0 4px 0 rgba(31, 26, 23, 0.16);
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.imposter-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: 0 1px 0 rgba(31, 26, 23, 0.16);
}
.imposter-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.08);
}
.imposter-btn-primary {
  background: ${PALETTE.plum};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.plumDeep};
}
.imposter-btn-sage {
  background: ${PALETTE.sage};
  color: #FFFFFF;
  box-shadow: 0 4px 0 #1F5B45;
}
.imposter-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  box-shadow: 0 4px 0 #B5442A;
}
.imposter-btn-ochre {
  background: ${PALETTE.ochre};
  color: var(--g-on-ochre, #ffffff);
  box-shadow: 0 4px 0 #A87518;
}
.imposter-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.espresso};
  border-color: ${PALETTE.borderStrong};
  box-shadow: 0 3px 0 rgba(31, 26, 23, 0.1);
}
.imposter-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: 0 4px 0 #16110E;
}

.imposter-chip {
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

.imposter-card {
  background: ${PALETTE.card};
  border: 1px solid ${PALETTE.border};
  border-radius: 22px;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.05), 0 12px 28px rgba(31, 26, 23, 0.06);
}

.imposter-felt {
  background:
    radial-gradient(circle at 18% 0%, rgba(138, 59, 107, 0.3), transparent 46%),
    radial-gradient(circle at 86% 12%, rgba(217, 155, 38, 0.12), transparent 40%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.imposter-felt-card {
  background: ${PALETTE.feltCard};
  border: 1px solid ${PALETTE.feltBorder};
  border-radius: 26px;
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.4);
}

@keyframes imposterPulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: #FF7A55; }
}
.imposter-clock-urgent {
  animation: imposterPulseUrgent 0.8s ease-in-out infinite;
}
@keyframes imposterPop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.imposter-pop { animation: imposterPop 0.28s ease-out; }

@keyframes imposterSlideUp {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.imposter-slide-up { animation: imposterSlideUp 0.22s ease-out; }

@keyframes imposterFlipIn {
  from { transform: rotateY(70deg) scale(0.96); opacity: 0.2; }
  to { transform: rotateY(0deg) scale(1); opacity: 1; }
}
.imposter-flip-in { animation: imposterFlipIn 0.32s ease-out; }

.imposter-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.imposter-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.borderStrong}; border-radius: 999px; }

.imposter-input {
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  color: inherit;
  background: ${PALETTE.card};
  border: 1px solid ${PALETTE.borderStrong};
  border-radius: 12px;
  padding: 8px 11px;
  outline: none;
  width: 100%;
}
.imposter-input:focus {
  border-color: ${PALETTE.plum};
  box-shadow: 0 0 0 3px rgba(138, 59, 107, 0.18);
}

/* Keyboard focus visibility */
.imposter-scope button:focus-visible,
.imposter-scope a:focus-visible,
.imposter-scope input:focus-visible,
.imposter-scope select:focus-visible,
.imposter-scope textarea:focus-visible,
.imposter-scope [tabindex]:focus-visible {
  outline: 3px solid ${PALETTE.plum};
  outline-offset: 2px;
}
.imposter-felt button:focus-visible,
.imposter-felt a:focus-visible,
.imposter-felt input:focus-visible,
.imposter-felt [tabindex]:focus-visible {
  outline-color: var(--g-felt-text, #F7F0E6);
}

/* Respect reduced-motion preferences */
@media (prefers-reduced-motion: reduce) {
  .imposter-scope *,
  .imposter-scope *::before,
  .imposter-scope *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .imposter-clock-urgent,
  .imposter-pop,
  .imposter-slide-up,
  .imposter-stamp,
  .imposter-grow-bar,
  .imposter-flip-in,
  .imposter-spin-letter,
  .imposter-shake,
  .imposter-float {
    animation: none !important;
  }
}
`;
