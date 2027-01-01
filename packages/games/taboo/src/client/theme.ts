/**
 * Warm Tactile Tabletop visual language for No Talk Am! (Naija Taboo).
 * Terracotta is the signature accent (buzzer heat); sage = Got It,
 * ochre = Pass / Clue-Giver spotlight, cobalt = Referee / Moderator.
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
  terracotta: "var(--g-terracotta, #E05A3A)",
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
  plumDeep: "var(--g-plum-deep, #6B2B51)",
  gold: "#F4D696",
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltCardAlt: "var(--g-felt-card-alt, #312820)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltBorderStrong: "var(--g-felt-border-strong, rgba(247, 241, 232, 0.24))",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
  stageTerracotta: "var(--g-stage-terracotta, #E05A3A)",
  stageSage: "var(--g-stage-sage, #57AE8E)",
  stageOchre: "var(--g-stage-ochre, #E7B44E)",
  stageCobalt: "var(--g-stage-cobalt, #7B9FE0)",
  stagePlum: "var(--g-stage-plum, #C27BA4)",
} as const;

/**
 * Luminance-safe team-name ink that clears 4.5:1 on white cards in both
 * Sunlit Clubhouse and Riso Party Zine themes.
 */
const TEAM_TEXT_COLORS: Record<string, string> = {
  "#D99B26": "#7A5300",
  "#E05A3A": PALETTE.rust,
  "#2D7A5E": "#1F5E48",
  "#2F5DA8": "#244B8A",
};

export function teamTextColor(hex: string | null | undefined): string {
  if (!hex) return PALETTE.espresso;
  return TEAM_TEXT_COLORS[hex.toUpperCase()] ?? PALETTE.espresso;
}

export const FONT_STACK =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", system-ui, -apple-system, sans-serif)';

export const FONT_DISPLAY =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif)';

