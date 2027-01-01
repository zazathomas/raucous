import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent, JSX } from "react";

import type { ContentPackFull, ContentPackMeta } from "@raucous/shared";

import { useClubAuth } from "../context/ClubAuthContext";
import {
  createPack,
  deletePack,
  fetchPack,
  fetchPacks,
  importPack,
  updatePack,
} from "../lib/api";
import { SheetModal } from "./ui";
import { BrowseView } from "./pack-workshop/BrowseView";
import { EditorView } from "./pack-workshop/EditorView";
import { ImportView } from "./pack-workshop/ImportView";
import { GAME_META, subcategoryOptions } from "./pack-workshop/gameMeta";
import {
  extractImportMeta,
  normalizeBanterImportItems,
  normalizeCharadesImportItems,
  normalizeDebateImportItems,
  normalizeDoodleDriftImportItems,
  normalizeDoOrDrinkImportItems,
  normalizeImposterImportItems,
  normalizeLastPeekImportItems,
  normalizeNaWhoImportItems,
  normalizeNpatImportItems,
  normalizeRiddlesImportItems,
  normalizeTabooImportItems,
  normalizeTriviaImportItems,
  normalizeWavelengthImportItems,
  normalizeWordShakeImportItems,
  slugifyFileName,
} from "./pack-workshop/importNormalizers";
import type { ImportMeta } from "./pack-workshop/importNormalizers";
import { SAMPLE_PACK_JSON } from "./pack-workshop/samples";
import { errorMessage } from "./pack-workshop/types";
import type { WorkshopGameId } from "./pack-workshop/types";
import { usePackEditor } from "./pack-workshop/usePackEditor";

export type { WorkshopGameId } from "./pack-workshop/types";

type WorkshopView = "browse" | "edit" | "import";

