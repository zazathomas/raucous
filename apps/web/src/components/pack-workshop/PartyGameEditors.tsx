import { ArrowLeftRight, Plus, Trash2, X } from "lucide-react";
import type { JSX } from "react";

import {
  DIFFICULTY_OPTIONS,
  INPUT_CLASS,
  LABEL_CLASS,
  SegmentedButton,
  TEXTAREA_CLASS,
  cn,
} from "./formPrimitives";
import {
  DOORDRINK_SHOT_OPTIONS,
  DOORDRINK_TYPE_OPTIONS,
  LASTPEEK_PALETTE_OPTIONS,
  ROUND_TYPE_OPTIONS,
  SPICE_OPTIONS,
} from "./gameMeta";
import { parseAcceptedLines } from "./types";
import type {
  BanterDraft,
  DoodleDriftPromptDraft,
  DoOrDrinkDraft,
  LastPeekArenaDraft,
  NaWhoDraft,
  NpatDraft,
  RiddleDraft,
  SpectrumDraft,
  TabooDraft,
  WordShakeDraft,
} from "./types";

export function SpectrumCardEditor({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: SpectrumDraft;
  onChange: (patch: Partial<SpectrumDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Spectrum
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove spectrum " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="relative grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"wave-left-" + item.id}>
            Left extreme
          </label>
          <input
            id={"wave-left-" + item.id}
            value={item.leftLabel}
            onChange={(event) => onChange({ leftLabel: event.target.value })}
            placeholder="Sapa"
            maxLength={48}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor={"wave-right-" + item.id}>
            Right extreme
          </label>
          <input
            id={"wave-right-" + item.id}
            value={item.rightLabel}
            onChange={(event) => onChange({ rightLabel: event.target.value })}
            placeholder="Soft Life"
            maxLength={48}
            className={INPUT_CLASS}
          />
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 hidden h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-card text-stone sm:inline-flex"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"wave-category-" + item.id}>
            Category
          </label>
          <input
            id={"wave-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Naija Edition"
            maxLength={40}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <p className={LABEL_CLASS}>Difficulty</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {DIFFICULTY_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.difficulty === option.value}
                label={option.label}
                onClick={() => onChange({ difficulty: option.value })}
              />
            ))}
          </div>
        </div>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"wave-hint-" + item.id}>
          Psychic hint (optional)
        </label>
        <input
          id={"wave-hint-" + item.id}
          value={item.hint}
          onChange={(event) => onChange({ hint: event.target.value })}
          placeholder="Think bank alert vs endless brunch"
          maxLength={80}
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
}

export function WordShakeWordEditor({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: WordShakeDraft;
  onChange: (patch: Partial<WordShakeDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Bonus word
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove word " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"ws-word-" + item.id}>
            Word
          </label>
          <input
            id={"ws-word-" + item.id}
            value={item.word}
            onChange={(event) => onChange({ word: event.target.value })}
            placeholder="JOLLOF"
            maxLength={14}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor={"ws-category-" + item.id}>
            Category
          </label>
          <input
            id={"ws-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Naija Vibes"
            maxLength={40}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"ws-hint-" + item.id}>
          Hint (optional)
        </label>
        <input
          id={"ws-hint-" + item.id}
          value={item.hint}
          onChange={(event) => onChange({ hint: event.target.value })}
          placeholder="Party rice everyone fights over"
          maxLength={120}
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
}

export function RiddleCardEditor({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: RiddleDraft;
  onChange: (patch: Partial<RiddleDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Riddle
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove riddle " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"rd-riddle-" + item.id}>
          Riddle text
        </label>
        <textarea
          id={"rd-riddle-" + item.id}
          value={item.riddle}
          onChange={(event) => onChange({ riddle: event.target.value })}
          placeholder="I have towns but no houses, forests but no trees..."
          maxLength={420}
          rows={3}
          className={TEXTAREA_CLASS}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"rd-answer-" + item.id}>
            Answer
          </label>
          <input
            id={"rd-answer-" + item.id}
            value={item.answer}
            onChange={(event) => onChange({ answer: event.target.value })}
            placeholder="A map"
            maxLength={100}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor={"rd-aliases-" + item.id}>
            Accepted aliases (one per line)
          </label>
          <textarea
            id={"rd-aliases-" + item.id}
            value={item.aliasesText}
            onChange={(event) => onChange({ aliasesText: event.target.value })}
            placeholder={"map\nworld map\natlas"}
            maxLength={200}
            rows={2}
            className={TEXTAREA_CLASS}
          />
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"rd-category-" + item.id}>
            Category
          </label>
          <input
            id={"rd-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Classic"
            maxLength={40}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <p className={LABEL_CLASS}>Difficulty</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {DIFFICULTY_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.difficulty === option.value}
                label={option.label}
                onClick={() => onChange({ difficulty: option.value })}
              />
            ))}
          </div>
        </div>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"rd-hint-" + item.id}>
          Hint (optional)
        </label>
        <input
          id={"rd-hint-" + item.id}
          value={item.hint}
          onChange={(event) => onChange({ hint: event.target.value })}
          placeholder="Fold me up and put me in your pocket on a road trip"
          maxLength={200}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"rd-explanation-" + item.id}>
          Explanation (optional)
        </label>
        <input
          id={"rd-explanation-" + item.id}
          value={item.explanation}
          onChange={(event) => onChange({ explanation: event.target.value })}
          placeholder="Why the answer works"
          maxLength={240}
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
}