export const TABOO_CSS = `
.taboo-scope {
  font-family: ${FONT_STACK};
  color: ${PALETTE.ink};
  -webkit-font-smoothing: antialiased;
}
.taboo-scope *, .taboo-scope *::before, .taboo-scope *::after {
  box-sizing: border-box;
}
.taboo-tabular { font-variant-numeric: tabular-nums; }

.taboo-btn {
  font-family: inherit;
  font-weight: 800;
  min-height: 40px;
  border-radius: var(--g-radius-btn, 16px);
  border: var(--g-border-w, 1px) solid transparent;
  cursor: pointer;
  transition: transform 0.08s ease, box-shadow 0.08s ease, background 0.15s ease, border-color 0.15s ease;
  box-shadow: var(--g-btn-shadow, 0 4px 0 rgba(31, 26, 23, 0.16));
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.taboo-btn:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: var(--g-btn-shadow-active, 0 1px 0 rgba(31, 26, 23, 0.16));
}
.taboo-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}
.taboo-scope :focus-visible {
  outline: 2px solid ${PALETTE.terracotta};
  outline-offset: 2px;
}
.taboo-felt :focus-visible {
  outline-color: ${PALETTE.stageOchre};
}
.taboo-btn-primary {
  background: ${PALETTE.terracotta};
  color: #FFFFFF;
  border-color: ${PALETTE.terracottaBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #B5442A);
}
.taboo-btn-sage {
  background: ${PALETTE.sageBtn};
  color: ${PALETTE.sageBtnText};
  border-color: ${PALETTE.sageBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #1F5B45);
}
.taboo-btn-danger {
  background: ${PALETTE.rust};
  color: #FFFFFF;
  border-color: ${PALETTE.terracottaBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #7E2B18);
}
.taboo-btn-ochre {
  background: ${PALETTE.ochre};
  color: var(--g-on-ochre, #FFFFFF);
  border-color: ${PALETTE.ochreBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #A87518);
}
.taboo-btn-ghost {
  background: ${PALETTE.card};
  color: ${PALETTE.ink};
  border-color: ${PALETTE.borderStrong};
  box-shadow: var(--g-btn-shadow, 0 3px 0 rgba(31, 26, 23, 0.1));
}
.taboo-btn-dark {
  background: ${PALETTE.feltCardAlt};
  color: ${PALETTE.feltText};
  border-color: ${PALETTE.feltBorder};
  box-shadow: var(--g-btn-shadow, 0 4px 0 #16110E);
}

.taboo-chip {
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

.taboo-card {
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.border};
  border-radius: var(--g-radius-card, 22px);
  box-shadow: var(--g-card-shadow, 0 2px 0 rgba(31, 26, 23, 0.05), 0 12px 28px rgba(31, 26, 23, 0.06));
}

.taboo-felt {
  background:
    radial-gradient(circle at 16% 0%, rgba(224, 90, 58, 0.24), transparent 46%),
    radial-gradient(circle at 86% 12%, rgba(217, 155, 38, 0.14), transparent 42%),
    radial-gradient(circle at 50% 100%, rgba(45, 122, 94, 0.14), transparent 48%),
    ${PALETTE.felt};
  color: ${PALETTE.feltText};
}
.taboo-felt-card {
  background: ${PALETTE.feltCard};
  border: var(--g-border-w, 1px) solid ${PALETTE.feltBorder};
  border-radius: 26px;
  box-shadow: var(--g-stage-card-shadow, 0 18px 44px rgba(0, 0, 0, 0.4));
}

.taboo-input {
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  color: inherit;
  background: ${PALETTE.card};
  border: var(--g-border-w, 1px) solid ${PALETTE.borderStrong};
  border-radius: 12px;
  padding: 8px 11px;
  min-height: 42px;
  outline: none;
  width: 100%;
}
.taboo-input:focus {
  border-color: ${PALETTE.terracotta};
  box-shadow: 0 0 0 3px rgba(224, 90, 58, 0.18);
}
/* Team assignment selects stay >=16px on touch viewports to avoid iOS focus zoom. */
.taboo-team-select {
  font-size: 16px;
}
@media (min-width: 1024px) and (pointer: fine) {
  .taboo-team-select {
    font-size: 11px;
  }
}

@keyframes tabooPulseUrgent {
  0%, 100% { transform: scale(1); color: ${PALETTE.terracotta}; }
  50% { transform: scale(1.07); color: #FF7A55; }
}
.taboo-clock-urgent {
  animation: tabooPulseUrgent 0.8s ease-in-out infinite;
}
@keyframes tabooPop {
  0% { transform: scale(0.86); opacity: 0.4; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.taboo-pop { animation: tabooPop 0.28s ease-out; }

@keyframes tabooStamp {
  0% { transform: scale(1.7) rotate(-8deg); opacity: 0; }
  55% { transform: scale(0.94) rotate(-3deg); opacity: 1; }
  75% { transform: scale(1.03) rotate(-3deg); }
  100% { transform: scale(1) rotate(-3deg); opacity: 1; }
}
.taboo-stamp { animation: tabooStamp 0.42s cubic-bezier(0.2, 0.9, 0.3, 1.2); }

@keyframes tabooSlideUp {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
.taboo-slide-up { animation: tabooSlideUp 0.22s ease-out; }

@keyframes tabooShake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-5px); }
  40% { transform: translateX(5px); }
  60% { transform: translateX(-3px); }
  80% { transform: translateX(3px); }
}
.taboo-shake { animation: tabooShake 0.36s ease-in-out; }

@keyframes tabooFlash {
  0% { opacity: 0; transform: translateY(-8px) scale(0.96); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
.taboo-flash { animation: tabooFlash 0.24s ease-out; }

.taboo-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.taboo-scroll::-webkit-scrollbar-thumb { background: ${PALETTE.borderStrong}; border-radius: 999px; }

@media (prefers-reduced-motion: reduce) {
  .taboo-scope *,
  .taboo-scope *::before,
  .taboo-scope *::after {
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
}
`;
