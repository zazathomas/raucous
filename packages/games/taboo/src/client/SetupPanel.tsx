import type { ParticipantPublic, RoomTeam, TeamPreset } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import type { GameSetupProps } from "@raucous/game-sdk";
import {
  Ban,
  Check,
  Clock,
  Layers,
  RotateCcw,
  Settings2,
  Shuffle,
  SlidersHorizontal,
  Siren,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useState } from "react";

import {
  TABOO_BUILTIN_PACK_IDS,
  TABOO_GAME_ID,
  TABOO_ROUNDS_PER_TEAM_OPTIONS,
  TABOO_TEAM_COUNT_OPTIONS,
  TABOO_TURN_SECONDS_OPTIONS,
} from "../shared/index.js";
import type { TabooConfig } from "../shared/index.js";
import { AvatarBadge, SectionTitle, TabooStyles } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const BUILTIN_DECK_FALLBACK: Array<{
  id: string;
  title: string;
  category: string;
  itemCount: number;
  isBuiltin: boolean;
}> = [
  {
    id: TABOO_BUILTIN_PACK_IDS[0],
    title: "Lagos Street & Everyday Naija",
    category: "No Talk Am! (Naija)",
    itemCount: 28,
    isBuiltin: true,
  },
  {
    id: TABOO_BUILTIN_PACK_IDS[1],
    title: "Owambe, Food & Slang",
    category: "No Talk Am! (Naija)",
    itemCount: 28,
    isBuiltin: true,
  },
  {
    id: TABOO_BUILTIN_PACK_IDS[2],
    title: "Afrobeats, Nollywood & Icons",
    category: "No Talk Am! (Naija)",
    itemCount: 28,
    isBuiltin: true,
  },
  {
    id: TABOO_BUILTIN_PACK_IDS[3],
    title: "Global Party Mix",
    category: "Global Party",
    itemCount: 28,
    isBuiltin: true,
  },
];

function resolveAssignments(
  competingIds: readonly string[],
  teamIds: readonly string[],
  assignments?: Record<string, string>,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  if (teamIds.length === 0) return resolved;

  const counts = new Map<string, number>();
  for (const teamId of teamIds) counts.set(teamId, 0);

  for (const participantId of competingIds) {
    const target = assignments?.[participantId];
    if (target && counts.has(target)) {
      resolved[participantId] = target;
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }
  }

  for (const participantId of competingIds) {
    if (resolved[participantId]) continue;
    let smallestId = teamIds[0];
    if (!smallestId) continue;
    for (const teamId of teamIds) {
      if ((counts.get(teamId) ?? 0) < (counts.get(smallestId) ?? 0)) {
        smallestId = teamId;
      }
    }
    resolved[participantId] = smallestId;
    counts.set(smallestId, (counts.get(smallestId) ?? 0) + 1);
  }

  return resolved;
}

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="taboo-card"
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
  accent = PALETTE.terracotta,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: string;
}) {
  const activeText = accent === PALETTE.ochre ? PALETTE.ink : "#FFFFFF";
  return (
    <button
      type="button"
      className="taboo-btn"
      onClick={onClick}
      aria-pressed={active}
      style={{
        flex: "1 1 64px",
        padding: "10px 12px",
        fontSize: 14,
        background: active ? accent : PALETTE.card,
        color: active ? activeText : PALETTE.espresso,
        border: `1px solid ${active ? accent : PALETTE.borderStrong}`,
      }}
    >
      {children}
    </button>
  );
}

function Stepper({
  value,
  min,
  max,
  onChange,
  suffix,
  disabled = false,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
  suffix?: string;
  disabled?: boolean;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, opacity: disabled ? 0.5 : 1 }}>
      <button
        type="button"
        className="taboo-btn taboo-btn-ghost"
        aria-label="Decrease"
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        style={{ width: 38, height: 38, fontSize: 18, padding: 0, borderRadius: 12 }}
      >
        −
      </button>
      <span
        className="taboo-tabular"
        style={{ minWidth: 56, textAlign: "center", fontSize: 18, fontWeight: 800 }}
      >
        {value}
        {suffix ? (
          <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted, marginLeft: 4 }}>
            {suffix}
          </span>
        ) : null}
      </span>
      <button
        type="button"
        className="taboo-btn taboo-btn-ghost"
        aria-label="Increase"
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        style={{ width: 38, height: 38, fontSize: 18, padding: 0, borderRadius: 12 }}
      >
        +
      </button>
    </div>
  );
}

