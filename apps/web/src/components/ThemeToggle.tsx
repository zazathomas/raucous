import { Check, Palette } from "lucide-react";
import type { JSX } from "react";

import { RAUCOUS_THEME_LIST, useTheme } from "../context/ThemeContext";
import type { RaucousThemeId } from "../lib/storage";

/**
 * Compact 1-tap theme toggle button for page headers (Home, Join, Room, Stage TV).
 */
export function ThemeToggle({
  compact = false,
  dark = false,
}: {
  compact?: boolean;
  dark?: boolean;
}): JSX.Element {
  const { theme, meta, toggleTheme } = useTheme();
  const nextLabel = theme === "clubhouse" ? "Riso Party Zine" : "Sunlit Clubhouse";

  if (dark) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={`Switch theme to ${nextLabel}`}
        title={`Theme: ${meta.name} (click to switch to ${nextLabel})`}
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-felt-line bg-felt-card px-3 text-xs font-bold text-[#FAF6EF] transition-colors hover:border-terracotta cursor-pointer"
      >
        <span className="flex items-center -space-x-1" aria-hidden="true">
          <span
            className="h-3.5 w-3.5 rounded-full border border-black/30"
            style={{ backgroundColor: meta.swatches[1] }}
          />
          <span
            className="h-3.5 w-3.5 rounded-full border border-black/30"
            style={{ backgroundColor: meta.swatches[2] }}
          />
        </span>
        <span className="hidden sm:inline">{meta.shortName}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch theme to ${nextLabel}`}
      title={`Theme: ${meta.name} — tap to switch to ${nextLabel}`}
      className={`btn-tactile inline-flex shrink-0 items-center justify-center rounded-full border border-line-strong bg-card text-ink cursor-pointer ${
        compact ? "h-10 w-10 p-0" : "h-10 w-10 p-0 sm:w-auto sm:gap-2 sm:px-3 text-xs font-bold"
      }`}
    >
      <span className="flex items-center -space-x-1" aria-hidden="true">
        <span
          className="h-3.5 w-3.5 rounded-full border border-ink/30"
          style={{ backgroundColor: meta.swatches[1] }}
        />
        <span
          className="h-3.5 w-3.5 rounded-full border border-ink/30"
          style={{ backgroundColor: meta.swatches[2] }}
        />
      </span>
      {!compact ? <span className="hidden sm:inline">{meta.shortName}</span> : null}
    </button>
  );
}

/**
 * Full 2-card visual theme selector for Settings / Room Controls.
 */
export function ThemePickerGrid(): JSX.Element {
  const { theme, setTheme } = useTheme();

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone">
          <Palette size={13} /> Visual Theme
        </div>
        <span className="text-[11px] font-semibold text-stone">
          Saved to this device
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {RAUCOUS_THEME_LIST.map((option) => {
          const active = theme === option.id;
          const isRisoCard = option.id === "riso";
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => setTheme(option.id as RaucousThemeId)}
              aria-pressed={active}
              className={`group relative flex flex-col justify-between gap-2.5 p-3 text-left transition-all cursor-pointer ${
                isRisoCard
                  ? "rounded-xl border-2 border-[#111111] bg-[#F6F1E3] text-[#111111]"
                  : "rounded-2xl border border-[#D0C2AE] bg-[#FBF7EE] text-[#1E1814]"
              }`}
              style={{
                boxShadow: active
                  ? isRisoCard
                    ? "4px 4px 0 #111111"
                    : "0 0 0 2px #DF5435, 0 6px 16px rgba(30,24,20,0.12)"
                  : isRisoCard
                    ? "2px 2px 0 #111111"
                    : "0 2px 6px rgba(30,24,20,0.05)",
              }}
            >
              {/* Miniature card preview */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex -space-x-1">
                  {option.swatches.map((hex) => (
                    <span
                      key={hex}
                      className="h-4 w-4 rounded-full border border-black/20"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                {active ? (
                  <span
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: option.swatches[1] }}
                  >
                    <Check size={12} strokeWidth={3} />
                  </span>
                ) : null}
              </div>

              <div>
                <div
                  className="text-sm font-black leading-tight"
                  style={{
                    fontFamily: isRisoCard
                      ? '"Syne", "Space Grotesk", sans-serif'
                      : '"Fraunces", Georgia, serif',
                  }}
                >
                  {option.name}
                </div>
                <p
                  className="mt-1 text-[11px] font-medium leading-snug"
                  style={{ color: isRisoCard ? "#4A4640" : "#6D6258" }}
                >
                  {option.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
