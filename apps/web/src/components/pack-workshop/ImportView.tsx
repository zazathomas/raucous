import { ArrowLeft, CircleAlert, Copy, FileUp, LoaderCircle, Sparkles } from "lucide-react";
import type { ChangeEvent, JSX } from "react";

import { Button } from "../ui";
import {
  INPUT_CLASS,
  LABEL_CLASS,
  SubcategoryPicker,
  TEXTAREA_CLASS,
} from "./formPrimitives";
import { GAME_META } from "./gameMeta";
import type { WorkshopGameId } from "./types";

export function ImportView({
  gameId,
  availableSubcategories,
  importJsonText,
  onImportJsonTextChange,
  importTitle,
  onImportTitleChange,
  importCategory,
  onImportCategoryChange,
  importDescription,
  onImportDescriptionChange,
  importError,
  importing,
  onBack,
  onLoadSample,
  onImportFile,
  onSubmit,
}: {
  gameId: WorkshopGameId;
  availableSubcategories: string[];
  importJsonText: string;
  onImportJsonTextChange: (value: string) => void;
  importTitle: string;
  onImportTitleChange: (value: string) => void;
  importCategory: string;
  onImportCategoryChange: (value: string) => void;
  importDescription: string;
  onImportDescriptionChange: (value: string) => void;
  importError: string | null;
  importing: boolean;
  onBack: () => void;
  onLoadSample: () => void;
  onImportFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onSubmit: () => void;
}): JSX.Element {
  const meta = GAME_META[gameId];
  const isTrivia = gameId === "trivia";
  const isImposter = gameId === "imposter";
  const packNounPlural = meta.packNoun === "pack" ? "packs" : "decks";

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-stone transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to {packNounPlural}
      </button>

      {importError ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-terracotta/30 bg-terracotta-soft px-3.5 py-2.5 text-sm font-medium text-[#9E371E]"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{importError}</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <label className="btn-tactile inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-card-alt">
          <FileUp className="h-4 w-4" />
          Choose .json file
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={onImportFile}
          />
        </label>
        <Button variant="secondary" size="sm" onClick={onLoadSample}>
          <Sparkles className="h-4 w-4" />
          Use {meta.label} sample JSON
        </Button>
        <span className="text-xs text-stone">…or paste the JSON below</span>
      </div>

      <div>
        <label className={LABEL_CLASS} htmlFor="import-json">
          Pack JSON
        </label>
        <textarea
          id="import-json"
          rows={7}
          value={importJsonText}
          onChange={(event) => onImportJsonTextChange(event.target.value)}
          spellCheck={false}
          placeholder={
            '{\n  "title": "My Pack",\n  "category": "General",\n  "items": [ ... ]\n}'
          }
          className={TEXTAREA_CLASS + " font-mono text-[13px]"}
        />
        <p className="mt-1 text-xs leading-snug text-stone">
          Accepts a pack object with a{" "}
          <span className="font-mono text-[11px] font-semibold">title</span> and{" "}
          <span className="font-mono text-[11px] font-semibold">items</span> array, or a
          plain array of items.
        </p>
      </div>

      <div className="grid gap-3 rounded-2xl border border-line bg-card p-3.5 sm:grid-cols-2">
        <div className={isTrivia ? "sm:col-span-2" : undefined}>
          <label className={LABEL_CLASS} htmlFor="import-title">
            {meta.packNounCap} title (if missing in JSON)
          </label>
          <input
            id="import-title"
            value={importTitle}
            onChange={(event) => onImportTitleChange(event.target.value)}
            placeholder={meta.titlePlaceholder}
            className={INPUT_CLASS}
          />
        </div>
        {isTrivia ? (
          <div className="sm:col-span-2">
            <SubcategoryPicker
              label="Trivia Subcategory (if missing in JSON)"
              idPrefix="import-trivia-subcategory"
              value={importCategory}
              onChange={onImportCategoryChange}
              options={availableSubcategories}
              helperText="Used when the JSON has no category field. Pick a house subcategory or create your own."
            />
          </div>
        ) : (
          <div>
            <label className={LABEL_CLASS} htmlFor="import-category">
              {isImposter ? "Deck Category (if missing in JSON)" : "Category (if missing in JSON)"}
            </label>
            <input
              id="import-category"
              value={importCategory}
              onChange={(event) => onImportCategoryChange(event.target.value)}
              placeholder={meta.defaultCategory}
              className={INPUT_CLASS}
            />
          </div>
        )}
        <div className="sm:col-span-2">
          <label className={LABEL_CLASS} htmlFor="import-description">
            Description (if missing in JSON)
          </label>
          <input
            id="import-description"
            value={importDescription}
            onChange={(event) => onImportDescriptionChange(event.target.value)}
            placeholder="What kind of game night is this for?"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="md"
          className="flex-1"
          disabled={importing}
          onClick={onBack}
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          size="md"
          className="flex-[2]"
          disabled={importing}
          onClick={onSubmit}
        >
          {importing ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Importing…
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" />
              Import Pack
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
