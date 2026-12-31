import { ArrowLeft, CircleAlert, LoaderCircle, Save } from "lucide-react";
import type { JSX } from "react";

import { Button } from "../ui";
import {
  BanterEditorSection,
  CharadesEditorSection,
  DebateEditorSection,
  DoodleDriftEditorSection,
  DoOrDrinkEditorSection,
  ImposterEditorSection,
  LastPeekEditorSection,
  NaWhoEditorSection,
  NpatEditorSection,
  RiddleEditorSection,
  TabooEditorSection,
  TriviaEditorSection,
  WavelengthEditorSection,
  WordShakeEditorSection,
} from "./EditorSections";
import { INPUT_CLASS, LABEL_CLASS, SubcategoryPicker } from "./formPrimitives";
import { GAME_META } from "./gameMeta";
import type { WorkshopGameId } from "./types";
import type { PackEditorHandle } from "./usePackEditor";

function EditorSectionForGame({
  gameId,
  editor,
}: {
  gameId: WorkshopGameId;
  editor: PackEditorHandle;
}): JSX.Element {
  switch (gameId) {
    case "trivia":
      return <TriviaEditorSection editor={editor} />;
    case "charades":
      return <CharadesEditorSection editor={editor} />;
    case "imposter":
      return <ImposterEditorSection editor={editor} />;
    case "debate":
      return <DebateEditorSection editor={editor} />;
    case "npat":
      return <NpatEditorSection editor={editor} />;
    case "taboo":
      return <TabooEditorSection editor={editor} />;
    case "nawho":
      return <NaWhoEditorSection editor={editor} />;
    case "banter":
      return <BanterEditorSection editor={editor} />;
    case "doordrink":
      return <DoOrDrinkEditorSection editor={editor} />;
    case "wavelength":
      return <WavelengthEditorSection editor={editor} />;
    case "wordshake":
      return <WordShakeEditorSection editor={editor} />;
    case "riddles":
      return <RiddleEditorSection editor={editor} />;
    case "lastpeek":
      return <LastPeekEditorSection editor={editor} />;
    case "doodledrift":
      return <DoodleDriftEditorSection editor={editor} />;
  }
}

export function EditorView({
  gameId,
  editor,
  availableSubcategories,
  onBack,
  onSave,
}: {
  gameId: WorkshopGameId;
  editor: PackEditorHandle;
  availableSubcategories: string[];
  onBack: () => void;
  onSave: () => void;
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

      {editor.editorError ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-terracotta/30 bg-terracotta-soft px-3.5 py-2.5 text-sm font-medium text-[#9E371E]"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{editor.editorError}</span>
        </p>
      ) : null}

      <div className="space-y-3 rounded-2xl border border-line bg-card p-3.5">
        <div>
          <label className={LABEL_CLASS} htmlFor="pack-title">
            Pack title
          </label>
          <input
            id="pack-title"
            value={editor.draftTitle}
            onChange={(event) => editor.setDraftTitle(event.target.value)}
            placeholder={meta.titlePlaceholder}
            maxLength={80}
            className={INPUT_CLASS}
          />
        </div>
        <SubcategoryPicker
          label={isTrivia ? "Trivia Category" : isImposter ? "Deck Category" : "Category"}
          idPrefix={isTrivia ? "pack-trivia-subcategory" : "pack-" + gameId + "-subcategory"}
          value={editor.draftCategory}
          onChange={editor.setDraftCategory}
          options={availableSubcategories}
          helperText={
            isTrivia
              ? "Groups this pack in the workshop and in game setup. Pick a house category or create your own."
              : "Groups this pack in the workshop and in game setup. Pick an existing category or create your own."
          }
        />
        <div>
          <label className={LABEL_CLASS} htmlFor="pack-description">
            Description (optional)
          </label>
          <input
            id="pack-description"
            value={editor.draftDescription}
            onChange={(event) => editor.setDraftDescription(event.target.value)}
            placeholder="What kind of game night is this for?"
            maxLength={160}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <EditorSectionForGame gameId={gameId} editor={editor} />

      <div className="safe-pb sticky bottom-0 -mx-4 flex gap-2 border-t border-line bg-cream/95 px-4 pt-3 backdrop-blur sm:-mx-5 sm:px-5">
        <Button
          variant="secondary"
          size="md"
          className="flex-1"
          disabled={editor.saving}
          onClick={onBack}
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          size="md"
          className="flex-[2]"
          disabled={editor.saving}
          onClick={onSave}
        >
          {editor.saving ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Saving…
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              {editor.draftId ? "Save Changes" : "Create Pack"}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
