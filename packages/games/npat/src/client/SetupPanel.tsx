import type { ContentPackMeta, ParticipantPublic } from "@raucous/shared";
import type { GameSetupProps } from "@raucous/game-sdk";
import {
  Check,
  Clock,
  Flag,
  Layers,
  ListChecks,
  RotateCcw,
  Settings2,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useState } from "react";

import {
  DEFAULT_NPAT_CONFIG,
  NPAT_ANSWER_MAX_LENGTH,
  NPAT_BUILTIN_PACK_IDS,
  NPAT_GAME_ID,
  NPAT_LETTERS,
  NPAT_REVIEW_SECONDS_OPTIONS,
  NPAT_ROUND_COUNT_OPTIONS,
  NPAT_WRITE_SECONDS_OPTIONS,
} from "../shared/index.js";
import type { NpatConfig } from "../shared/index.js";
import { NpatStyles, SectionTitle } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Fallback metadata for built-in packs before the server lists them          */
/* -------------------------------------------------------------------------- */

const BUILTIN_PACK_FALLBACK: ReadonlyArray<{
  id: string;
  title: string;
  description: string;
  category: string;
  itemCount: number;
}> = [
  {
    id: NPAT_BUILTIN_PACK_IDS[0],
    title: "Naija Mix — 5 Columns",
    description:
      "The signature five-column race: Nigerian names, places, food, stars and everyday things.",
    category: "Naija Edition",
    itemCount: 5,
  },
  {
    id: NPAT_BUILTIN_PACK_IDS[1],
    title: "Classic 4 Columns",
    description: "The original notebook classic: Name, Place, Animal, Thing — no frills, pure speed.",
    category: "Classic",
    itemCount: 4,
  },
  {
    id: NPAT_BUILTIN_PACK_IDS[2],
    title: "Owambe Chaos — 6 Columns",
    description:
      "Six columns of owambe energy: names, food, Afrobeats, Lagos places, animals and Naija slang.",
    category: "Naija Edition",
    itemCount: 6,
  },
];

interface PackOption {
  id: string;
  title: string;
  description: string;
  category: string;
  itemCount: number;
  isBuiltin: boolean;
}

const ALL_EDITIONS = "__all__";

/** Ordered list of distinct pack categories (editions) present in the room's packs. */
function editionFilterOptions(packs: readonly PackOption[]): string[] {
  const seen: string[] = [];
  for (const pack of packs) {
    const category = pack.category.trim();
    if (!category || seen.includes(category)) continue;
    seen.push(category);
  }
  return seen;
}

function buildPackOptions(packs: ContentPackMeta[], selectedPackId: string): PackOption[] {
  const npatPacks = packs.filter((pack) => pack.gameId === NPAT_GAME_ID);
  const base: PackOption[] =
    npatPacks.length > 0
      ? npatPacks.map((pack) => ({
          id: pack.id,
          title: pack.title,
          description: pack.description,
          category: pack.category,
          itemCount: pack.itemCount,
          isBuiltin: pack.isBuiltin,
        }))
      : BUILTIN_PACK_FALLBACK.map((pack) => ({ ...pack, isBuiltin: true }));

  if (!base.some((pack) => pack.id === selectedPackId)) {
    const builtinMatch = BUILTIN_PACK_FALLBACK.find((pack) => pack.id === selectedPackId);
    base.push(
      builtinMatch
        ? { ...builtinMatch, isBuiltin: true }
        : {
            id: selectedPackId,
            title: "Custom Pack",
            description: "Custom category columns configured for this room.",
            category: "Custom",
            itemCount: 0,
            isBuiltin: false,
          },
    );
  }
  return base;
}

/* -------------------------------------------------------------------------- */
/* Local pieces                                                               */
/* -------------------------------------------------------------------------- */

function SetupCard({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="npat-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14, ...style }}
    >
      {children}
    </div>
  );
}