const LASTPEEK_WINDOW_SLOTS: ReadonlyArray<{
  index: 0 | 1 | 2;
  label: string;
  placeholder: string;
}> = [
  { index: 0, label: "Left window label", placeholder: "Left" },
  { index: 1, label: "Center window label", placeholder: "Center" },
  { index: 2, label: "Right window label", placeholder: "Right" },
];

export function LastPeekArenaCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: LastPeekArenaDraft;
  onChange: (patch: Partial<LastPeekArenaDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  const setWindowLabel = (labelIndex: 0 | 1 | 2, value: string) => {
    const next: [string, string, string] = [
      item.windowLabels[0],
      item.windowLabels[1],
      item.windowLabels[2],
    ];
    next[labelIndex] = value;
    onChange({ windowLabels: next });
  };

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Arena
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove arena " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"lp-name-" + item.id}>
            Arena name
          </label>
          <input
            id={"lp-name-" + item.id}
            value={item.name}
            onChange={(event) => onChange({ name: event.target.value })}
            placeholder="Ikeja Rooftop"
            maxLength={60}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor={"lp-location-" + item.id}>
            Location
          </label>
          <input
            id={"lp-location-" + item.id}
            value={item.location}
            onChange={(event) => onChange({ location: event.target.value })}
            placeholder="Ikeja, Lagos"
            maxLength={80}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div>
        <p className={LABEL_CLASS}>Window labels (Left · Center · Right)</p>
        <div
          role="group"
          aria-label={"Cover window labels for arena " + (index + 1)}
          className="grid gap-2 sm:grid-cols-3"
        >
          {LASTPEEK_WINDOW_SLOTS.map((slot) => (
            <div key={slot.index}>
              <label className="sr-only" htmlFor={"lp-window-" + slot.index + "-" + item.id}>
                {slot.label}
              </label>
              <input
                id={"lp-window-" + slot.index + "-" + item.id}
                value={item.windowLabels[slot.index]}
                onChange={(event) => setWindowLabel(slot.index, event.target.value)}
                placeholder={slot.placeholder}
                maxLength={20}
                className={INPUT_CLASS}
              />
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-xs leading-snug text-stone">
          Shown above each of the three cover windows during the match.
        </p>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"lp-flavor-" + item.id}>
          Flavor line
        </label>
        <input
          id={"lp-flavor-" + item.id}
          value={item.flavor}
          onChange={(event) => onChange({ flavor: event.target.value })}
          placeholder="AC units and a billboard glow turn every window into a silhouette."
          maxLength={160}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <p className={LABEL_CLASS}>Palette</p>
        <div
          role="group"
          aria-label={"Palette for arena " + (index + 1)}
          className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1"
        >
          {LASTPEEK_PALETTE_OPTIONS.map((option) => (
            <SegmentedButton
              key={option.value}
              active={item.paletteKey === option.value}
              label={option.label}
              onClick={() => onChange({ paletteKey: option.value })}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function DoodleDriftPromptCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: DoodleDriftPromptDraft;
  onChange: (patch: Partial<DoodleDriftPromptDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  const setDecoy = (decoyIndex: number, value: string) => {
    const next = item.decoys.map((decoy, slotIndex) =>
      slotIndex === decoyIndex ? value : decoy,
    );
    onChange({ decoys: next });
  };

  const addDecoy = () => {
    if (item.decoys.length >= 4) return;
    onChange({ decoys: [...item.decoys, ""] });
  };

  const removeDecoy = (decoyIndex: number) => {
    if (item.decoys.length <= 2) return;
    onChange({ decoys: item.decoys.filter((_, slotIndex) => slotIndex !== decoyIndex) });
  };

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Prompt
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove prompt " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"dd-prompt-" + item.id}>
          Secret drawing prompt
        </label>
        <input
          id={"dd-prompt-" + item.id}
          value={item.prompt}
          onChange={(event) => onChange({ prompt: event.target.value })}
          placeholder="A goat driving a yellow danfo"
          maxLength={120}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <p className={LABEL_CLASS}>Decoy prompts (2 to 4)</p>
        <div
          role="group"
          aria-label={"Decoy prompts for prompt " + (index + 1)}
          className="space-y-2"
        >
          {item.decoys.map((decoy, decoyIndex) => (
            <div key={decoyIndex} className="flex items-center gap-2">
              <label className="sr-only" htmlFor={"dd-decoy-" + decoyIndex + "-" + item.id}>
                {"Decoy prompt " + (decoyIndex + 1)}
              </label>
              <input
                id={"dd-decoy-" + decoyIndex + "-" + item.id}
                value={decoy}
                onChange={(event) => setDecoy(decoyIndex, event.target.value)}
                placeholder={"Plausible decoy " + (decoyIndex + 1)}
                maxLength={120}
                className={INPUT_CLASS}
              />
              {item.decoys.length > 2 ? (
                <button
                  type="button"
                  onClick={() => removeDecoy(decoyIndex)}
                  aria-label={"Remove decoy " + (decoyIndex + 1)}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          ))}
        </div>
        {item.decoys.length < 4 ? (
          <button
            type="button"
            onClick={addDecoy}
            className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-terracotta transition-colors hover:text-[#A9391D]"
          >
            <Plus className="h-4 w-4" />
            Add Decoy
          </button>
        ) : null}
        <p className="mt-1.5 text-xs leading-snug text-stone">
          Wrong options mixed with the real prompt during the Identify step.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <p className={LABEL_CLASS}>Difficulty</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {DIFFICULTY_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.difficulty === option.value}
                label={option.label}
                onClick={() => onChange({ difficulty: option.value })}
              />
            ))}
          </div>
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor={"dd-tag-" + item.id}>
            Tag (optional)
          </label>
          <input
            id={"dd-tag-" + item.id}
            value={item.tag}
            onChange={(event) => onChange({ tag: event.target.value })}
            placeholder="Lagos Chaos"
            maxLength={32}
            className={INPUT_CLASS}
          />
        </div>
      </div>
    </div>
  );
}

export function NpatCategoryCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: NpatDraft;
  onChange: (patch: Partial<NpatDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Column
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove column " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"npat-label-" + item.id}>
          Column label
        </label>
        <input
          id={"npat-label-" + item.id}
          value={item.label}
          onChange={(event) => onChange({ label: event.target.value })}
          placeholder="Nigerian Name"
          maxLength={40}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"npat-placeholder-" + item.id}>
          Answer placeholder (optional)
        </label>
        <input
          id={"npat-placeholder-" + item.id}
          value={item.placeholder}
          onChange={(event) => onChange({ placeholder: event.target.value })}
          placeholder="e.g. Chinedu, Amina, Tunde..."
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"npat-hint-" + item.id}>
          Column hint (optional)
        </label>
        <input
          id={"npat-hint-" + item.id}
          value={item.hint}
          onChange={(event) => onChange({ hint: event.target.value })}
          placeholder="Any Naija first name"
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
}

export function TabooCardEditor({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: TabooDraft;
  onChange: (patch: Partial<TabooDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  const forbidden = parseAcceptedLines(item.forbiddenText);
  const countOk = forbidden.length >= 3 && forbidden.length <= 6;

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Card
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove card " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"taboo-word-" + item.id}>
          Secret word
        </label>
        <input
          id={"taboo-word-" + item.id}
          value={item.word}
          onChange={(event) => onChange({ word: event.target.value })}
          placeholder="Jollof"
          maxLength={40}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"taboo-forbidden-" + item.id}>
          Forbidden words
        </label>
        <textarea
          id={"taboo-forbidden-" + item.id}
          rows={2}
          value={item.forbiddenText}
          onChange={(event) => onChange({ forbiddenText: event.target.value })}
          placeholder={"Party\nRice\nStew\nNaija"}
          className={TEXTAREA_CLASS}
        />
        <p
          className={cn(
            "mt-1 flex flex-wrap items-center gap-1.5 text-xs leading-snug",
            countOk ? "text-stone" : "text-[#B8431F]",
          )}
        >
          <span className="font-semibold tabular-nums">
            {forbidden.length} {forbidden.length === 1 ? "word" : "words"}
          </span>
          <span>· one per line · needs 3 to 6</span>
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"taboo-category-" + item.id}>
            Category
          </label>
          <input
            id={"taboo-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Naija Classics"
            maxLength={40}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <p className={LABEL_CLASS}>Difficulty</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {DIFFICULTY_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.difficulty === option.value}
                label={option.label}
                onClick={() => onChange({ difficulty: option.value })}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function NaWhoPromptCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: NaWhoDraft;
  onChange: (patch: Partial<NaWhoDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Prompt
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove prompt " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"nawho-prompt-" + item.id}>
          Most likely to…
        </label>
        <textarea
          id={"nawho-prompt-" + item.id}
          rows={2}
          value={item.prompt}
          onChange={(event) => onChange({ prompt: event.target.value })}
          placeholder="Send “Good morning family” to the group chat before 6am"
          className={TEXTAREA_CLASS}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"nawho-category-" + item.id}>
            Category
          </label>
          <input
            id={"nawho-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Family & WhatsApp"
            maxLength={40}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <p className={LABEL_CLASS}>Spice level</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {SPICE_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.spice === option.value}
                label={option.label}
                onClick={() => onChange({ spice: option.value })}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BanterPromptCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: BanterDraft;
  onChange: (patch: Partial<BanterDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Prompt
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove prompt " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"banter-prompt-" + item.id}>
          Caption / banter prompt
        </label>
        <textarea
          id={"banter-prompt-" + item.id}
          rows={2}
          value={item.prompt}
          onChange={(event) => onChange({ prompt: event.target.value })}
          placeholder="NEPA takes the light exactly as your Zoom interview begins"
          className={TEXTAREA_CLASS}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"banter-category-" + item.id}>
            Category
          </label>
          <input
            id={"banter-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Lagos Life"
            maxLength={40}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <p className={LABEL_CLASS}>Round type</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {ROUND_TYPE_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.roundType === option.value}
                label={option.label}
                onClick={() => onChange({ roundType: option.value })}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DoOrDrinkCardEditor({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: DoOrDrinkDraft;
  onChange: (patch: Partial<DoOrDrinkDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Do or Drink Card
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove card " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <p className={LABEL_CLASS}>Card type</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {DOORDRINK_TYPE_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.type === option.value}
                label={option.label}
                onClick={() => onChange({ type: option.value })}
              />
            ))}
          </div>
        </div>
        <div>
          <p className={LABEL_CLASS}>Shot penalty</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {DOORDRINK_SHOT_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.shots === option.value}
                label={option.label}
                onClick={() => onChange({ shots: option.value })}
              />
            ))}
          </div>
        </div>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"doordrink-prompt-" + item.id}>
          {item.type === "table" ? "Take-a-Shot-If prompt" : "Dare / Confession prompt"}
        </label>
        <textarea
          id={"doordrink-prompt-" + item.id}
          rows={2}
          value={item.prompt}
          onChange={(event) => onChange({ prompt: event.target.value })}
          placeholder={
            item.type === "table"
              ? "Take 1 shot if you've ever taken 2+ takeaway packs from an Owambe"
              : "Let the person on your left send a 1-word text to your last chat — or take 2 shots!"
          }
          className={TEXTAREA_CLASS}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <p className={LABEL_CLASS}>Spice level</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1">
            {SPICE_OPTIONS.map((option) => (
              <SegmentedButton
                key={option.value}
                active={item.spice === option.value}
                label={option.label}
                onClick={() => onChange({ spice: option.value })}
              />
            ))}
          </div>
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor={"doordrink-alt-" + item.id}>
            Zero-Alcohol note (optional)
          </label>
          <input
            id={"doordrink-alt-" + item.id}
            value={item.altNonAlcohol}
            onChange={(event) => onChange({ altNonAlcohol: event.target.value })}
            placeholder="e.g. Take a Pass Penalty"
            maxLength={60}
            className={INPUT_CLASS}
          />
        </div>
      </div>
    </div>
  );
}
