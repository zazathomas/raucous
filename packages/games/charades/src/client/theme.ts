/**
 * Warm Tactile Tabletop visual language for Charades.
 * Shared tokens + a small self-contained stylesheet so the game renders
 * beautifully even without any external CSS framework.
 */

export const PALETTE = {
  cream: "var(--g-cream, #FAF6EF)",
  card: "var(--g-card, #FFFDF9)",
  cardAlt: "var(--g-card-alt, #F5EEE3)",
  espresso: "var(--g-ink, #1F1A17)",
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
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltCardAlt: "var(--g-felt-card-alt, #312820)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
} as const;

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif)';

export const CHARADES_CSS = `
.charades-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.espresso};
  -webkit-font-smoothing: antialiased;
}
.charades-scope *, .charades-scope *::before, .charades-scope *::after {
  box-sizing: border-box;
}
.charades-tabular { font-variant-numeric: tabular-nums; }

.charades-btn {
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
.charades-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: 0 1px 0 rgba(31, 26, 23, 0.16);
}
.charades-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.08);
}
.charades-btn-primary {
  background: ${PALETTE.sage};
  color: #FFFFFF;
  box-shadow: 0 4px 0 #1F5B45;
}
.charades-btn-danger {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  box-shadow: 0 4px 0 #B5442A;
}
.charades-btn-ochre {
  background: ${PALETTE.ochre};
  color: var(--g-on-ochre, #ffffff);
  box-shadow: 0 4px 0 #A87518;
}
.charades-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.espresso};
  border-color: ${PALETTE.borderStrong};
  box-shadow: 0 3px 0 rgba(31, 26, 23, 0.1);
}
.charades-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: 0 4px 0 #16110E;
}

.charades-chip {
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

.charades-card {
  background: ${PALETTE.card};
  border: 1px solid ${PALETTE.border};
  border-radius: 22px;
  box-shadow: 0 2px 0 rgba(31, 26, 23, 0.05), 0 12px 28px rgba(31, 26, 23, 0.06);
}

.charades-felt {
  background:
    radial-gradient(circle at 20% 0%, rgba(224, 90, 58, 0.16), transparent 45%),
    radial-gradient(circle at 85% 15%, rgba(217, 155, 38, 0.12), transparent 40%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.charades-felt-card {
  background: ${PALETTE.feltCard};
  border: 1px solid ${PALETTE.feltBorder};
  border-radius: 26px;
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.4);
}

@keyframes charadesPulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: #FF7A55; }
}
.charades-clock-urgent {
  animation: charadesPulseUrgent 0.8s ease-in-out infinite;
}
@keyframes charadesPop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.charades-pop { animation: charadesPop 0.28s ease-out; }

@keyframes charadesSlideUp {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.charades-slide-up { animation: charadesSlideUp 0.22s ease-out; }

.charades-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.charades-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.borderStrong}; border-radius: 999px; }

.charades-input {
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  color: inherit;
  background: ${PALETTE.card};
  border: 1px solid ${PALETTE.borderStrong};
  border-radius: 12px;
  padding: 8px 11px;
  outline: none;
  width: 100%;
}
.charades-input:focus {
  border-color: ${PALETTE.sage};
  box-shadow: 0 0 0 3px rgba(45, 122, 94, 0.18);
}

/* Keyboard focus visibility */
.charades-scope button:focus-visible,
.charades-scope a:focus-visible,
.charades-scope input:focus-visible,
.charades-scope select:focus-visible,
.charades-scope textarea:focus-visible,
.charades-scope [tabindex]:focus-visible {
  outline: 3px solid ${PALETTE.sage};
  outline-offset: 2px;
}
.charades-felt button:focus-visible,
.charades-felt a:focus-visible,
.charades-felt input:focus-visible,
.charades-felt [tabindex]:focus-visible {
  outline-color: var(--g-felt-text, #F7F0E6);
}

/* Respect reduced-motion preferences */
@media (prefers-reduced-motion: reduce) {
  .charades-scope *,
  .charades-scope *::before,
  .charades-scope *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .charades-clock-urgent,
  .charades-pop,
  .charades-slide-up,
  .charades-stamp,
  .charades-grow-bar,
  .charades-flip-in,
  .charades-spin-letter,
  .charades-shake,
  .charades-float {
    animation: none !important;
  }
}
`;