function RoomTeamsPreview({
  teams,
  participants,
}: {
  teams: readonly RoomTeam[];
  participants: readonly ParticipantPublic[];
}) {
  const byId = new Map(participants.map((p) => [p.id, p]));
  if (teams.length === 0) {
    return (
      <div
        style={{
          fontSize: 12,
          color: PALETTE.muted,
          background: PALETTE.cardAlt,
          border: `1px solid ${PALETTE.border}`,
          borderRadius: 12,
          padding: "10px 12px",
        }}
      >
        No teams set up in the Room Lobby yet.
      </div>
    );
  }
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))",
        gap: 10,
      }}
    >
      {teams.map((team) => {
        const swatch = getAvatarColor(team.color);
        const members = team.memberIds
          .map((id) => byId.get(id))
          .filter((p): p is ParticipantPublic => Boolean(p));
        return (
          <div
            key={team.id}
            style={{
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderTop: `4px solid ${swatch.hex}`,
              borderRadius: 16,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  background: swatch.hex,
                  flexShrink: 0,
                }}
              />
              <span style={{ fontSize: 14, fontWeight: 800, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{team.name}</span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {members.length === 0 ? (
                <span style={{ fontSize: 12, color: PALETTE.muted }}>No players yet</span>
              ) : (
                members.map((member) => {
                  const memberSwatch = getAvatarColor(member.avatarColor);
                  return (
                    <span
                      key={member.id}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 10px 4px 5px",
                        borderRadius: 999,
                        background: PALETTE.card,
                        color: PALETTE.espresso,
                        border: `1.5px solid ${memberSwatch.hex}`,
                        fontSize: 12,
                      }}
                    >
                      <AvatarBadge
                        color={member.avatarColor}
                        icon={member.avatarIcon}
                        size={22}
                      />
                      {member.nickname}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TeamNameInput({
  value,
  ariaLabel,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  return (
    <input
      className="taboo-input"
      aria-label={ariaLabel}
      value={draft}
      maxLength={28}
      onChange={(e) => {
        const next = e.target.value.slice(0, 28);
        setDraft(next);
        if (next.trim().length > 0) onCommit(next);
      }}
      onBlur={() => {
        if (draft.trim().length === 0) setDraft(value);
        else if (draft !== value) onCommit(draft);
      }}
      style={{ background: PALETTE.card }}
    />
  );
}

const ROOM_TEAMS_HINT =
  "Synced with Room-Wide Teams. Edit teams in the Room Lobby or switch to Game-Specific Teams to customize just this game.";

function TeamSourceToggle({
  usingRoomTeams,
  onChange,
}: {
  usingRoomTeams: boolean;
  onChange: (next: boolean) => void;
}) {
  const buttonStyle = (active: boolean): CSSProperties => ({
    flex: 1,
    padding: "10px 12px",
    fontSize: 13,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    background: active ? PALETTE.terracottaSoft : PALETTE.card,
    color: PALETTE.espresso,
    border: `1.5px solid ${active ? PALETTE.terracotta : PALETTE.borderStrong}`,
    boxShadow: active
      ? `0 3px 0 color-mix(in srgb, PALETTE.terracotta 35%, transparent)`
      : "0 2px 0 rgba(31, 26, 23, 0.06)",
  });
  return (
    <div
      role="group"
      aria-label="Team source"
      style={{ display: "flex", gap: 10, flexWrap: "wrap" }}
    >
      <button
        type="button"
        className="taboo-btn"
        aria-pressed={usingRoomTeams}
        onClick={() => onChange(true)}
        style={buttonStyle(usingRoomTeams)}
      >
        <Users size={16} color={usingRoomTeams ? PALETTE.terracotta : PALETTE.muted} />
        Room Teams
      </button>
      <button
        type="button"
        className="taboo-btn"
        aria-pressed={!usingRoomTeams}
        onClick={() => onChange(false)}
        style={buttonStyle(!usingRoomTeams)}
      >
        <SlidersHorizontal
          size={16}
          color={!usingRoomTeams ? PALETTE.terracotta : PALETTE.muted}
        />
        Game-Specific Teams
      </button>
    </div>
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
  roomTeams,
  onOpenPackEditor,
}: GameSetupProps<TabooConfig>) {
  const competing: ParticipantPublic[] = participants.filter(
    (p) => !(p.isGm && p.gmMode === "moderating"),
  );

  const roomTeamsAvailable = roomTeams?.enabled === true;
  const usingRoomTeams = roomTeamsAvailable && config.useRoomTeams !== false;

  const tabooPacks = packs.filter((p) => p.gameId === TABOO_GAME_ID);
  const deckOptions =
    tabooPacks.length > 0
      ? tabooPacks.map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          itemCount: p.itemCount,
          isBuiltin: p.isBuiltin,
        }))
      : BUILTIN_DECK_FALLBACK;

  // Editions are derived from the live pack list so custom regional decks
  // (Polish, Irish, …) automatically get their own pill.
  const editionNameOf = (deck: { category: string }) => deck.category.trim() || "Other";
  const editionOptions: Array<{ name: string; packIds: string[]; itemCount: number }> = [];
  const seenEditions = new Set<string>();
  for (const deck of deckOptions) {
    const name = editionNameOf(deck);
    if (seenEditions.has(name)) continue;
    seenEditions.add(name);
    const decks = deckOptions.filter((d) => editionNameOf(d) === name);
    editionOptions.push({
      name,
      packIds: decks.map((d) => d.id),
      itemCount: decks.reduce((sum, d) => sum + d.itemCount, 0),
    });
  }

  const selectedEditionNames = new Set(
    deckOptions
      .filter((deck) => config.packIds.includes(deck.id))
      .map((deck) => editionNameOf(deck)),
  );
  const activeEdition =
    selectedEditionNames.size === 1 ? ([...selectedEditionNames][0] ?? "All") : "All";
  const activeEditionOption = editionOptions.find((edition) => edition.name === activeEdition);

  const maxTeams = Math.max(1, Math.min(TEAM_PRESETS.length, Math.max(1, competing.length)));
  const effectiveTeamCount = Math.max(1, Math.min(config.teamCount, maxTeams));
  const teamDefs = TEAM_PRESETS.slice(0, effectiveTeamCount).map((preset: TeamPreset, index) => {
    const rawName = config.teamNames?.[index];
    return {
      preset,
      id: preset.id,
      name: rawName && rawName.trim().length > 0 ? rawName : preset.name,
      hex: preset.hex,
      colorId: preset.colorId,
    };
  });
  const teamIds = teamDefs.map((t) => t.id);
  const resolved = resolveAssignments(
    competing.map((p) => p.id),
    teamIds,
    config.teamAssignments,
  );

  const turnSecondsOptions: number[] = [...TABOO_TURN_SECONDS_OPTIONS];
  if (!turnSecondsOptions.includes(config.turnSeconds)) {
    turnSecondsOptions.push(config.turnSeconds);
    turnSecondsOptions.sort((a, b) => a - b);
  }

  const update = (patch: Partial<TabooConfig>) => {
    onChange({ ...config, ...patch });
  };

  const toggleDeck = (packId: string) => {
    const selected = config.packIds.includes(packId);
    if (selected) {
      if (config.packIds.length <= 1) return;
      update({ packIds: config.packIds.filter((id) => id !== packId) });
    } else {
      update({ packIds: [...config.packIds, packId] });
    }
  };

  const selectEdition = (editionName: string) => {
    if (editionName === "All") {
      update({ packIds: deckOptions.map((deck) => deck.id) });
      return;
    }
    const edition = editionOptions.find((option) => option.name === editionName);
    if (edition && edition.packIds.length > 0) {
      update({ packIds: [...edition.packIds] });
    }
  };

  const cycleMemberTeam = (participantId: string) => {
    if (teamIds.length <= 1) return;
    const current = resolved[participantId];
    const currentIndex = current ? teamIds.indexOf(current) : -1;
    const nextId = teamIds[(currentIndex + 1) % teamIds.length];
    if (!nextId) return;
    update({ teamAssignments: { ...resolved, [participantId]: nextId } });
  };

  const autoShuffleTeams = () => {
    if (teamIds.length === 0) {
      update({ teamAssignments: undefined });
      return;
    }
    const shuffled = competing.map((p) => p.id);
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const a = shuffled[i];
      const b = shuffled[j];
      if (a !== undefined && b !== undefined) {
        shuffled[i] = b;
        shuffled[j] = a;
      }
    }
    const nextMap: Record<string, string> = {};
    shuffled.forEach((id, index) => {
      const teamId = teamIds[index % teamIds.length];
      if (teamId) nextMap[id] = teamId;
    });
    update({ teamAssignments: nextMap });
  };

  const updateTeamName = (index: number, rawValue: string) => {
    const next = rawValue.slice(0, 28);
    const names = teamDefs.map((team, i) => {
      if (i !== index) return team.name;
      return next.trim().length > 0 ? next : team.name;
    });
    update({ teamNames: names });
  };

  const totalTurns = Math.max(1, effectiveTeamCount) * config.roundsPerTeam;
  const estimatedMinutes = Math.max(1, Math.round((totalTurns * (config.turnSeconds + 15)) / 60));

  return (
    <div
      className="taboo-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <TabooStyles />

      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 4px" }}>
        <span
          style={{
            width: 36,
            height: 36,
            borderRadius: 12,
            background: PALETTE.terracottaSoft,
            color: PALETTE.terracotta,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Settings2 size={19} />
        </span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 18, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
            <Ban size={17} color={PALETTE.terracotta} /> Taboo Setup
          </div>
          <div style={{ fontSize: 12, color: PALETTE.muted }}>
            {isGm
              ? "Pick your decks, teams, timer and Buzzer Police rules."
              : "Only the GM can change game settings."}
          </div>
        </div>
      </div>

      {/* How it works */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          background: PALETTE.terracottaSoft,
          border: `1px solid ${PALETTE.terracottaBorder}`,
          borderRadius: 16,
          padding: "12px 14px",
          fontSize: 13,
          fontWeight: 600,
          color: PALETTE.espresso,
          lineHeight: 1.45,
        }}
      >
        <Siren size={17} color={PALETTE.terracotta} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          Clue-Giver sees the word and the forbidden list. Their team guesses out loud, while every
          opposing team plays <strong>Buzzer Police</strong> on their phones — first buzz bans the
          card.
        </span>
      </div>

      {/* Decks */}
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
            <Layers size={18} color={PALETTE.terracotta} />
            <SectionTitle hint="Tap decks to include or drop them from the shuffle.">
              Card Decks
            </SectionTitle>
          </div>
          {onOpenPackEditor ? (
            <button
              type="button"
              className="taboo-btn taboo-btn-ghost"
              onClick={() => onOpenPackEditor(TABOO_GAME_ID)}
              style={{ padding: "8px 12px", fontSize: 12, minHeight: 40 }}
            >
              Pack Workshop
            </button>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: PALETTE.muted }}>
            Subcategory / Edition
          </div>
          {activeEdition !== "All" && activeEditionOption ? (
            <button
              type="button"
              className="taboo-btn taboo-btn-ghost"
              onClick={() => selectEdition(activeEditionOption.name)}
              title={`Use every deck in ${activeEditionOption.name}`}
              style={{ padding: "6px 10px", fontSize: 12, minHeight: 40, display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Check size={13} /> Use this edition
            </button>
          ) : (
            <button
              type="button"
              className="taboo-btn taboo-btn-ghost"
              onClick={() => selectEdition("All")}
              title="Use every deck from every edition"
              style={{ padding: "6px 10px", fontSize: 12, minHeight: 40, display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Check size={13} /> Use all editions
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Subcategory or edition"
          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
        >
          {[
            { name: "All", packIds: deckOptions.map((deck) => deck.id), itemCount: deckOptions.reduce((sum, deck) => sum + deck.itemCount, 0) },
            ...editionOptions,
          ].map((edition) => {
            const active = activeEdition === edition.name;
            return (
              <button
                key={edition.name}
                type="button"
                className="taboo-btn"
                aria-pressed={active}
                onClick={() => selectEdition(edition.name)}
                title={`${edition.packIds.length} ${edition.packIds.length === 1 ? "deck" : "decks"} · ${edition.itemCount} cards`}
                style={{
                  padding: "8px 14px",
                  fontSize: 12,
                  minHeight: 40,
                  borderRadius: 999,
                  background: active ? PALETTE.terracotta : PALETTE.card,
                  color: active ? "#FFFFFF" : PALETTE.espresso,
                  border: `1px solid ${active ? PALETTE.terracotta : PALETTE.borderStrong}`,
                }}
              >
                {edition.name}
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 170px), 1fr))",
            gap: 10,
          }}
        >
          {deckOptions.map((deck) => {
            const selected = config.packIds.includes(deck.id);
            const lockLast = selected && config.packIds.length <= 1;
            return (
              <button
                key={deck.id}
                type="button"
                onClick={() => toggleDeck(deck.id)}
                aria-pressed={selected}
                disabled={lockLast}
                className="taboo-btn"
                style={{
                  textAlign: "left",
                  padding: "12px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  background: selected ? PALETTE.terracottaSoft : PALETTE.card,
                  color: PALETTE.espresso,
                  border: `1.5px solid ${selected ? PALETTE.terracotta : PALETTE.border}`,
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
                  <span style={{ fontWeight: 800, fontSize: 14 }}>{deck.title}</span>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 6,
                      border: `2px solid ${selected ? PALETTE.terracotta : PALETTE.borderStrong}`,
                      background: selected ? PALETTE.terracotta : "transparent",
                      color: "#FFFFFF",
                      fontSize: 11,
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
                  {deck.category} · {deck.itemCount} cards
                </span>
                {!deck.isBuiltin ? (
                  <span
                    className="taboo-chip"
                    style={{
                      alignSelf: "flex-start",
                      background: PALETTE.cobaltSoft,
                      color: PALETTE.cobalt,
                      padding: "2px 8px",
                      fontSize: 10,
                      marginTop: 2,
                    }}
                  >
                    Custom
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Teams */}
      <Card>
          {roomTeamsAvailable ? (
            <TeamSourceToggle
              usingRoomTeams={usingRoomTeams}
              onChange={(next) => update({ useRoomTeams: next })}
            />
          ) : null}

          {usingRoomTeams ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  lineHeight: 1.45,
                  color: PALETTE.muted,
                  background: PALETTE.terracottaSoft,
                  border: `1px solid ${PALETTE.terracotta}`,
                  borderRadius: 12,
                  padding: "8px 10px",
                }}
              >
                {ROOM_TEAMS_HINT}
              </div>
              <RoomTeamsPreview teams={roomTeams?.teams ?? []} participants={participants} />
            </div>
          ) : (
            <>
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
            <Users size={18} color={PALETTE.terracotta} />
            <SectionTitle hint="Tap a player pill to move them to the next team.">
              Teams & Roster
            </SectionTitle>
          </div>
          <button
            type="button"
            className="taboo-btn taboo-btn-ghost"
            onClick={autoShuffleTeams}
            style={{
              padding: "8px 12px",
              fontSize: 12,
              minHeight: 40,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Shuffle size={14} />
            Auto-shuffle
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {TABOO_TEAM_COUNT_OPTIONS.map((count) => (
            <button
              key={count}
              type="button"
              className="taboo-btn"
              aria-pressed={config.teamCount === count}
              onClick={() => update({ teamCount: count })}
              style={{
                flex: "1 1 70px",
                padding: "9px 10px",
                fontSize: 13,
                minHeight: 40,
                background: config.teamCount === count ? PALETTE.terracotta : PALETTE.card,
                color: config.teamCount === count ? "#FFFFFF" : PALETTE.espresso,
                border: `1px solid ${
                  config.teamCount === count ? PALETTE.terracotta : PALETTE.borderStrong
                }`,
              }}
            >
              {count} Teams
            </button>
          ))}
        </div>

        {competing.length < config.teamCount ? (
          <div
            style={{
              fontSize: 12,
              color: PALETTE.muted,
              background: PALETTE.ochreSoft,
              border: `1px solid ${PALETTE.ochreBorder}`,
              borderRadius: 12,
              padding: "8px 10px",
            }}
          >
            {competing.length === 0
              ? "Waiting for competing players to join the room."
              : `Only ${competing.length} competing ${
                  competing.length === 1 ? "player" : "players"
                } so far — teams are capped at ${effectiveTeamCount}.`}
          </div>
        ) : null}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))",
            gap: 10,
          }}
        >
          {teamDefs.map((team, index) => {
            const members = competing.filter((p) => resolved[p.id] === team.id);
            return (
              <div
                key={team.id}
                style={{
                  background: PALETTE.cardAlt,
                  border: `1px solid ${PALETTE.border}`,
                  borderTop: `4px solid ${team.hex}`,
                  borderRadius: 16,
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <TeamNameInput
                  ariaLabel={`Taboo team ${index + 1} name`}
                  value={team.name}
                  onCommit={(next) => updateTeamName(index, next)}
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {members.length === 0 ? (
                    <span style={{ fontSize: 12, color: PALETTE.muted }}>No players yet</span>
                  ) : (
                    members.map((member) => {
                      const swatch = getAvatarColor(member.avatarColor);
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => cycleMemberTeam(member.id)}
                          className="taboo-btn"
                          title="Tap to move to the next team"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "4px 10px 4px 5px",
                            minHeight: 40,
                            borderRadius: 999,
                            background: PALETTE.card,
                            color: PALETTE.espresso,
                            border: `1.5px solid ${swatch.hex}`,
                            fontSize: 12,
                          }}
                        >
                          <AvatarBadge
                            color={member.avatarColor}
                            icon={member.avatarIcon}
                            size={22}
                          />
                          {member.nickname}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
            </>
          )}
      </Card>

      {/* Turn rules */}
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Timer size={18} color={PALETTE.terracotta} />
          <SectionTitle hint="Bigger timers mean bigger scores (and more buzzer chaos).">
            Turn Rules
          </SectionTitle>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 13,
                fontWeight: 700,
                marginBottom: 8,
              }}
            >
              <Timer size={15} color={PALETTE.terracotta} />
              Turn Duration
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {turnSecondsOptions.map((seconds) => (
                <SegmentedButton
                  key={seconds}
                  active={config.turnSeconds === seconds}
                  onClick={() => update({ turnSeconds: seconds })}
                >
                  {seconds}s
                </SegmentedButton>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Rounds per Team</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {TABOO_ROUNDS_PER_TEAM_OPTIONS.map((rounds) => (
                <SegmentedButton
                  key={rounds}
                  active={config.roundsPerTeam === rounds}
                  onClick={() => update({ roundsPerTeam: rounds })}
                  accent={PALETTE.sage}
                >
                  {rounds} {rounds === 1 ? "Round" : "Rounds"}
                </SegmentedButton>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
              Passes per Turn
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <SegmentedButton
                active={config.passLimit === -1}
                onClick={() => update({ passLimit: -1 })}
                accent={PALETTE.cobalt}
              >
                Unlimited
              </SegmentedButton>
              {[0, 1, 2, 3, 4, 5].map((limit) => (
                <SegmentedButton
                  key={limit}
                  active={config.passLimit === limit}
                  onClick={() => update({ passLimit: limit })}
                  accent={PALETTE.ochre}
                >
                  {limit}
                </SegmentedButton>
              ))}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              background: PALETTE.cardAlt,
              borderRadius: 14,
              padding: "12px 14px",
              border: `1px solid ${PALETTE.border}`,
              flexWrap: "wrap",
            }}
          >
            <div style={{ flex: "1 1 170px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
                <Siren size={14} color={PALETTE.terracotta} />
                Taboo Penalty
              </div>
              <div style={{ fontSize: 11, color: PALETTE.muted }}>
                {config.tabooPenalty > 0
                  ? "Every TABOO buzz deducts 1 point from the active team (floored at 0)."
                  : "TABOO buzzes still end the card, but cost zero points."}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <SegmentedButton
                active={config.tabooPenalty === 0}
                onClick={() => update({ tabooPenalty: 0 })}
                accent={PALETTE.muted}
              >
                No penalty
              </SegmentedButton>
              <SegmentedButton
                active={config.tabooPenalty === 1}
                onClick={() => update({ tabooPenalty: 1 })}
                accent={PALETTE.terracotta}
              >
                -1 per buzz
              </SegmentedButton>
            </div>
          </div>
        </div>
      </Card>

      {/* Estimate */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          background: PALETTE.cardAlt,
          border: `1px solid ${PALETTE.border}`,
          borderRadius: 16,
          padding: "12px 14px",
          fontSize: 13,
          fontWeight: 600,
          color: PALETTE.espresso,
        }}
      >
        <Clock size={16} color={PALETTE.terracotta} />
        <span>
          {effectiveTeamCount} {effectiveTeamCount === 1 ? "team" : "teams"} · {totalTurns}{" "}
          {totalTurns === 1 ? "turn" : "turns"} · about {estimatedMinutes}{" "}
          {estimatedMinutes === 1 ? "minute" : "minutes"}
        </span>
        <Sparkles size={14} color={PALETTE.muted} style={{ marginLeft: "auto" }} />
        <RotateCcw size={14} color={PALETTE.muted} />
      </div>
    </div>
  );
}
