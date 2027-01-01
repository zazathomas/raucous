import { Check, Trash2 } from "lucide-react";
import type { JSX } from "react";

import {
  DIFFICULTY_OPTIONS,
  INPUT_CLASS,
  LABEL_CLASS,
  SegmentedButton,
  TEXTAREA_CLASS,
  TRIVIA_TYPE_OPTIONS,
  cn,
} from "./formPrimitives";
import type {
  CharadesDraft,
  DebateDraft,
  ImposterDraft,
  TriviaDraft,
} from "./types";

export function TriviaQuestionCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: TriviaDraft;
  onChange: (patch: Partial<TriviaDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  const typeLabel =
    item.type === "multiple_choice"
      ? "Multiple choice"
      : item.type === "true_false"
        ? "True / False"
        : "Open text";

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          {typeLabel}
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove question " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"trivia-prompt-" + item.id}>
          Prompt
        </label>
        <textarea
          id={"trivia-prompt-" + item.id}
          rows={2}
          value={item.prompt}
          onChange={(event) => onChange({ prompt: event.target.value })}
          placeholder="What is the capital of France?"
          className={TEXTAREA_CLASS}
        />
      </div>

      <div>
        <p className={LABEL_CLASS}>Answer type</p>
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card-alt p-1">
          {TRIVIA_TYPE_OPTIONS.map((option) => (
            <SegmentedButton
              key={option.value}
              active={item.type === option.value}
              label={option.label}
              onClick={() => onChange({ type: option.value })}
            />
          ))}
        </div>
      </div>

      {item.type === "multiple_choice" ? (
        <div>
          <p className={LABEL_CLASS}>Options — tap the circle to mark the correct answer</p>
          <div className="space-y-2">
            {item.options.map((optionValue, optionIndex) => {
              const correct = item.correctIndex === optionIndex;
              return (
                <div
                  key={optionIndex}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-2 py-1 transition-colors",
                    correct ? "border-sage bg-sage-soft/70" : "border-line bg-cream",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onChange({ correctIndex: optionIndex })}
                    aria-pressed={correct}
                    aria-label={"Mark option " + (optionIndex + 1) + " as correct"}
                    className={cn(
                      "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                      correct
                        ? "border-sage bg-sage text-white"
                        : "border-line-strong bg-card text-transparent hover:border-sage/60",
                    )}
                  >
                    <Check className="h-4 w-4" strokeWidth={3} />
                  </button>
                  <input
                    value={optionValue}
                    onChange={(event) => {
                      const next = item.options.map((value, index) =>
                        index === optionIndex ? event.target.value : value,
                      );
                      onChange({ options: next });
                    }}
                    placeholder={"Option " + (optionIndex + 1)}
                    aria-label={"Option " + (optionIndex + 1)}
                    className="min-h-[44px] w-full bg-transparent text-base text-ink placeholder:text-stone focus:outline-none"
                  />
                  {item.options.length > 2 ? (
                    <button
                      type="button"
                      onClick={() => {
                        const next = item.options.filter((_, index) => index !== optionIndex);
                        let nextCorrect = item.correctIndex;
                        if (optionIndex < item.correctIndex) {
                          nextCorrect = item.correctIndex - 1;
                        } else if (optionIndex === item.correctIndex) {
                          nextCorrect = Math.max(0, optionIndex - 1);
                        }
                        onChange({
                          options: next,
                          correctIndex: Math.min(nextCorrect, next.length - 1),
                        });
                      }}
                      aria-label={"Remove option " + (optionIndex + 1)}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          {item.options.length < 8 ? (
            <button
              type="button"
              onClick={() => onChange({ options: [...item.options, ""] })}
              className="btn-tactile mt-2 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-dashed border-line-strong px-3.5 text-sm font-semibold text-stone transition-colors hover:border-ink/30 hover:text-ink"
            >
              + Add option
            </button>
          ) : null}
        </div>
      ) : item.type === "true_false" ? (
        <div>
          <p className={LABEL_CLASS}>Correct answer</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChange({ correctBool: true })}
              aria-pressed={item.correctBool}
              className={cn(
                "btn-tactile inline-flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-bold transition-colors",
                item.correctBool
                  ? "border-sage bg-sage text-white"
                  : "border-line-strong bg-card text-stone hover:bg-card-alt",
              )}
            >
              True
            </button>
            <button
              type="button"
              onClick={() => onChange({ correctBool: false })}
              aria-pressed={!item.correctBool}
              className={cn(
                "btn-tactile inline-flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-bold transition-colors",
                !item.correctBool
                  ? "border-terracotta bg-terracotta text-white"
                  : "border-line-strong bg-card text-stone hover:bg-card-alt",
              )}
            >
              False
            </button>
          </div>
        </div>
      ) : (
        <div>
          <label className={LABEL_CLASS} htmlFor={"trivia-accepted-" + item.id}>
            Accepted answers
          </label>
          <textarea
            id={"trivia-accepted-" + item.id}
            rows={3}
            value={item.acceptedText}
            onChange={(event) => onChange({ acceptedText: event.target.value })}
            placeholder={"Paris\nCity of Light\nWashington, D.C."}
            className={TEXTAREA_CLASS}
          />
          <p className="mt-1 text-xs leading-snug text-stone">
            One accepted answer per line. Near-exact typos are forgiven automatically.
          </p>
        </div>
      )}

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
          <label className={LABEL_CLASS} htmlFor={"trivia-category-" + item.id}>
            Sub-topic Tag (optional)
          </label>
          <input
            id={"trivia-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="e.g. Afrobeats, Nollywood, Culinary"
            className={INPUT_CLASS}
          />
          <p className="mt-1 text-xs leading-snug text-stone">
            A per-question detail — separate from the pack’s Trivia Category.
          </p>
        </div>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"trivia-explanation-" + item.id}>
          Explanation (optional)
        </label>
        <textarea
          id={"trivia-explanation-" + item.id}
          rows={2}
          value={item.explanation}
          onChange={(event) => onChange({ explanation: event.target.value })}
          placeholder="Shown after the answer is revealed."
          className={TEXTAREA_CLASS}
        />
      </div>
    </div>
  );
}

export function CharadesPromptCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: CharadesDraft;
  onChange: (patch: Partial<CharadesDraft>) => void;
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
        <label className={LABEL_CLASS} htmlFor={"charades-text-" + item.id}>
          Act out
        </label>
        <input
          id={"charades-text-" + item.id}
          value={item.text}
          onChange={(event) => onChange({ text: event.target.value })}
          placeholder="Juggling three oranges"
          className={INPUT_CLASS}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"charades-category-" + item.id}>
            Category
          </label>
          <input
            id={"charades-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Party tricks"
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
        <label className={LABEL_CLASS} htmlFor={"charades-hint-" + item.id}>
          Hint (optional)
        </label>
        <input
          id={"charades-hint-" + item.id}
          value={item.hint}
          onChange={(event) => onChange({ hint: event.target.value })}
          placeholder="Think circus"
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
}

export function ImposterWordCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: ImposterDraft;
  onChange: (patch: Partial<ImposterDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Word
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

      <div>
        <label className={LABEL_CLASS} htmlFor={"imposter-word-" + item.id}>
          Secret word
        </label>
        <input
          id={"imposter-word-" + item.id}
          value={item.word}
          onChange={(event) => onChange({ word: event.target.value })}
          placeholder="Espresso"
          className={INPUT_CLASS}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"imposter-category-" + item.id}>
            Category / Hint Tag
          </label>
          <input
            id={"imposter-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Food &amp; Drink"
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
        <label className={LABEL_CLASS} htmlFor={"imposter-hint-" + item.id}>
          Optional extra note
        </label>
        <input
          id={"imposter-hint-" + item.id}
          value={item.hint}
          onChange={(event) => onChange({ hint: event.target.value })}
          placeholder="A morning ritual for many"
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
}

export function DebateTopicCard({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: DebateDraft;
  onChange: (patch: Partial<DebateDraft>) => void;
  onRemove: () => void;
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-cream tabular-nums">
            {index + 1}
          </span>
          Topic
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={"Remove topic " + (index + 1)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-terracotta-soft hover:text-terracotta"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor={"debate-motion-" + item.id}>
          Debate Motion
        </label>
        <textarea
          id={"debate-motion-" + item.id}
          rows={2}
          value={item.motion}
          onChange={(event) => onChange({ motion: event.target.value })}
          placeholder="Pineapple belongs on pizza"
          className={TEXTAREA_CLASS}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor={"debate-category-" + item.id}>
            Category
          </label>
          <input
            id={"debate-category-" + item.id}
            value={item.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Food Fights"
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
        <label className={LABEL_CLASS} htmlFor={"debate-context-" + item.id}>
          Optional Context Spark
        </label>
        <textarea
          id={"debate-context-" + item.id}
          rows={2}
          value={item.context}
          onChange={(event) => onChange({ context: event.target.value })}
          placeholder="A stat, a story, or a wild angle to get them started"
          className={TEXTAREA_CLASS}
        />
      </div>
    </div>
  );
}
