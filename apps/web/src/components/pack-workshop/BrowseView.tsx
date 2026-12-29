import {
  Check,
  CircleAlert,
  Download,
  FileUp,
  LoaderCircle,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { JSX } from "react";

import type { ContentPackMeta } from "@raucous/shared";

import { Button, Pill } from "../ui";
import { FilterChip, cn } from "./formPrimitives";
import { GAME_META, WORKSHOP_GAME_IDS, subcategoryKey, subcategoryOptions } from "./gameMeta";
import type { WorkshopGameId } from "./types";

export function BrowseView({
  gameId,
  onChangeGameTab,
  packs,
  packsLoading,
  packsError,
  notice,
  subcategoryFilter,
  onSubcategoryFilterChange,
  busyPackId,
  deleteConfirmId,
  onDeleteConfirmChange,
  profileId,
  onNewPack,
  onStartImport,
  onRetry,
  onDuplicate,
  onEdit,
  onExport,
  onDelete,
}: {
  gameId: WorkshopGameId;
  onChangeGameTab: (next: WorkshopGameId) => void;
  packs: ContentPackMeta[];
  packsLoading: boolean;
  packsError: string | null;
  notice: string | null;
  subcategoryFilter: string | null;
  onSubcategoryFilterChange: (value: string | null) => void;
  busyPackId: string | null;
  deleteConfirmId: string | null;
  onDeleteConfirmChange: (value: string | null) => void;
  profileId: string | null;
  onNewPack: () => void;
  onStartImport: () => void;
  onRetry: () => void;
  onDuplicate: (packId: string) => void;
  onEdit: (packId: string) => void;
  onExport: (pack: ContentPackMeta) => void;
  onDelete: (packId: string) => void;
}): JSX.Element {
  const meta = GAME_META[gameId];
  const packNoun = meta.packNoun;
  const packNounPlural = meta.packNoun === "pack" ? "packs" : "decks";
  const packNounCap = meta.packNounCap;
  const itemNoun = meta.itemNoun;
  const itemNounPlural = meta.itemNounPlural;
  const newPackLabel = "New " + meta.label + " " + meta.packNounCap;

  const availableSubcategories = subcategoryOptions(packs, gameId);

  const subcategoryFilters = availableSubcategories
    .map((name) => ({
      name,
      count: packs.filter((pack) => subcategoryKey(pack.category) === subcategoryKey(name))
        .length,
    }))
    .filter((option) => option.count > 0);

  const activeSubcategory = (() => {
    if (!subcategoryFilter) return null;
    const match = subcategoryFilters.find(
      (option) => option.name.toLowerCase() === subcategoryFilter.toLowerCase(),
    );
    return match ? match.name : null;
  })();

  const visiblePacks =
    activeSubcategory !== null
      ? packs.filter(
          (pack) => subcategoryKey(pack.category) === subcategoryKey(activeSubcategory),
        )
      : packs;
  const builtinPacks = visiblePacks.filter((pack) => pack.isBuiltin);
  const customPacks = visiblePacks.filter((pack) => !pack.isBuiltin);

  /** A custom pack authored by a signed-in Club Profile other than ours. */
  const isOwnedByAnother = (pack: ContentPackMeta): boolean =>
    Boolean(pack.authorProfileId) && pack.authorProfileId !== profileId;

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Game family"
        className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-card-alt p-1 sm:grid-cols-5"
      >
        {WORKSHOP_GAME_IDS.map((tabGameId) => {
          const active = gameId === tabGameId;
          return (
            <button
              key={tabGameId}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangeGameTab(tabGameId)}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border px-1.5 py-1 text-[11px] font-semibold leading-tight transition-colors sm:text-xs",
                active
                  ? "border-transparent bg-card text-ink shadow-[0_1px_2px_rgba(31,26,23,0.12)]"
                  : "border-line/60 bg-card/55 text-stone hover:border-line-strong hover:bg-card hover:text-ink",
              )}
            >
              {GAME_META[tabGameId].label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="md" onClick={onNewPack}>
          <Plus className="h-4 w-4" />
          {newPackLabel}
        </Button>
        <Button variant="secondary" size="md" onClick={onStartImport}>
          <FileUp className="h-4 w-4" />
          Import JSON
        </Button>
      </div>

      {notice ? (
        <p className="animate-pop flex items-center gap-2 rounded-xl border border-sage/30 bg-sage-soft px-3.5 py-2.5 text-sm font-medium text-[#1F5A45]">
          <Check className="h-4 w-4 shrink-0" />
          {notice}
        </p>
      ) : null}

      {packsError ? (
        <div className="rounded-xl border border-terracotta/30 bg-terracotta-soft px-3.5 py-3 text-sm text-[#9E371E]">
          <p className="flex items-start gap-2">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{packsError}</span>
          </p>
          <Button variant="secondary" size="sm" className="mt-2.5" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : null}

      {packsLoading && packs.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-card px-4 py-8 text-sm text-stone">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading packs…
        </div>
      ) : (
        <>
          {/* Subcategory filter strip */}
          {subcategoryFilters.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
                Subcategory
              </p>
              <div
                role="group"
                aria-label={"Filter " + meta.label + " packs by subcategory"}
                className="g-scroll-fade-x -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <FilterChip
                  active={activeSubcategory === null}
                  label="All"
                  count={packs.length}
                  onClick={() => onSubcategoryFilterChange(null)}
                />
                {subcategoryFilters.map((option) => (
                  <FilterChip
                    key={option.name}
                    active={
                      activeSubcategory?.toLowerCase() === option.name.toLowerCase()
                    }
                    label={option.name}
                    count={option.count}
                    onClick={() => onSubcategoryFilterChange(option.name)}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {/* Built-in packs */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
                Built-in {packNounPlural}
              </h3>
              <span className="text-xs font-semibold text-stone tabular-nums">
                {builtinPacks.length}
              </span>
            </div>
            {builtinPacks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-strong bg-card px-4 py-5 text-center text-sm text-stone">
                {activeSubcategory
                  ? `No built-in packs in ${activeSubcategory} yet.`
                  : `No built-in ${packNounPlural} available yet.`}
              </div>
            ) : (
              <ul className="space-y-2">
                {builtinPacks.map((pack) => {
                  const busy = busyPackId === pack.id;
                  return (
                    <li key={pack.id} className="rounded-2xl border border-line bg-card p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display text-base font-bold leading-tight text-ink" style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>
                            {pack.title}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Pill tone={meta.tone} className="max-w-full truncate">
                              {pack.category}
                            </Pill>
                            <Pill tone="sage">
                              {pack.itemCount} {pack.itemCount === 1 ? itemNoun : itemNounPlural}
                            </Pill>
                            <Pill tone="ochre">Built-in</Pill>
                          </div>
                        </div>
                      </div>
                      {pack.description ? (
                        <p className="mt-2 text-sm leading-snug text-stone">
                          {pack.description}
                        </p>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void onDuplicate(pack.id)}
                        >
                          {busy ? (
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                          ) : (
                            <Sparkles className="h-4 w-4" />
                          )}
                          Duplicate &amp; Customize
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Custom packs */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
                Your custom {packNounPlural}
              </h3>
              <span className="text-xs font-semibold text-stone tabular-nums">
                {customPacks.length}
              </span>
            </div>
            {customPacks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-strong bg-card px-4 py-6 text-center text-sm leading-relaxed text-stone">
                {activeSubcategory
                  ? `No custom packs in ${activeSubcategory} yet. Start from scratch or duplicate a built-in pack into it.`
                  : `No custom ${packNounPlural} yet. Start from scratch or duplicate a built-in ${packNoun} and make it yours.`}
              </div>
            ) : (
              <ul className="space-y-2">
                {customPacks.map((pack) => {
                  const busy = busyPackId === pack.id;
                  const confirming = deleteConfirmId === pack.id;
                  const readOnly = isOwnedByAnother(pack);
                  return (
                    <li key={pack.id} className="rounded-2xl border border-line bg-card p-3.5">
                      <div className="min-w-0">
                        <p className="font-display text-base font-bold leading-tight text-ink" style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>
                          {pack.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Pill tone={meta.tone} className="max-w-full truncate">
                            {pack.category}
                          </Pill>
                          <Pill tone="sage">
                            {pack.itemCount} {pack.itemCount === 1 ? itemNoun : itemNounPlural}
                          </Pill>
                          {pack.authorName ? (
                            <Pill tone={readOnly ? "neutral" : "plum"}>
                              By {pack.authorName}
                            </Pill>
                          ) : null}
                        </div>
                        {readOnly ? (
                          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-stone">
                            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Read-only · Owned by {pack.authorName || "another host"}
                          </p>
                        ) : null}
                      </div>
                      {pack.description ? (
                        <p className="mt-2 text-sm leading-snug text-stone">
                          {pack.description}
                        </p>
                      ) : null}

                      {confirming ? (
                        <div className="mt-3 rounded-xl border border-terracotta/30 bg-terracotta-soft px-3.5 py-3">
                          <p className="text-sm font-semibold text-[#9E371E]">
                            Delete “{pack.title}”? This cannot be undone.
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={busy}
                              onClick={() => void onDelete(pack.id)}
                            >
                              {busy ? (
                                <LoaderCircle className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                              Delete {packNounCap}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busy}
                              onClick={() => onDeleteConfirmChange(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {readOnly ? null : (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={busy}
                              onClick={() => void onEdit(pack.id)}
                            >
                              {busy ? (
                                <LoaderCircle className="h-4 w-4 animate-spin" />
                              ) : (
                                <Pencil className="h-4 w-4" />
                              )}
                              Edit
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => void onDuplicate(pack.id)}
                          >
                            {busy && !readOnly ? (
                              <LoaderCircle className="h-4 w-4 animate-spin" />
                            ) : (
                              <Sparkles className="h-4 w-4" />
                            )}
                            Duplicate &amp; Customize
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => void onExport(pack)}
                          >
                            <Download className="h-4 w-4" />
                            Export JSON
                          </Button>
                          {readOnly ? null : (
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={busy}
                              onClick={() => onDeleteConfirmChange(pack.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                              Delete
                            </Button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
