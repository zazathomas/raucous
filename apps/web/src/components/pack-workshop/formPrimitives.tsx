import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import type { JSX } from "react";

import type { Difficulty, TriviaQuestionType } from "@raucous/shared";

/* -------------------------------------------------------------------------- */
/* Shared field styling                                                       */
/* -------------------------------------------------------------------------- */

export const INPUT_CLASS =
  "min-h-[48px] w-full rounded-xl border border-line-strong bg-card px-3.5 py-2.5 text-[15px] text-ink placeholder:text-stone/50 focus:border-terracotta focus:outline-none focus:ring-2 focus:ring-terracotta/25";
export const TEXTAREA_CLASS =
  "min-h-[72px] w-full resize-y rounded-xl border border-line-strong bg-card px-3.5 py-2.5 text-[15px] leading-snug text-ink placeholder:text-stone/50 focus:border-terracotta focus:outline-none focus:ring-2 focus:ring-terracotta/25";
export const LABEL_CLASS = "mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-stone";

export const DIFFICULTY_OPTIONS: ReadonlyArray<{ value: Difficulty; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

export const TRIVIA_TYPE_OPTIONS: ReadonlyArray<{ value: TriviaQuestionType; label: string }> = [
  { value: "multiple_choice", label: "Multiple Choice" },
  { value: "true_false", label: "True / False" },
  { value: "open_text", label: "Open Text" },
];

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function SegmentedButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex min-h-[40px] items-center justify-center rounded-lg px-2 py-1 text-xs font-semibold leading-tight transition-colors",
        active
          ? "bg-card text-ink shadow-[0_1px_2px_rgba(31,26,23,0.12)]"
          : "text-stone hover:text-ink",
      )}
    >
      {label}
    </button>
  );
}

export function FilterChip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}): JSX.Element {
  const text = count === undefined ? label : label + " (" + count + ")";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "btn-tactile inline-flex min-h-[40px] shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors",
        active
          ? "border-ink bg-ink text-cream"
          : "border-line-strong bg-card text-stone hover:border-ink/30 hover:text-ink",
      )}
    >
      {text}
    </button>
  );
}

export function SubcategoryPicker({
  label,
  idPrefix,
  value,
  options,
  onChange,
  helperText,
}: {
  label: string;
  idPrefix: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  helperText?: string;
}): JSX.Element {
  const trimmed = value.trim();
  const matchedOption = options.find(
    (option) => option.toLowerCase() === trimmed.toLowerCase(),
  );
  const [customOpen, setCustomOpen] = useState<boolean>(
    () => trimmed.length > 0 && matchedOption === undefined,
  );
  const customInputRef = useRef<HTMLInputElement>(null);

  const showCustomInput = customOpen || (trimmed.length > 0 && matchedOption === undefined);
  const customActive = matchedOption === undefined && (customOpen || trimmed.length > 0);

  const handleCustomChipTap = () => {
    if (matchedOption !== undefined) {
      onChange("");
    }
    setCustomOpen(true);
    window.setTimeout(() => customInputRef.current?.focus(), 0);
  };

  return (
    <div>
      <p className={LABEL_CLASS}>{label}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {options.map((option) => {
          const active = matchedOption?.toLowerCase() === option.toLowerCase();
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onChange(option);
                setCustomOpen(false);
              }}
              className={cn(
                "btn-tactile inline-flex min-h-[40px] items-center rounded-full border px-3.5 text-xs font-semibold transition-colors",
                active
                  ? "border-ink bg-ink text-cream"
                  : "border-line-strong bg-card text-stone hover:border-ink/30 hover:text-ink",
              )}
            >
              {option}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={customActive}
          onClick={handleCustomChipTap}
          className={cn(
            "btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-dashed px-3.5 text-xs font-semibold transition-colors",
            customActive
              ? "border-ink bg-ink text-cream"
              : "border-line-strong bg-card text-stone hover:border-ink/30 hover:text-ink",
          )}
        >
          <Plus className="h-3.5 w-3.5" />
          Custom Subcategory
        </button>
      </div>
      {showCustomInput ? (
        <div className="mt-2">
          <label className="sr-only" htmlFor={idPrefix + "-custom"}>
            Custom subcategory name
          </label>
          <input
            ref={customInputRef}
            id={idPrefix + "-custom"}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="e.g. Polish Edition, Irish Craic, Office..."
            maxLength={40}
            className={INPUT_CLASS}
          />
        </div>
      ) : null}
      {helperText ? (
        <p className="mt-1.5 text-xs leading-snug text-stone">{helperText}</p>
      ) : null}
    </div>
  );
}
