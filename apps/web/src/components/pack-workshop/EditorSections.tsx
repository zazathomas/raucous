import { ListPlus, Plus } from "lucide-react";
import type { JSX, ReactNode } from "react";

import { Button } from "../ui";
import {
  CharadesPromptCard,
  DebateTopicCard,
  ImposterWordCard,
  TriviaQuestionCard,
} from "./CoreGameEditors";
import {
  BanterPromptCard,
  DoodleDriftPromptCard,
  DoOrDrinkCardEditor,
  LastPeekArenaCard,
  NaWhoPromptCard,
  NpatCategoryCard,
  RiddleCardEditor,
  SpectrumCardEditor,
  TabooCardEditor,
  WordShakeWordEditor,
} from "./PartyGameEditors";
import {
  DIFFICULTY_OPTIONS,
  INPUT_CLASS,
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
import type { PackEditorHandle } from "./usePackEditor";

/* -------------------------------------------------------------------------- */
/* Shared section building blocks                                             */
/* -------------------------------------------------------------------------- */

function EditorSectionHeader({
  title,
  count,
  actionLabel,
  onAction,
}: {
  title: string;
  count: number;
  actionLabel: string;
  onAction: () => void;
}): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
        {title}
        <span className="ml-1.5 font-semibold text-ink tabular-nums">{count}</span>
      </h3>
      <Button variant="secondary" size="sm" onClick={onAction}>
        <Plus className="h-4 w-4" />
        {actionLabel}
      </Button>
    </div>
  );
}

function EmptyDraftNotice({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong bg-card px-4 py-6 text-center text-sm text-stone">
      {children}
    </div>
  );
}

function SegmentedOptions<T extends string | number>({
  options,
  value,
  onChange,
  columns = 3,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  columns?: 2 | 3;
}): JSX.Element {
  return (
    <div
      className={cn(
        "grid gap-1 rounded-xl border border-line bg-card p-1",
        columns === 2 ? "grid-cols-2" : "grid-cols-3",
      )}
    >
      {options.map((option) => (
        <SegmentedButton
          key={String(option.value)}
          active={value === option.value}
          label={option.label}
          onClick={() => onChange(option.value)}
        />
      ))}
    </div>
  );
}

function BulkPastePanel({
  title,
  text,
  onTextChange,
  placeholder,
  ariaLabel,
  onAdd,
  children,
}: {
  title: string;
  text: string;
  onTextChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  onAdd: () => void;
  children?: ReactNode;
}): JSX.Element {
  return (
    <div className="space-y-2.5 rounded-2xl border border-line bg-card-alt/70 p-3.5">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        <ListPlus className="h-4 w-4 text-terracotta" />
        {title}
      </p>
      <textarea
        rows={3}
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={TEXTAREA_CLASS}
      />
      {children}
      <Button variant="secondary" size="sm" onClick={onAdd}>
        <ListPlus className="h-4 w-4" />
        Add All from Paste
      </Button>
    </div>
  );
}

function BulkCategoryInput({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
}): JSX.Element {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder="Default category"
      aria-label={ariaLabel}
      className={INPUT_CLASS}
    />
  );
}

function AddAnotherButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}): JSX.Element {
  return (
    <Button variant="secondary" size="md" fullWidth onClick={onClick}>
      <Plus className="h-4 w-4" />
      {label}
    </Button>
  );
}

/* -------------------------------------------------------------------------- */
/* Core game sections                                                         */
/* -------------------------------------------------------------------------- */

