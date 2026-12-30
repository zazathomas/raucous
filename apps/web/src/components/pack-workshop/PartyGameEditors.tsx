import { ArrowLeftRight, Trash2 } from "lucide-react";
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
  ROUND_TYPE_OPTIONS,
  SPICE_OPTIONS,
} from "./gameMeta";
import { parseForbiddenInput } from "./types";
import type {
  BanterDraft,
  DoOrDrinkDraft,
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
            Accepted aliases (comma separated)
          </label>
          <input
            id={"rd-aliases-" + item.id}
            value={item.aliasesText}
            onChange={(event) => onChange({ aliasesText: event.target.value })}
            placeholder="map, world map, atlas"
            maxLength={200}
            className={INPUT_CLASS}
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
  const forbidden = parseForbiddenInput(item.forbiddenText);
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
          placeholder="Party, Rice, Stew, Naija"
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
          <span>· separate with commas or new lines · needs 3 to 6</span>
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