export function PackWorkshopModal({
  open,
  onClose,
  initialGameId = "trivia",
  clubToken,
  onPacksChanged,
}: {
  open: boolean;
  onClose: () => void;
  initialGameId?: WorkshopGameId;
  clubToken?: string | null;
  onPacksChanged?: () => void;
}): JSX.Element | null {
  const { clubAuth } = useClubAuth();
  const profile = clubAuth?.profile ?? null;
  const authToken = clubToken ?? clubAuth?.token ?? null;

  const editor = usePackEditor();
  const { setEditorError, setBulkText } = editor;

  const [gameId, setGameId] = useState<WorkshopGameId>(initialGameId);
  const [view, setView] = useState<WorkshopView>("browse");

  const [packs, setPacks] = useState<ContentPackMeta[]>([]);
  const [packsLoading, setPacksLoading] = useState(true);
  const [packsError, setPacksError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [subcategoryFilter, setSubcategoryFilter] = useState<string | null>(null);

  /* Import state */
  const [importJsonText, setImportJsonText] = useState("");
  const [importTitle, setImportTitle] = useState("");
  const [importCategory, setImportCategory] = useState("");
  const [importDescription, setImportDescription] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  /* Reset to browse whenever the modal opens. */
  useEffect(() => {
    if (!open) return;
    setGameId(initialGameId);
    setView("browse");
    setDeleteConfirmId(null);
    setBusyPackId(null);
    setEditorError(null);
    setImportError(null);
    setNotice(null);
    setSubcategoryFilter(null);
    setBulkText("");
    setReloadKey((key) => key + 1);
  }, [open, initialGameId, setEditorError, setBulkText]);

  /* Load pack list for the active game. */
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPacksLoading(true);
    setPacksError(null);
    fetchPacks(gameId)
      .then((result) => {
        if (cancelled) return;
        setPacks(result);
        setPacksLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPacksError(errorMessage(error, "Could not load packs for this game."));
        setPacksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, gameId, reloadKey]);

  const refreshPacks = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const changeGameTab = useCallback(
    (next: WorkshopGameId) => {
      if (next !== gameId) {
        setPacks([]);
      }
      setGameId(next);
      setView("browse");
      setDeleteConfirmId(null);
      setNotice(null);
      setPacksError(null);
      setSubcategoryFilter(null);
    },
    [gameId],
  );

  /* ---------------------------------------------------------------- */
  /* Browse actions                                                    */
  /* ---------------------------------------------------------------- */

  const startNewPack = editor.startNewPack;
  const loadFromPack = editor.loadFromPack;

  const handleNewPack = useCallback(() => {
    startNewPack(gameId);
    setNotice(null);
    setView("edit");
  }, [startNewPack, gameId]);

  const enterEditorFromPack = useCallback(
    (pack: ContentPackFull, duplicate: boolean) => {
      loadFromPack(pack, duplicate);
      setNotice(null);
      setView("edit");
    },
    [loadFromPack],
  );

  const handleDuplicate = useCallback(
    async (packId: string) => {
      setBusyPackId(packId);
      setPacksError(null);
      try {
        const full = await fetchPack(packId);
        enterEditorFromPack(full, true);
      } catch (error) {
        setPacksError(errorMessage(error, "Could not copy that pack."));
      } finally {
        setBusyPackId(null);
      }
    },
    [enterEditorFromPack],
  );

  const handleEdit = useCallback(
    async (packId: string) => {
      setBusyPackId(packId);
      setPacksError(null);
      try {
        const full = await fetchPack(packId);
        enterEditorFromPack(full, false);
      } catch (error) {
        setPacksError(errorMessage(error, "Could not open that pack."));
      } finally {
        setBusyPackId(null);
      }
    },
    [enterEditorFromPack],
  );

  const handleExport = useCallback(async (pack: ContentPackMeta) => {
    setBusyPackId(pack.id);
    setPacksError(null);
    try {
      const full = await fetchPack(pack.id);
      const exportPayload = {
        gameId: full.gameId,
        title: full.title,
        description: full.description,
        category: full.category,
        items: full.items,
      };
      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = slugifyFileName(pack.title) + ".json";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setPacksError(errorMessage(error, "Could not export that pack."));
    } finally {
      setBusyPackId(null);
    }
  }, []);

  const handleDelete = useCallback(
    async (packId: string) => {
      setBusyPackId(packId);
      setPacksError(null);
      try {
        await deletePack(packId, authToken);
        setDeleteConfirmId(null);
        setNotice("Pack deleted.");
        onPacksChanged?.();
        refreshPacks();
      } catch (error) {
        setPacksError(errorMessage(error, "Could not delete that pack."));
      } finally {
        setBusyPackId(null);
      }
    },
    [authToken, onPacksChanged, refreshPacks],
  );

  /* ---------------------------------------------------------------- */
  /* Editor actions                                                    */
  /* ---------------------------------------------------------------- */

  const handleSavePack = useCallback(async () => {
    const title = editor.draftTitle.trim();
    if (!title) {
      setEditorError("Give your pack a title.");
      return;
    }
    setEditorError(null);

    const draft = editor.buildSavePayload(gameId);
    if (!draft.ok) {
      setEditorError(draft.error);
      return;
    }

    const meta = GAME_META[gameId];
    const description = editor.draftDescription.trim();
    const draftId = editor.draftId;

    editor.setSaving(true);
    try {
      if (draftId) {
        await updatePack(
          draftId,
          {
            title,
            description,
            category: draft.category,
            items: draft.items,
          },
          authToken,
        );
      } else {
        await createPack({
          gameId,
          title,
          description,
          category: draft.category,
          items: draft.items,
          ...(authToken ? { clubProfileToken: authToken } : {}),
        });
      }
      setNotice(meta.packNounCap + (draftId ? " updated." : " created."));
      onPacksChanged?.();
      setSubcategoryFilter(null);
      refreshPacks();
      setView("browse");
    } catch (error) {
      setEditorError(errorMessage(error, "Could not save the " + meta.packNoun + "."));
    } finally {
      editor.setSaving(false);
    }
  }, [editor, gameId, authToken, onPacksChanged, refreshPacks, setEditorError]);

  /* ---------------------------------------------------------------- */
  /* Import actions                                                    */
  /* ---------------------------------------------------------------- */

  const startImport = useCallback(() => {
    setImportJsonText("");
    setImportTitle("");
    setImportCategory("");
    setImportDescription("");
    setImportError(null);
    setNotice(null);
    setView("import");
  }, []);

  const loadSampleJson = useCallback(() => {
    setImportJsonText(SAMPLE_PACK_JSON[gameId]);
    setImportError(null);
  }, [gameId]);

  const handleImportFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportJsonText(text);
      setImportError(null);
    } catch {
      setImportError("Could not read that file. Try pasting the JSON instead.");
    } finally {
      input.value = "";
    }
  }, []);

  const handleImportSubmit = useCallback(async () => {
    const raw = importJsonText.trim();
    if (!raw) {
      setImportError("Paste some pack JSON or choose a .json file first.");
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      setImportError("That is not valid JSON. Check for missing commas or quotes.");
      return;
    }

    let meta: ImportMeta;
    try {
      meta = extractImportMeta(parsed);
    } catch (error) {
      setImportError(errorMessage(error, "Unsupported pack format."));
      return;
    }

    const title = (meta.title?.trim() ? meta.title : importTitle).trim();
    if (!title) {
      setImportError("Add a pack title, or include a \"title\" field in the JSON.");
      return;
    }
    if (meta.items.length === 0) {
      setImportError("The JSON needs at least one item in its items list.");
      return;
    }
    const description = (
      meta.description?.trim() ? meta.description : importDescription
    ).trim();
    const fallbackCategory = GAME_META[gameId].defaultCategory;
    const category =
      (meta.category?.trim() ? meta.category : importCategory).trim() ||
      fallbackCategory;

    let items: unknown[] = meta.items;
    if (gameId === "trivia") {
      let normalized: ReturnType<typeof normalizeTriviaImportItems>;
      try {
        normalized = normalizeTriviaImportItems(meta.items, category);
      } catch (error) {
        setImportError(errorMessage(error, "Could not normalize Trivia items."));
        return;
      }
      if (normalized.length === 0) {
        setImportError(
          "Each Trivia item needs a prompt and a valid answer setup (2-8 options, true/false, or accepted answers).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "charades") {
      const normalized = normalizeCharadesImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each Charades prompt needs text to act out (plus optional category, difficulty, and hint).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "imposter") {
      const normalized = normalizeImposterImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each Imposter item needs a word (plus optional category, difficulty, and hint).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "debate") {
      const normalized = normalizeDebateImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each Debate item needs a motion (plus optional category, difficulty, and context).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "npat") {
      const normalized = normalizeNpatImportItems(meta.items);
      if (normalized.length === 0) {
        setImportError("Each NPAT item needs a column label (plus optional placeholder and hint).");
        return;
      }
      items = normalized;
    } else if (gameId === "taboo") {
      const normalized = normalizeTabooImportItems(meta.items, category);
      if (!normalized.ok) {
        setImportError(normalized.error);
        return;
      }
      if (normalized.items.length === 0) {
        setImportError(
          "Each Taboo item needs a word plus 3 to 6 forbidden words (and a category).",
        );
        return;
      }
      items = normalized.items;
    } else if (gameId === "nawho") {
      const normalized = normalizeNaWhoImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each Most Likely To… item needs a prompt (plus optional category and spice: chill, chaos, or spicy).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "banter") {
      const normalized = normalizeBanterImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each Banter item needs a prompt (plus optional category and roundType: standard or final).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "doordrink") {
      const normalized = normalizeDoOrDrinkImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each Do or Drink card needs a prompt (plus optional type: solo/table, shots: 1-3, and spice: chill/chaos/spicy).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "wavelength") {
      const normalized = normalizeWavelengthImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each On The Dial spectrum needs a leftLabel and a different rightLabel (plus optional category, difficulty, and hint).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "wordshake") {
      const normalized = normalizeWordShakeImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each Word Shake item needs a word of 3 to 14 letters A–Z (plus optional category and hint).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "riddles") {
      const normalized = normalizeRiddlesImportItems(meta.items, category);
      if (normalized.length === 0) {
        setImportError(
          "Each Riddle Me This item needs a riddle (min 4 chars) and an answer (plus optional aliases, hint, explanation, category, and difficulty).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "lastpeek") {
      const normalized = normalizeLastPeekImportItems(meta.items);
      if (normalized.length === 0) {
        setImportError(
          "Each Last Peek arena needs a name, a location, three windowLabels, and a flavor line (plus optional paletteKey: rooftop, courtyard, arcade, harbor, neon, or market).",
        );
        return;
      }
      items = normalized;
    } else if (gameId === "doodledrift") {
      const normalized = normalizeDoodleDriftImportItems(meta.items);
      if (normalized.length === 0) {
        setImportError(
          "Each Doodle Drift prompt needs a prompt and 2 to 4 plausible decoys (plus optional difficulty: easy, medium, or hard, and a tag).",
        );
        return;
      }
      items = normalized;
    }

    setImporting(true);
    setImportError(null);
    try {
      const created = await importPack({
        gameId,
        title,
        description,
        category,
        items,
        ...(authToken ? { clubProfileToken: authToken } : {}),
      });
      setNotice("Imported " + created.title + " with " + created.items.length + " items.");
      onPacksChanged?.();
      setSubcategoryFilter(null);
      refreshPacks();
      setView("browse");
    } catch (error) {
      setImportError(errorMessage(error, "Could not import that pack."));
    } finally {
      setImporting(false);
    }
  }, [
    importJsonText,
    importTitle,
    importCategory,
    importDescription,
    gameId,
    authToken,
    onPacksChanged,
    refreshPacks,
  ]);

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */

  const meta = GAME_META[gameId];
  const availableSubcategories = subcategoryOptions(packs, gameId);

  const modalTitle =
    view === "edit"
      ? (editor.draftId ? "Edit " : "New ") + meta.label + " " + meta.packNounCap
      : view === "import"
        ? "Import " + meta.label + " " + meta.packNounCap
        : "GM Pack Workshop";

  const modalSubtitle =
    view === "browse"
      ? "Build packs & custom regional editions for all 14 games, or remix a built-in one."
      : view === "edit"
        ? "Changes go live for this game room as soon as you save."
        : "Paste pack JSON or upload a .json file exported from another game night.";

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={modalTitle}
      subtitle={modalSubtitle}
      maxWidthClass="max-w-2xl"
    >
      {view === "browse" ? (
        <BrowseView
          gameId={gameId}
          onChangeGameTab={changeGameTab}
          packs={packs}
          packsLoading={packsLoading}
          packsError={packsError}
          notice={notice}
          subcategoryFilter={subcategoryFilter}
          onSubcategoryFilterChange={setSubcategoryFilter}
          busyPackId={busyPackId}
          deleteConfirmId={deleteConfirmId}
          onDeleteConfirmChange={setDeleteConfirmId}
          profileId={profile?.id ?? null}
          onNewPack={handleNewPack}
          onStartImport={startImport}
          onRetry={refreshPacks}
          onDuplicate={handleDuplicate}
          onEdit={handleEdit}
          onExport={handleExport}
          onDelete={handleDelete}
        />
      ) : null}

      {view === "edit" ? (
        <EditorView
          gameId={gameId}
          editor={editor}
          availableSubcategories={availableSubcategories}
          onBack={() => {
            setView("browse");
            setEditorError(null);
          }}
          onSave={() => void handleSavePack()}
        />
      ) : null}

      {view === "import" ? (
        <ImportView
          gameId={gameId}
          availableSubcategories={availableSubcategories}
          importJsonText={importJsonText}
          onImportJsonTextChange={setImportJsonText}
          importTitle={importTitle}
          onImportTitleChange={setImportTitle}
          importCategory={importCategory}
          onImportCategoryChange={setImportCategory}
          importDescription={importDescription}
          onImportDescriptionChange={setImportDescription}
          importError={importError}
          importing={importing}
          onBack={() => {
            setView("browse");
            setImportError(null);
          }}
          onLoadSample={loadSampleJson}
          onImportFile={(event) => void handleImportFile(event)}
          onSubmit={() => void handleImportSubmit()}
        />
      ) : null}
    </SheetModal>
  );
}
