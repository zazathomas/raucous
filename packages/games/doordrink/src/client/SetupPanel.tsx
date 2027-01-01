import type { ParticipantPublic } from "@raucous/shared";
import { SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import type { GameSetupProps } from "@raucous/game-sdk";
import {
  AlertTriangle,
  Check,
  Clock,
  Flame,
  Layers,
  RotateCcw,
  Shield,
  Sparkles,
  Timer,
  Trophy,
  Users,
} from "lucide-react";
import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import {
  DOORDRINK_BUILTIN_PACK_ID_GLOBAL,
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS,
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHILL,
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_SPICY,
  DOORDRINK_DEFAULT_PACK_IDS,
  DOORDRINK_GAME_ID,
  DOORDRINK_ROUND_COUNT_OPTIONS,
  DOORDRINK_SOLO_DARE_POINTS,
  DOORDRINK_SOLO_MULTI_SHOT_POINTS,
  DOORDRINK_TABLE_SAFE_POINTS,
  DOORDRINK_TURN_SECONDS_OPTIONS,
  doOrDrinkPackCardCount,
  doOrDrinkSpiceForPackId,
} from "../shared/index.js";
import type { DoOrDrinkConfig } from "../shared/index.js";
import { AvatarBadge, DoOrDrinkStyles, SectionTitle, SpicePill } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const BUILTIN_PACK_FALLBACK: Array<{
  id: string;
  title: string;
  category: string;
  itemCount: number;
  isBuiltin: boolean;
}> = [
  {
    id: DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHILL,
    title: "Naija Warm-Up",
    category: "Naija Edition",
    itemCount: 45,
    isBuiltin: true,
  },
  {
    id: DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS,
    title: "Lagos & Owambe Chaos",
    category: "Naija Edition",
    itemCount: 50,
    isBuiltin: true,
  },
  {
    id: DOORDRINK_BUILTIN_PACK_ID_NAIJA_SPICY,
    title: "After Dark Spicy",
    category: "Naija Edition",
    itemCount: 45,
    isBuiltin: true,
  },
  {
    id: DOORDRINK_BUILTIN_PACK_ID_GLOBAL,
    title: "Global Party Mix",
    category: "Global Party",
    itemCount: 50,
    isBuiltin: true,
  },
];

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="doordrink-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14, ...style }}
    >
      {children}
    </div>
  );
}

function SegmentedButton<T extends string | number>({
  active,
  onClick,
  children,
  accent = PALETTE.ochre,
  disabled = false,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: string;
  disabled?: boolean;
}) {
  const activeFg = accent === PALETTE.ochre ? PALETTE.onOchre : "#FFFFFF";
  return (
    <button
      type="button"
      className="doordrink-btn"
      onClick={onClick}
      aria-pressed={active}
      disabled={disabled}
      style={{
        flex: 1,
        width: "100%",
        minWidth: 40,
        minHeight: 40,
        whiteSpace: "nowrap",
        padding: "10px 12px",
        fontSize: 14,
        background: active ? accent : PALETTE.card,
        color: active ? activeFg : PALETTE.espresso,
        border: `1px solid ${active ? accent : PALETTE.borderStrong}`,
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
  onChange,
  accent = PALETTE.crimson,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  accent?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      className="doordrink-btn"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        width: "100%",
        textAlign: "left",
        padding: "10px 12px",
        background: checked ? PALETTE.crimsonSoft : PALETTE.cardAlt,
        color: PALETTE.espresso,
        border: `1.5px solid ${checked ? PALETTE.crimson : PALETTE.border}`,
      }}
    >
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ fontSize: 13, fontWeight: 800 }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>{description}</span>
      </span>
      <span
        aria-hidden="true"
        style={{
          width: 44,
          height: 26,
          borderRadius: 999,
          background: checked ? accent : PALETTE.borderStrong,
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
            background: "#FFFFFF",
            boxShadow: "0 2px 4px rgba(30,24,20,0.25)",
            transition: "left 0.15s ease",
          }}
        />
      </span>
    </button>
  );
}