export function TriviaEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Questions"
        count={editor.draftTrivia.length}
        actionLabel="Add Question"
        onAction={editor.addTriviaItem}
      />
      {editor.draftTrivia.length === 0 ? (
        <EmptyDraftNotice>
          No questions yet. Tap “Add Question” to start building.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftTrivia.map((item, index) => (
            <TriviaQuestionCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateTriviaItem(index, patch)}
              onRemove={() => editor.removeTriviaItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Another Question" onClick={editor.addTriviaItem} />
    </section>
  );
}

export function CharadesEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Prompts"
        count={editor.draftCharades.length}
        actionLabel="Add Prompt"
        onAction={editor.addCharadesItem}
      />
      <BulkPastePanel
        title="Bulk paste prompts"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One prompt per line. Optional pipe format:\nDoing a cannonball | Actions | easy | Pool party"
        }
        ariaLabel="Bulk charades prompts"
        onAdd={editor.addBulkPrompts}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <BulkCategoryInput
            value={editor.bulkCategory}
            onChange={editor.setBulkCategory}
            ariaLabel="Bulk prompt default category"
          />
          <SegmentedOptions
            options={DIFFICULTY_OPTIONS}
            value={editor.bulkDifficulty}
            onChange={editor.setBulkDifficulty}
          />
        </div>
      </BulkPastePanel>
      {editor.draftCharades.length === 0 ? (
        <EmptyDraftNotice>
          No prompts yet. Paste a list above or tap “Add Prompt”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftCharades.map((item, index) => (
            <CharadesPromptCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateCharadesItem(index, patch)}
              onRemove={() => editor.removeCharadesItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Prompt" onClick={editor.addCharadesItem} />
    </section>
  );
}

export function ImposterEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Words"
        count={editor.draftImposter.length}
        actionLabel="Add Word"
        onAction={editor.addImposterItem}
      />
      <BulkPastePanel
        title="Bulk paste words"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One word per line. Optional pipe format:\nEspresso | Food & Drink | easy | A morning ritual"
        }
        ariaLabel="Bulk imposter words"
        onAdd={editor.addBulkWords}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <BulkCategoryInput
            value={editor.bulkCategory}
            onChange={editor.setBulkCategory}
            ariaLabel="Bulk word default category"
          />
          <SegmentedOptions
            options={DIFFICULTY_OPTIONS}
            value={editor.bulkDifficulty}
            onChange={editor.setBulkDifficulty}
          />
        </div>
      </BulkPastePanel>
      {editor.draftImposter.length === 0 ? (
        <EmptyDraftNotice>
          No words yet. Paste a list above or tap “Add Word”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftImposter.map((item, index) => (
            <ImposterWordCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateImposterItem(index, patch)}
              onRemove={() => editor.removeImposterItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Word" onClick={editor.addImposterItem} />
    </section>
  );
}

export function DebateEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Topics"
        count={editor.draftDebate.length}
        actionLabel="Add Topic"
        onAction={editor.addDebateItem}
      />
      <BulkPastePanel
        title="Bulk paste motions"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One motion per line. Optional pipe format:\nPineapple belongs on pizza | Food Fights | medium | Defend your stance with a story"
        }
        ariaLabel="Bulk debate motions"
        onAdd={editor.addBulkTopics}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <BulkCategoryInput
            value={editor.bulkCategory}
            onChange={editor.setBulkCategory}
            ariaLabel="Bulk topic default category"
          />
          <SegmentedOptions
            options={DIFFICULTY_OPTIONS}
            value={editor.bulkDifficulty}
            onChange={editor.setBulkDifficulty}
          />
        </div>
      </BulkPastePanel>
      {editor.draftDebate.length === 0 ? (
        <EmptyDraftNotice>
          No topics yet. Paste a list above or tap “Add Topic”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftDebate.map((item, index) => (
            <DebateTopicCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateDebateItem(index, patch)}
              onRemove={() => editor.removeDebateItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Topic" onClick={editor.addDebateItem} />
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Party game sections                                                        */
/* -------------------------------------------------------------------------- */

export function NpatEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Columns"
        count={editor.draftNpat.length}
        actionLabel="Add Column"
        onAction={editor.addNpatItem}
      />
      <BulkPastePanel
        title="Bulk paste columns"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One column per line. Optional pipe format:\nNigerian Name | e.g. Chinedu, Amina, Tunde... | Any Naija first name"
        }
        ariaLabel="Bulk NPAT columns"
        onAdd={editor.addBulkNpat}
      />
      {editor.draftNpat.length === 0 ? (
        <EmptyDraftNotice>
          No columns yet. Paste a list above or tap “Add Column”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftNpat.map((item, index) => (
            <NpatCategoryCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateNpatItem(index, patch)}
              onRemove={() => editor.removeNpatItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Column" onClick={editor.addNpatItem} />
    </section>
  );
}

export function TabooEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Cards"
        count={editor.draftTaboo.length}
        actionLabel="Add Card"
        onAction={editor.addTabooItem}
      />
      <BulkPastePanel
        title="Bulk paste cards"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One card per line. Optional pipe format:\nJollof | Party, Rice, Stew, Naija | Food & Drink | easy"
        }
        ariaLabel="Bulk Taboo cards"
        onAdd={editor.addBulkTaboo}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <BulkCategoryInput
            value={editor.bulkCategory}
            onChange={editor.setBulkCategory}
            ariaLabel="Bulk Taboo default category"
          />
          <SegmentedOptions
            options={DIFFICULTY_OPTIONS}
            value={editor.bulkDifficulty}
            onChange={editor.setBulkDifficulty}
          />
        </div>
      </BulkPastePanel>
      {editor.draftTaboo.length === 0 ? (
        <EmptyDraftNotice>
          No cards yet. Paste a list above or tap “Add Card”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftTaboo.map((item, index) => (
            <TabooCardEditor
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateTabooItem(index, patch)}
              onRemove={() => editor.removeTabooItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Card" onClick={editor.addTabooItem} />
    </section>
  );
}

export function NaWhoEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Prompts"
        count={editor.draftNaWho.length}
        actionLabel="Add Prompt"
        onAction={editor.addNaWhoItem}
      />
      <BulkPastePanel
        title="Bulk paste prompts"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One prompt per line. Optional pipe format:\nForward a 12-minute voice note | Family & WhatsApp | chaos"
        }
        ariaLabel="Bulk Most Likely To… prompts"
        onAdd={editor.addBulkNaWho}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <BulkCategoryInput
            value={editor.bulkCategory}
            onChange={editor.setBulkCategory}
            ariaLabel="Bulk Most Likely To… default category"
          />
          <SegmentedOptions
            options={SPICE_OPTIONS}
            value={editor.bulkSpice}
            onChange={editor.setBulkSpice}
          />
        </div>
      </BulkPastePanel>
      {editor.draftNaWho.length === 0 ? (
        <EmptyDraftNotice>
          No prompts yet. Paste a list above or tap “Add Prompt”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftNaWho.map((item, index) => (
            <NaWhoPromptCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateNaWhoItem(index, patch)}
              onRemove={() => editor.removeNaWhoItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Prompt" onClick={editor.addNaWhoItem} />
    </section>
  );
}

export function BanterEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Prompts"
        count={editor.draftBanter.length}
        actionLabel="Add Prompt"
        onAction={editor.addBanterItem}
      />
      <BulkPastePanel
        title="Bulk paste prompts"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One prompt per line. Optional pipe format:\nNEPA takes the light mid-Zoom | Lagos Life | standard"
        }
        ariaLabel="Bulk Banter prompts"
        onAdd={editor.addBulkBanter}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <BulkCategoryInput
            value={editor.bulkCategory}
            onChange={editor.setBulkCategory}
            ariaLabel="Bulk Banter default category"
          />
          <SegmentedOptions
            options={ROUND_TYPE_OPTIONS}
            value={editor.bulkRoundType}
            onChange={editor.setBulkRoundType}
            columns={2}
          />
        </div>
      </BulkPastePanel>
      {editor.draftBanter.length === 0 ? (
        <EmptyDraftNotice>
          No prompts yet. Paste a list above or tap “Add Prompt”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftBanter.map((item, index) => (
            <BanterPromptCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateBanterItem(index, patch)}
              onRemove={() => editor.removeBanterItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Prompt" onClick={editor.addBanterItem} />
    </section>
  );
}

export function DoOrDrinkEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Do or Drink Cards"
        count={editor.draftDoOrDrink.length}
        actionLabel="Add Card"
        onAction={editor.addDoOrDrinkItem}
      />
      <BulkPastePanel
        title="Bulk paste cards"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One card per line. Optional pipe format:\nCall a friend and ask for ₦50k | solo | 2 | chaos\nTake 1 shot if you're always late | table | 1 | chill"
        }
        ariaLabel="Bulk Do or Drink cards"
        onAdd={editor.addBulkDoOrDrink}
      >
        <div className="grid gap-2 sm:grid-cols-3">
          <SegmentedOptions
            options={DOORDRINK_TYPE_OPTIONS.map((option) => ({
              value: option.value,
              label: option.value === "solo" ? "Solo" : "Table",
            }))}
            value={editor.bulkDoOrDrinkType}
            onChange={editor.setBulkDoOrDrinkType}
            columns={2}
          />
          <SegmentedOptions
            options={DOORDRINK_SHOT_OPTIONS.map((option) => ({
              value: option.value,
              label: option.value + "x",
            }))}
            value={editor.bulkDoOrDrinkShots}
            onChange={editor.setBulkDoOrDrinkShots}
          />
          <SegmentedOptions
            options={SPICE_OPTIONS}
            value={editor.bulkSpice}
            onChange={editor.setBulkSpice}
          />
        </div>
      </BulkPastePanel>
      {editor.draftDoOrDrink.length === 0 ? (
        <EmptyDraftNotice>
          No cards yet. Paste a list above or tap “Add Card”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftDoOrDrink.map((item, index) => (
            <DoOrDrinkCardEditor
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateDoOrDrinkItem(index, patch)}
              onRemove={() => editor.removeDoOrDrinkItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Card" onClick={editor.addDoOrDrinkItem} />
    </section>
  );
}

export function WavelengthEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Spectrums"
        count={editor.draftWavelength.length}
        actionLabel="Add Spectrum"
        onAction={editor.addWavelengthItem}
      />
      <BulkPastePanel
        title="Bulk paste spectrums"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One spectrum per line. Optional pipe format:\nSapa | Soft Life | Naija Edition | easy | Bank alert vs brunch"
        }
        ariaLabel="Bulk On The Dial spectrums"
        onAdd={editor.addBulkSpectra}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <BulkCategoryInput
            value={editor.bulkCategory}
            onChange={editor.setBulkCategory}
            ariaLabel="Bulk spectrum default category"
          />
          <SegmentedOptions
            options={DIFFICULTY_OPTIONS}
            value={editor.bulkDifficulty}
            onChange={editor.setBulkDifficulty}
          />
        </div>
      </BulkPastePanel>
      {editor.draftWavelength.length === 0 ? (
        <EmptyDraftNotice>
          No spectrums yet. Paste a list above or tap “Add Spectrum”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftWavelength.map((item, index) => (
            <SpectrumCardEditor
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateWavelengthItem(index, patch)}
              onRemove={() => editor.removeWavelengthItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Spectrum" onClick={editor.addWavelengthItem} />
    </section>
  );
}

export function RiddleEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Riddles"
        count={editor.draftRiddles.length}
        actionLabel="Add Riddle"
        onAction={editor.addRiddleItem}
      />
      <BulkPastePanel
        title="Bulk paste riddles"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One riddle per line. Optional pipe format:\nI have towns but no houses... | A map | map, atlas | Bank alert vs brunch | Explanation | Classic | easy"
        }
        ariaLabel="Bulk Riddle Me This riddles"
        onAdd={editor.addBulkRiddles}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <BulkCategoryInput
            value={editor.bulkCategory}
            onChange={editor.setBulkCategory}
            ariaLabel="Bulk riddle default category"
          />
          <SegmentedOptions
            options={DIFFICULTY_OPTIONS}
            value={editor.bulkDifficulty}
            onChange={editor.setBulkDifficulty}
          />
        </div>
      </BulkPastePanel>
      {editor.draftRiddles.length === 0 ? (
        <EmptyDraftNotice>
          No riddles yet. Paste a list above or tap “Add Riddle”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftRiddles.map((item, index) => (
            <RiddleCardEditor
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateRiddleItem(index, patch)}
              onRemove={() => editor.removeRiddleItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Riddle" onClick={editor.addRiddleItem} />
    </section>
  );
}

export function LastPeekEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Arenas"
        count={editor.draftLastPeekArenas.length}
        actionLabel="Add Arena"
        onAction={editor.addLastPeekArenaItem}
      />
      <BulkPastePanel
        title="Bulk paste arenas"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One arena per line. Pipe format:\nIkeja Rooftop | Ikeja, Lagos | Water Tank, Billboard, AC Unit | AC units hum under the billboard glow"
        }
        ariaLabel="Bulk Last Peek arenas"
        onAdd={editor.addBulkLastPeekArenas}
      />
      {editor.draftLastPeekArenas.length === 0 ? (
        <EmptyDraftNotice>
          No arenas yet. Paste a list above or tap “Add Arena”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftLastPeekArenas.map((item, index) => (
            <LastPeekArenaCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateLastPeekArenaItem(index, patch)}
              onRemove={() => editor.removeLastPeekArenaItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Arena" onClick={editor.addLastPeekArenaItem} />
    </section>
  );
}

export function DoodleDriftEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Prompts"
        count={editor.draftDoodleDriftPrompts.length}
        actionLabel="Add Prompt"
        onAction={editor.addDoodleDriftPromptItem}
      />
      <BulkPastePanel
        title="Bulk paste prompts"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One prompt per line. Pipe format:\nA goat driving a yellow danfo | A goat riding a bicycle, A ram driving a keke, A goat blowing a whistle | easy | Lagos Chaos"
        }
        ariaLabel="Bulk Doodle Drift prompts"
        onAdd={editor.addBulkDoodleDriftPrompts}
      >
        <SegmentedOptions
          options={DIFFICULTY_OPTIONS}
          value={editor.bulkDifficulty}
          onChange={editor.setBulkDifficulty}
        />
      </BulkPastePanel>
      {editor.draftDoodleDriftPrompts.length === 0 ? (
        <EmptyDraftNotice>
          No prompts yet. Paste a list above or tap “Add Prompt”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftDoodleDriftPrompts.map((item, index) => (
            <DoodleDriftPromptCard
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateDoodleDriftPromptItem(index, patch)}
              onRemove={() => editor.removeDoodleDriftPromptItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Prompt" onClick={editor.addDoodleDriftPromptItem} />
    </section>
  );
}

export function WordShakeEditorSection({ editor }: { editor: PackEditorHandle }): JSX.Element {
  return (
    <section className="space-y-3">
      <EditorSectionHeader
        title="Bonus Words"
        count={editor.draftWordShake.length}
        actionLabel="Add Word"
        onAction={editor.addWordShakeItem}
      />
      <BulkPastePanel
        title="Bulk paste bonus words"
        text={editor.bulkText}
        onTextChange={editor.setBulkText}
        placeholder={
          "One word per line. Optional pipe format:\nJOLLOF | Naija Vibes | Party rice everyone fights over"
        }
        ariaLabel="Bulk Word Shake bonus words"
        onAdd={editor.addBulkWordShake}
      >
        <BulkCategoryInput
          value={editor.bulkCategory}
          onChange={editor.setBulkCategory}
          ariaLabel="Bulk bonus word default category"
        />
      </BulkPastePanel>
      {editor.draftWordShake.length === 0 ? (
        <EmptyDraftNotice>
          No bonus words yet. Paste a list above or tap “Add Word”.
        </EmptyDraftNotice>
      ) : (
        <div className="space-y-3">
          {editor.draftWordShake.map((item, index) => (
            <WordShakeWordEditor
              key={item.id}
              index={index}
              item={item}
              onChange={(patch) => editor.updateWordShakeItem(index, patch)}
              onRemove={() => editor.removeWordShakeItem(index)}
            />
          ))}
        </div>
      )}
      <AddAnotherButton label="Add Word" onClick={editor.addWordShakeItem} />
    </section>
  );
}
