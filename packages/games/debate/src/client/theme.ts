/**
 * Warm Tactile Tabletop visual language for Debate.
 * Cobalt is the signature accent; sage = Agree/Valid, terracotta = Disagree/Not Buying It,
 * ochre = Unanimous Mic-Drop.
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
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E3ECF8)",
  cobaltBorder: "var(--g-cobalt-border, #BFD2EE)",
  cobaltDark: "var(--g-cobalt-dark, #1F4280)",
  sage: "var(--g-sage, #2D7A5E)",
  sageSoft: "var(--g-sage-soft, #E2F2EC)",
  sageBorder: "var(--g-sage-border, #BFE0D3)",
  terracotta: "var(--g-terracotta, #E05A3A)",
  terracottaSoft: "var(--g-terracotta-soft, #FBE8E2)",
  rust: "var(--g-rust, #B5442A)",
  terracottaBorder: "var(--g-terracotta-border, #F0BFB1)",
  ochre: "var(--g-ochre, #D99B26)",
  ochreSoft: "var(--g-ochre-soft, #FBF2DD)",
  ochreBorder: "var(--g-ochre-border, #EBD39A)",
  gold: "#F4D696",
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltCardAlt: "var(--g-felt-card-alt, #312820)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
} as const;

/** Dark ochre ink for unanimous-mic-drop stamps on light cards/chips (>= 6.2:1). */
export const UNANIMOUS_INK = "#7A5300";

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif)';

export const DEBATE_CSS = `
.debate-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
}
.debate-scope *, .debate-scope *::before, .debate-scope *::after {
  box-sizing: border-box;
}
.debate-tabular { font-variant-numeric: tabular-nums; }

.debate-btn {
  font-family: inherit;
  font-weight: 700;
  min-height: 40px;
  border-radius: 16px;
  border: 1px solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  box-shadow: 0 4px 0 rgba(31, 26, 23, 0.16);
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.debate-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: 0 1px 0 rgba(31, 26, 23, 0.16);
}
.debate-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.08);
}
.debate-btn-primary {
  background: ${PALETTE.cobalt};
  color: #FFFFFF;
  box-shadow: 0 4px 0 ${PALETTE.cobaltDark};
}
.debate-btn-sage {
  background: ${PALETTE.sage};
  color: #FFFFFF;
  box-shadow: 0 4px 0 #1F5B45;
}
.debate-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  box-shadow: 0 4px 0 #B5442A;
}
.debate-btn-ochre {
  background: ${PALETTE.ochre};
  color: var(--g-on-ochre, #ffffff);
  box-shadow: 0 4px 0 #A87518;
}
.debate-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  box-shadow: 0 3px 0 rgba(31, 26, 23, 0.1);
}
.debate-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: 0 4px 0 #16110E;
}

.debate-chip {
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

.debate-card {
  background: ${PALETTE.card};
  border: 1px solid ${PALETTE.border};
  border-radius: 22px;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.05), 0 12px 28px rgba(31, 26, 23, 0.06);
}

.debate-felt {
  background:
    radial-gradient(circle at 18% 0%, rgba(47, 93, 168, 0.24), transparent 46%),
    radial-gradient(circle at 86% 12%, rgba(217, 155, 38, 0.14), transparent 42%),
    radial-gradient(circle at 50% 100%, rgba(224, 90, 58, 0.1), transparent 48%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.debate-felt-card {
  background: ${PALETTE.feltCard};
  border: 1px solid ${PALETTE.feltBorder};
  border-radius: 26px;
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.4);
}

@keyframes debatePulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: #FF7A55; }
}
.debate-clock-urgent {
  animation: debatePulseUrgent 0.8s ease-in-out infinite;
}
@keyframes debatePop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.debate-pop { animation: debatePop 0.28s ease-out; }

@keyframes debateStamp {
  0% { transform: scale(1.18) rotate(-7deg); opacity: 0; }
  55% { transform: scale(0.96) rotate(-3deg); opacity: 1; }
  75% { transform: scale(1.02) rotate(-3deg); }
  100% { transform: scale(1) rotate(-3deg); opacity: 1; }
}
.debate-stamp { animation: debateStamp 0.42s cubic-bezier(0.2, 0.9, 0.3, 1.2); }
.debate-stamp-frame {
  width: 100%;
  max-width: 100%;
  overflow: hidden;
  display: flex;
  justify-content: center;
  padding: 2px 0;
}

@keyframes debateSlideUp {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.debate-slide-up { animation: debateSlideUp 0.22s ease-out; }

@keyframes debateGrowBar {
  from { width: 0%; }
}
.debate-grow-bar { animation: debateGrowBar 0.5s ease-out; }

.debate-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.debate-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.borderStrong}; border-radius: 999px; }

.debate-input {
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  color: inherit;
  background: ${PALETTE.card};
  border: 1px solid ${PALETTE.borderStrong};
  border-radius: 12px;
  padding: 8px 11px;
  min-height: 42px;
  outline: none;
  width: 100%;
}
.debate-input:focus {
  border-color: ${PALETTE.cobalt};
  box-shadow: 0 0 0 3px rgba(47, 93, 168, 0.18);
}

/* Keyboard focus visibility */
.debate-scope button:focus-visible,
.debate-scope a:focus-visible,
.debate-scope input:focus-visible,
.debate-scope select:focus-visible,
.debate-scope textarea:focus-visible,
.debate-scope [tabindex]:focus-visible {
  outline: 3px solid ${PALETTE.cobalt};
  outline-offset: 2px;
}
.debate-felt button:focus-visible,
.debate-felt a:focus-visible,
.debate-felt input:focus-visible,
.debate-felt [tabindex]:focus-visible {
  outline-color: var(--g-felt-text, #F7F0E6);
}

/* Respect reduced-motion preferences */
@media (prefers-reduced-motion: reduce) {
  .debate-scope *,
  .debate-scope *::before,
  .debate-scope *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .debate-clock-urgent,
  .debate-pop,
  .debate-slide-up,
  .debate-stamp,
  .debate-grow-bar,
  .debate-flip-in,
  .debate-spin-letter,
  .debate-shake,
  .debate-float {
    animation: none !important;
  }
}
`;