function includeCurrent(
  options: readonly number[],
  current: number,
  min: number,
  max: number,
): number[] {
  const list = [...options];
  const clamped = Math.min(max, Math.max(min, Math.round(current)));
  if (!list.includes(clamped)) {
    list.push(clamped);
    list.sort((a, b) => a - b);
  }
  return list;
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
  onBackToLobby,
  onStartGame,
  canStart,
  startHint,
  startLabel,
}: GameSetupProps<DoOrDrinkConfig>) {
  const competing: ParticipantPublic[] = participants.filter(
    (p) => !(p.isGm && p.gmMode === "moderating"),
  );

  const ddPacks = packs.filter((p) => p.gameId === DOORDRINK_GAME_ID);
  const packOptions =
    ddPacks.length > 0
      ? ddPacks.map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          itemCount: p.itemCount,
          isBuiltin: p.isBuiltin,
        }))
      : BUILTIN_PACK_FALLBACK;

  const [activeEdition, setActiveEdition] = useState<string>("All");
  const editionCategories = Array.from(
    new Set(
      packOptions
        .map((pack) => pack.category.trim())
        .filter((category) => category.length > 0),
    ),
  );
  const effectiveEdition =
    activeEdition !== "All" && editionCategories.includes(activeEdition) ? activeEdition : "All";
  const visiblePacks =
    effectiveEdition === "All"
      ? packOptions
      : packOptions.filter((pack) => pack.category === effectiveEdition);
  const editionPackIds = packOptions
    .filter((pack) => pack.category === effectiveEdition)
    .map((pack) => pack.id);

  const roundOptions = includeCurrent(DOORDRINK_ROUND_COUNT_OPTIONS, config.roundCount, 6, 20);
  const turnOptions = includeCurrent(DOORDRINK_TURN_SECONDS_OPTIONS, config.turnSeconds, 0, 60);

  const update = (patch: Partial<DoOrDrinkConfig>) => {
    onChange({ ...config, ...patch });
  };

  const togglePack = (packId: string) => {
    const selected = config.packIds.includes(packId);
    if (selected) {
      if (config.packIds.length <= 1) return;
      update({ packIds: config.packIds.filter((id) => id !== packId) });
    } else {
      update({ packIds: [...config.packIds, packId] });
    }
  };

  const useEdition = () => {
    if (editionPackIds.length === 0) return;
    update({ packIds: editionPackIds });
  };

  const resetDefaults = () => {
    onChange({
      ...config,
      packIds: [...DOORDRINK_DEFAULT_PACK_IDS],
      roundCount: 10,
      turnSeconds: 45,
      nonAlcoholMode: false,
      includeTableCards: true,
    });
  };

  const selectedPacks = packOptions.filter((pack) => config.packIds.includes(pack.id));
  const selectedCardTotal = selectedPacks.reduce((sum, pack) => sum + pack.itemCount, 0);
  const selectedCardCount = selectedPacks.reduce(
    (sum, pack) => sum + doOrDrinkPackCardCount(pack.id, pack.itemCount, config.includeTableCards),
    0,
  );
  const tableCardsDropped = config.includeTableCards ? 0 : selectedCardTotal - selectedCardCount;
  const zeroSoloCards =
    !config.includeTableCards && selectedCardTotal > 0 && selectedCardCount === 0;

  const zero = config.nonAlcoholMode;

  const headerAction = isGm ? (
    <button
      type="button"
      className="doordrink-btn doordrink-btn-ghost"
      onClick={resetDefaults}
      title="Reset to default settings"
      style={{
        padding: "8px 10px",
        fontSize: 12,
        minHeight: 40,
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
      }}
    >
      <RotateCcw size={13} />
      Reset
    </button>
  ) : undefined;

  const steps: SetupWizardStep[] = [
    {
      id: "packs",
      shortLabel: "Packs",
      title: "Card Packs & Editions",
      subtitle: "Mix editions and spice levels for the deck.",
      content: (
        <Card>
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Layers size={18} color={PALETTE.crimson} />
              <SectionTitle hint="Tap packs to mix editions and spice levels. At least one stays on.">
                Card Packs
              </SectionTitle>
            </div>
            {onOpenPackEditor ? (
              <button
                type="button"
                className="doordrink-btn doordrink-btn-ghost"
                onClick={() => onOpenPackEditor(DOORDRINK_GAME_ID)}
                style={{ padding: "8px 12px", fontSize: 12, minHeight: 40, flexShrink: 0, whiteSpace: "nowrap" }}
              >
                Pack Workshop
              </button>
            ) : null}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: PALETTE.muted,
                letterSpacing: "0.04em",
              }}
            >
              EDITION
            </span>
            {["All", ...editionCategories].map((category) => {
              const active = effectiveEdition === category;
              return (
                <button
                  key={category}
                  type="button"
                  className="doordrink-btn"
                  onClick={() => setActiveEdition(category)}
                  aria-pressed={active}
                  style={{
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 800,
                    minHeight: 40,
                    minWidth: 44,
                    background: active ? PALETTE.crimson : PALETTE.card,
                    color: active ? "#FFFFFF" : PALETTE.espresso,
                    border: `1px solid ${active ? PALETTE.crimson : PALETTE.borderStrong}`,
                  }}
                >
                  {category}
                </button>
              );
            })}
            {effectiveEdition !== "All" && editionPackIds.length > 0 ? (
              <button
                type="button"
                className="doordrink-btn doordrink-btn-primary"
                onClick={useEdition}
                style={{ padding: "6px 10px", fontSize: 11 }}
              >
                <Check size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                Use this edition
              </button>
            ) : null}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 180px), 1fr))",
              gap: 10,
            }}
          >
            {visiblePacks.map((pack) => {
              const selected = config.packIds.includes(pack.id);
              const lockLast = selected && config.packIds.length <= 1;
              const spice = doOrDrinkSpiceForPackId(pack.id);
              const isMixed = pack.id === DOORDRINK_BUILTIN_PACK_ID_GLOBAL;
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => togglePack(pack.id)}
                  aria-pressed={selected}
                  disabled={lockLast}
                  className="doordrink-btn"
                  style={{
                    textAlign: "left",
                    padding: "12px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    background: selected ? PALETTE.crimsonSoft : PALETTE.card,
                    color: PALETTE.espresso,
                    border: `1.5px solid ${selected ? PALETTE.crimson : PALETTE.border}`,
                    boxShadow: selected
                      ? "0 3px 0 rgba(201, 59, 82, 0.35)"
                      : "0 2px 0 rgba(30, 24, 20, 0.06)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    <span style={{ fontWeight: 800, fontSize: 14 }}>{pack.title}</span>
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 6,
                        border: `2px solid ${selected ? PALETTE.crimson : PALETTE.borderStrong}`,
                        background: selected ? PALETTE.crimson : "transparent",
                        color: "#FFFFFF",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {selected ? <Check size={12} strokeWidth={3} /> : null}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
                    {pack.category} · {pack.itemCount} cards
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                    {spice ? (
                      <SpicePill spice={spice} compact />
                    ) : isMixed ? (
                      <span
                        className="doordrink-chip"
                        style={{
                          background: PALETTE.plumSoft,
                          color: PALETTE.plum,
                          padding: "2px 8px",
                          fontSize: 10,
                        }}
                      >
                        <Sparkles size={11} />
                        Mixed
                      </span>
                    ) : (
                      <span
                        className="doordrink-chip"
                        style={{
                          background: PALETTE.plumSoft,
                          color: PALETTE.plum,
                          padding: "2px 8px",
                          fontSize: 10,
                        }}
                      >
                        Custom
                      </span>
                    )}
                    {!pack.isBuiltin && spice ? (
                      <span
                        className="doordrink-chip"
                        style={{
                          background: PALETTE.cardAlt,
                          color: PALETTE.muted,
                          border: `1px solid ${PALETTE.border}`,
                          padding: "2px 8px",
                          fontSize: 10,
                        }}
                      >
                        Custom
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          <div
            className="doordrink-input doordrink-tabular tabular-nums"
            role="note"
            aria-label="Deck summary"
            style={{ background: PALETTE.cardAlt, color: PALETTE.espresso, fontSize: 12 }}
          >
            {`${selectedCardCount} cards in the shuffle · ${config.packIds.length} ${
              config.packIds.length === 1 ? "pack" : "packs"
            } selected · ${config.roundCount} rounds`}
          </div>
          {zeroSoloCards ? (
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                background: PALETTE.ochreSoft,
                color: PALETTE.crimsonDark,
                border: `1px solid ${PALETTE.ochreBorder}`,
                borderRadius: 12,
                padding: "8px 10px",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Selected packs only contain Table-Wide cards — table cards will be kept in the
                shuffle. Enable Table-Wide Cards to keep the full deck.
              </span>
            </div>
          ) : tableCardsDropped > 0 ? (
            <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
              Table-Wide cards are off — {tableCardsDropped}{" "}
              {tableCardsDropped === 1 ? "card is" : "cards are"} excluded from the shuffle.
            </div>
          ) : null}
        </Card>
      ),
    },
    {
      id: "pacing",
      shortLabel: "Rounds",
      title: "Rounds & Turn Timer",
      subtitle: "Set how many cards to deal and turn pace.",
      content: (
        <Card>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Timer size={18} color={PALETTE.crimson} />
            <SectionTitle
              hint={
                zero
                  ? "Every round draws one card: a Solo Hot-Seat dare or a Table-Wide Take-a-Pass-Penalty-If."
                  : "Every round draws one card: a Solo Hot-Seat dare or a Table-Wide Take-a-Shot-If."
              }
            >
              Rounds & Timer
            </SectionTitle>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>ROUNDS</span>
              <span
                className="doordrink-tabular tabular-nums"
                style={{ fontSize: 12, fontWeight: 700 }}
              >
                {config.roundCount} cards
              </span>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {roundOptions.map((count) => (
                <div key={count} style={{ flex: "1 1 52px", minWidth: 52 }}>
                  <SegmentedButton
                    active={config.roundCount === count}
                    onClick={() => update({ roundCount: count })}
                  >
                    {count}
                  </SegmentedButton>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
                CARD TIMER
              </span>
              <span
                className="doordrink-tabular tabular-nums"
                style={{ fontSize: 12, fontWeight: 700 }}
              >
                <Clock size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                {config.turnSeconds === 0
                  ? "Untimed — host advances manually"
                  : `${config.turnSeconds}s per card`}
              </span>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {turnOptions.map((seconds) => (
                <div key={seconds} style={{ flex: "1 1 auto", minWidth: 74 }}>
                  <SegmentedButton
                    active={config.turnSeconds === seconds}
                    onClick={() =>
                      update({ turnSeconds: seconds as DoOrDrinkConfig["turnSeconds"] })
                    }
                    accent={PALETTE.crimson}
                  >
                    {seconds === 0 ? "Untimed" : `${seconds}s`}
                  </SegmentedButton>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 12,
              padding: "8px 10px",
              lineHeight: 1.45,
            }}
          >
            Solo dares pay <strong>{DOORDRINK_SOLO_DARE_POINTS} pts</strong> (or{" "}
            <strong>{DOORDRINK_SOLO_MULTI_SHOT_POINTS} pts</strong> on{" "}
            {zero ? "2+ pass penalty cards" : "2+ shot cards"}). Table-Wide{" "}
            <strong>Safe</strong> answers pay <strong>{DOORDRINK_TABLE_SAFE_POINTS} pts</strong>.
            Refusing means {zero ? "taking a pass penalty" : "taking the shot"} — worth 0 pts.
          </div>
        </Card>
      ),
    },
    {
      id: "rules",
      shortLabel: "Rules",
      title: "Table Rules",
      subtitle: zero
        ? "Tune table-wide cards and pass-penalty settings."
        : "Tune table-wide cards and Zero-Alcohol rules.",
      content: (
        <>
          <Card>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Flame size={18} color={PALETTE.crimson} />
              <SectionTitle hint="Tune the table chaos and make it safe for every crowd.">
                Table Rules
              </SectionTitle>
            </div>
            <ToggleRow
              title="Include Table-Wide Cards"
              description={
                zero
                  ? "Mix in Take-a-Pass-Penalty-If cards where everyone answers at once."
                  : "Mix in Take-a-Shot-If cards where everyone answers at once."
              }
              checked={config.includeTableCards}
              onChange={(next) => update({ includeTableCards: next })}
              accent={PALETTE.cobalt}
            />
            <ToggleRow
              title="Zero-Alcohol Mode"
              description={
                config.nonAlcoholMode
                  ? "Pass-penalty mode active — same dares, clean wording, clear heads."
                  : "Swap every shot for a pass penalty — same dares, clean wording, clear heads."
              }
              checked={config.nonAlcoholMode}
              onChange={(next) => update({ nonAlcoholMode: next })}
              accent={PALETTE.sage}
            />
          </Card>

          <Card>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Users size={18} color={PALETTE.crimson} />
                <SectionTitle hint="Everyone except a moderating GM gets a seat at the table.">
                  At The Table
                </SectionTitle>
              </div>
              <span
                className="doordrink-chip doordrink-tabular tabular-nums"
                style={{
                  background: PALETTE.crimsonSoft,
                  color: PALETTE.crimsonDark,
                  border: `1px solid ${PALETTE.crimsonBorder}`,
                }}
              >
                <Users size={13} />
                {competing.length} players
              </span>
            </div>

            {competing.length < 2 ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                  fontSize: 12,
                  fontWeight: 600,
                  color: PALETTE.crimsonDark,
                  background: PALETTE.crimsonSoft,
                  border: `1px solid ${PALETTE.crimsonBorder}`,
                  borderRadius: 12,
                  padding: "9px 11px",
                  lineHeight: 1.4,
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Do or Drink needs at least 2 players at the table. Invite one more person to start
                  the chaos.
                </span>
              </div>
            ) : null}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {competing.length === 0 ? (
                <span style={{ fontSize: 13, color: PALETTE.muted }}>
                  Waiting for players to join the room…
                </span>
              ) : (
                competing.map((p) => (
                  <span
                    key={p.id}
                    className="doordrink-chip"
                    style={{
                      background: PALETTE.cardAlt,
                      color: PALETTE.espresso,
                      border: `1px solid ${PALETTE.border}`,
                      padding: "4px 10px 4px 4px",
                      fontSize: 12,
                      gap: 7,
                      maxWidth: "100%",
                      minWidth: 0,
                      whiteSpace: "normal",
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                    }}
                  >
                    <AvatarBadge color={p.avatarColor} icon={p.avatarIcon} size={22} />
                    {p.nickname}
                    {p.isGm ? (
                      <Shield size={12} color={PALETTE.cobalt} aria-label="Playing GM" />
                    ) : null}
                  </span>
                ))
              )}
            </div>
          </Card>
        </>
      ),
    },
  ];

  return (
    <div
      className="doordrink-scope"
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <DoOrDrinkStyles />
      <SetupWizard
        steps={steps}
        headerAction={headerAction}
        summary={
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 11,
              fontWeight: 700,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 12,
              padding: "8px 10px",
            }}
          >
            <Trophy size={13} color={PALETTE.ochre} />
            <span>
              Every penalty is counted in {zero ? "pass penalties" : "SHOTS"} — keep the table loud.
            </span>
          </div>
        }
        onBackToLobby={onBackToLobby}
        onStartGame={onStartGame}
        canStart={canStart}
        startHint={startHint}
        startLabel={startLabel}
      />
    </div>
  );
}