function SegmentedButton({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="npat-btn"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      style={{
        flex: 1,
        padding: "10px 12px",
        fontSize: 14,
        background: active ? PALETTE.sageBtn : PALETTE.card,
        color: active ? PALETTE.sageBtnText : PALETTE.espresso,
        border: `1px solid ${active ? PALETTE.sageBtn : PALETTE.borderStrong}`,
        boxShadow: active
          ? `0 4px 0 ${PALETTE.sage}`
          : "0 3px 0 rgba(31, 26, 23, 0.1)",
      }}
    >
      {children}
    </button>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      disabled={disabled}
      aria-pressed={checked}
      className="npat-btn"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        width: "100%",
        textAlign: "left",
        padding: "10px 12px",
        background: checked ? PALETTE.sageSoft : PALETTE.cardAlt,
        color: PALETTE.espresso,
        border: `1.5px solid ${checked ? PALETTE.sage : PALETTE.border}`,
        boxShadow: "0 2px 0 rgba(31, 26, 23, 0.07)",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span
          aria-hidden="true"
          style={{
            width: 30,
            height: 30,
            borderRadius: 10,
            background: checked ? PALETTE.sageBtn : PALETTE.card,
            color: checked ? PALETTE.sageBtnText : PALETTE.muted,
            border: `1px solid ${checked ? PALETTE.sage : PALETTE.border}`,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Flag size={15} />
        </span>
        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 13, fontWeight: 800 }}>{title}</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
            {description}
          </span>
        </span>
      </span>
      <span
        aria-hidden="true"
        style={{
          width: 44,
          height: 26,
          borderRadius: 999,
          background: checked ? PALETTE.sage : PALETTE.borderStrong,
          position: "relative",
          flexShrink: 0,
          transition: "background 0.15s ease",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 3,
            left: checked ? 21 : 3,
            width: 20,
            height: 20,
            borderRadius: "50%",
            background: PALETTE.card,
            boxShadow: "0 2px 4px rgba(31,26,23,0.25)",
            transition: "left 0.15s ease",
          }}
        />
      </span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

export function SetupPanel({
  config,
  onChange,
  participants,
  packs,
  isGm,
  onOpenPackEditor,
}: GameSetupProps<NpatConfig>) {
  const competingCount = participants.filter(
    (p: ParticipantPublic) => !(p.isGm && p.gmMode === "moderating"),
  ).length;

  const packOptions = buildPackOptions(packs, config.packId);
  const selectedPack = packOptions.find((pack) => pack.id === config.packId);
  const [editionFilter, setEditionFilter] = useState<string>(ALL_EDITIONS);
  const editions = editionFilterOptions(packOptions);
  const activeEdition = editions.includes(editionFilter) ? editionFilter : ALL_EDITIONS;
  const visiblePackOptions =
    activeEdition === ALL_EDITIONS
      ? packOptions
      : packOptions.filter((pack) => pack.category === activeEdition);

  const roundOptions: number[] = [...NPAT_ROUND_COUNT_OPTIONS];
  if (!roundOptions.includes(config.roundCount)) {
    roundOptions.push(config.roundCount);
    roundOptions.sort((a, b) => a - b);
  }
  const writeOptions: number[] = [...NPAT_WRITE_SECONDS_OPTIONS];
  if (!writeOptions.includes(config.writeSeconds)) {
    writeOptions.push(config.writeSeconds);
    writeOptions.sort((a, b) => a - b);
  }
  const reviewOptions: number[] = [...NPAT_REVIEW_SECONDS_OPTIONS];
  if (!reviewOptions.includes(config.reviewSeconds)) {
    reviewOptions.push(config.reviewSeconds);
    reviewOptions.sort((a, b) => a - b);
  }

  const update = (patch: Partial<NpatConfig>) => {
    if (!isGm) return;
    onChange({ ...config, ...patch });
  };

  const isDefault =
    config.packId === DEFAULT_NPAT_CONFIG.packId &&
    config.roundCount === DEFAULT_NPAT_CONFIG.roundCount &&
    config.writeSeconds === DEFAULT_NPAT_CONFIG.writeSeconds &&
    config.reviewSeconds === DEFAULT_NPAT_CONFIG.reviewSeconds &&
    config.allowGroupVeto === DEFAULT_NPAT_CONFIG.allowGroupVeto &&
    activeEdition === ALL_EDITIONS;

  const totalSeconds =
    config.roundCount * (3 + config.writeSeconds + config.reviewSeconds);
  const estimatedMinutes = Math.round(totalSeconds / 60);

  return (
    <div
      className="npat-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <NpatStyles />

      {/* Header */}
      <div
        className="npat-card"
        style={{
          padding: "14px 16px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          borderTop: `5px solid ${PALETTE.sage}`,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 42,
            height: 42,
            borderRadius: 14,
            background: PALETTE.sageBtn,
            color: PALETTE.sageBtnText,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <ListChecks size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 900, letterSpacing: "-0.01em" }}>
            Name · Place · Animal · Thing
          </div>
          <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
            Notebook race · 10 pts unique · 5 pts shared · Cap! the nonsense
          </div>
        </div>
        {!isGm ? (
          <span
            className="npat-chip"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <Settings2 size={12} /> Host sets rules
          </span>
        ) : null}
      </div>

      {/* Pack selector */}
      <SetupCard>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <SectionTitle hint="Pick the column sheet everyone races to fill.">
            Column Pack
          </SectionTitle>
          {onOpenPackEditor ? (
            <button
              type="button"
              className="npat-btn npat-btn-ghost"
              onClick={() => onOpenPackEditor(NPAT_GAME_ID)}
              style={{ padding: "8px 12px", fontSize: 12.5, minHeight: 40, whiteSpace: "nowrap" }}
            >
              <Layers size={14} /> Pack Workshop
            </button>
          ) : null}
        </div>

        {editions.length > 1 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              Edition
            </span>
            {[ALL_EDITIONS, ...editions].map((edition) => {
              const active = activeEdition === edition;
              const label = edition === ALL_EDITIONS ? "All" : edition;
              return (
                <button
                  key={edition}
                  type="button"
                  className="npat-btn"
                  onClick={() => setEditionFilter(edition)}
                  aria-pressed={active}
                  style={{
                    flex: "0 0 auto",
                    padding: "6px 11px",
                    fontSize: 12,
                    fontWeight: 800,
                    minHeight: 40,
                    minWidth: 44,
                    borderRadius: 999,
                    background: active ? PALETTE.sageBtn : PALETTE.card,
                    color: active ? PALETTE.sageBtnText : PALETTE.espresso,
                    border: `1px solid ${active ? PALETTE.sageBtn : PALETTE.borderStrong}`,
                    boxShadow: active ? `0 2px 0 ${PALETTE.sage}` : "0 2px 0 rgba(31, 26, 23, 0.08)",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
            gap: 10,
          }}
        >
          {visiblePackOptions.map((pack) => {
            const selected = pack.id === config.packId;
            return (
              <button
                key={pack.id}
                type="button"
                disabled={!isGm}
                onClick={() => update({ packId: pack.id })}
                aria-pressed={selected}
                className="npat-btn"
                style={{
                  textAlign: "left",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "stretch",
                  gap: 6,
                  padding: 12,
                  background: selected ? PALETTE.sageSoft : PALETTE.cardAlt,
                  color: PALETTE.espresso,
                  border: `1.5px solid ${selected ? PALETTE.sage : PALETTE.border}`,
                  boxShadow: selected
                    ? "0 3px 0 rgba(45, 122, 94, 0.3)"
                    : "0 2px 0 rgba(31, 26, 23, 0.07)",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 900 }}>{pack.title}</span>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 7,
                      background: selected ? PALETTE.sageBtn : PALETTE.card,
                      color: selected ? PALETTE.sageBtnText : PALETTE.muted,
                      border: `1px solid ${selected ? PALETTE.sage : PALETTE.borderStrong}`,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {selected ? <Check size={13} strokeWidth={3} /> : <Layers size={12} />}
                  </span>
                </span>
                <span style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.35 }}>
                  {pack.description || "Custom category pack"}
                </span>
                <span style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                  <span
                    className="npat-chip"
                    style={{
                      background: selected ? PALETTE.sageBtn : PALETTE.card,
                      color: selected ? PALETTE.sageBtnText : PALETTE.muted,
                      border: `1px solid ${selected ? PALETTE.sage : PALETTE.border}`,
                      fontSize: 10,
                      padding: "3px 8px",
                    }}
                  >
                    {pack.itemCount > 0
                      ? `${pack.itemCount} ${pack.itemCount === 1 ? "column" : "columns"}`
                      : "Custom"}
                  </span>
                  <span
                    className="npat-chip"
                    style={{
                      background: PALETTE.card,
                      color: PALETTE.muted,
                      border: `1px solid ${PALETTE.border}`,
                      fontSize: 10,
                      padding: "3px 8px",
                    }}
                  >
                    {pack.category}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {selectedPack ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              fontWeight: 600,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 12,
              padding: "8px 11px",
            }}
          >
            <Sparkles size={14} color={PALETTE.sage} />
            <span>
              Letters in play:{" "}
              <strong style={{ color: PALETTE.espresso, letterSpacing: "0.08em" }}>
                {NPAT_LETTERS.split("").join(" ")}
              </strong>{" "}
              (Q, V, X, Z skipped; answers up to {NPAT_ANSWER_MAX_LENGTH} characters)
            </span>
          </div>
        ) : null}
      </SetupCard>

      {/* Rounds */}
      <SetupCard>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <ListChecks size={16} color={PALETTE.sage} />
          <SectionTitle hint="How many letters the room will spin before the podium.">
            Rounds
          </SectionTitle>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {roundOptions.map((count) => (
            <div key={count} style={{ flex: "1 1 64px", display: "flex" }}>
              <SegmentedButton
                active={config.roundCount === count}
                disabled={!isGm}
                onClick={() => update({ roundCount: count })}
              >
                <span className="npat-tabular">{count}</span>
              </SegmentedButton>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
          Any round count from 3 to 10 works; 5 rounds hits the sweet spot for a full room.
        </div>
      </SetupCard>

      {/* Timers */}
      <SetupCard>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Timer size={16} color={PALETTE.sage} />
          <SectionTitle hint="Writing is for filling columns; review is for Cap! challenges and GM rulings.">
            Timers
          </SectionTitle>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
            <Clock size={13} /> Writing time (30–90s)
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {writeOptions.map((seconds) => (
              <div key={seconds} style={{ flex: "1 1 56px", display: "flex" }}>
                <SegmentedButton
                  active={config.writeSeconds === seconds}
                  disabled={!isGm}
                  onClick={() => update({ writeSeconds: seconds })}
                >
                  <span className="npat-tabular">{seconds}s</span>
                </SegmentedButton>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
            <Flag size={13} /> Review &amp; Cap! time (30–90s)
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {reviewOptions.map((seconds) => (
              <div key={seconds} style={{ flex: "1 1 56px", display: "flex" }}>
                <SegmentedButton
                  active={config.reviewSeconds === seconds}
                  disabled={!isGm}
                  onClick={() => update({ reviewSeconds: seconds })}
                >
                  <span className="npat-tabular">{seconds}s</span>
                </SegmentedButton>
              </div>
            ))}
          </div>
        </div>
      </SetupCard>

      {/* Group veto */}
      <SetupCard>
        <SectionTitle hint="Let the room police bogus answers during the review phase.">
          Group Veto
        </SectionTitle>
        <ToggleRow
          title="Cap! challenges & player votes"
          description="Any player can flag another player's answer; a strike majority turns it to 0 pts and recalculates the column."
          checked={config.allowGroupVeto}
          disabled={!isGm}
          onChange={(next) => update({ allowGroupVeto: next })}
        />
      </SetupCard>

      {/* Summary */}
      <div
        className="npat-card"
        style={{
          padding: 14,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          background: PALETTE.sageSoft,
          borderColor: PALETTE.sageBorder,
        }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <span
            className="npat-chip"
            style={{
              background: PALETTE.card,
              color: PALETTE.espresso,
              border: `1px solid ${PALETTE.sageBorder}`,
            }}
          >
            <ListChecks size={13} /> {config.roundCount} rounds
          </span>
          <span
            className="npat-chip"
            style={{
              background: PALETTE.card,
              color: PALETTE.espresso,
              border: `1px solid ${PALETTE.sageBorder}`,
            }}
          >
            <Timer size={13} /> {config.writeSeconds}s write · {config.reviewSeconds}s review
          </span>
          <span
            className="npat-chip"
            style={{
              background: PALETTE.card,
              color: PALETTE.espresso,
              border: `1px solid ${PALETTE.sageBorder}`,
            }}
          >
            <Clock size={13} /> ~{estimatedMinutes} min
          </span>
          <span
            className="npat-chip"
            style={{
              background: PALETTE.card,
              color: PALETTE.espresso,
              border: `1px solid ${PALETTE.sageBorder}`,
            }}
          >
            <Users size={13} /> {competingCount} {competingCount === 1 ? "player" : "players"}
          </span>
        </div>

        {isGm ? (
          <button
            type="button"
            className="npat-btn npat-btn-ghost"
            onClick={() => {
              setEditionFilter(ALL_EDITIONS);
              onChange({ ...DEFAULT_NPAT_CONFIG });
            }}
            disabled={isDefault}
            style={{ padding: "8px 12px", fontSize: 12, minHeight: 40 }}
          >
            <RotateCcw size={13} /> Reset defaults
          </button>
        ) : null}
      </div>
    </div>
  );
}
