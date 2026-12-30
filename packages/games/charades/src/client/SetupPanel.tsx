import type { ParticipantPublic, RoomTeam, TeamPreset } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import type { GameSetupProps } from "@raucous/game-sdk";
import { SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import {
  Check,
  Clock,
  Layers,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  SkipForward,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useState } from "react";

import {
  CHARADES_BUILTIN_PACK_IDS,
  CHARADES_GAME_ID,
  CHARADES_TURN_DURATION_OPTIONS,
} from "../shared/index.js";
import type { CharadesConfig } from "../shared/index.js";
import { AvatarBadge, CharadesStyles, SectionTitle } from "./primitives.js";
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
    id: CHARADES_BUILTIN_PACK_IDS[0],
    title: "Naija Party & Everyday Life",
    category: "Naija Party",
    itemCount: 30,
    isBuiltin: true,
  },
  {
    id: CHARADES_BUILTIN_PACK_IDS[1],
    title: "Blockbusters & Binge-Watch",
    category: "Movies & TV",
    itemCount: 30,
    isBuiltin: true,
  },
  {
    id: CHARADES_BUILTIN_PACK_IDS[2],
    title: "Everyday Chaos",
    category: "Everyday Actions",
    itemCount: 30,
    isBuiltin: true,
  },
  {
    id: CHARADES_BUILTIN_PACK_IDS[3],
    title: "Wild Kingdom",
    category: "Animals & Nature",
    itemCount: 30,
    isBuiltin: true,
  },
  {
    id: CHARADES_BUILTIN_PACK_IDS[4],
    title: "Icons & Legends",
    category: "Icons & Characters",
    itemCount: 30,
    isBuiltin: true,
  },
  {
    id: CHARADES_BUILTIN_PACK_IDS[5],
    title: "Party Wildcards",
    category: "Wildcard Scenarios",
    itemCount: 30,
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
      className="charades-card"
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
  accent = PALETTE.sage,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: string;
}) {
  return (
    <button
      type="button"
      className="charades-btn"
      onClick={onClick}
      aria-pressed={active}
      style={{
        flex: "1 1 auto",
        minHeight: 40,
        padding: "10px 10px",
        fontSize: 14,
        whiteSpace: "nowrap",
        background: active ? accent : PALETTE.card,
        color: active ? "#FFFFFF" : PALETTE.espresso,
        border: `1px solid ${active ? accent : PALETTE.borderStrong}`,
        boxShadow: active
          ? `0 4px 0 color-mix(in srgb, ${accent} 72%, black)`
          : "0 3px 0 rgba(31, 26, 23, 0.1)",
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
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
  suffix?: string;
  label: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <button
        type="button"
        className="charades-btn charades-btn-ghost"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        style={{ width: 40, height: 40, fontSize: 18, padding: 0, borderRadius: 12 }}
      >
        −
      </button>
      <span
        className="charades-tabular"
        style={{ minWidth: 64, textAlign: "center", fontSize: 18, fontWeight: 800 }}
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
        className="charades-btn charades-btn-ghost"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        style={{ width: 40, height: 40, fontSize: 18, padding: 0, borderRadius: 12 }}
      >
        +
      </button>
    </div>
  );
}

/**
 * Local draft input for a team name: keeps what the player is typing
 * (including backspaces) and only commits on blur or Enter.
 */
function TeamNameInput({
  value,
  ariaLabel,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  onCommit: (raw: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    if (draft.trim().length === 0) {
      setDraft(value);
      return;
    }
    if (draft !== value) {
      onCommit(draft);
    }
  };

  return (
    <input
      className="charades-input"
      aria-label={ariaLabel}
      value={draft}
      maxLength={28}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
          event.currentTarget.blur();
        }
      }}
      style={{ background: PALETTE.card, minHeight: 40 }}
    />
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
    minHeight: 40,
    padding: "10px 12px",
    fontSize: 13,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    background: active ? PALETTE.sageSoft : PALETTE.card,
    color: PALETTE.espresso,
    border: `1.5px solid ${active ? PALETTE.sage : PALETTE.borderStrong}`,
    boxShadow: active
      ? `0 3px 0 color-mix(in srgb, PALETTE.sage 35%, transparent)`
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
        className="charades-btn"
        aria-pressed={usingRoomTeams}
        onClick={() => onChange(true)}
        style={buttonStyle(usingRoomTeams)}
      >
        <Users size={16} color={usingRoomTeams ? PALETTE.sage : PALETTE.muted} />
        Room Teams
      </button>
      <button
        type="button"
        className="charades-btn"
        aria-pressed={!usingRoomTeams}
        onClick={() => onChange(false)}
        style={buttonStyle(!usingRoomTeams)}
      >
        <SlidersHorizontal
          size={16}
          color={!usingRoomTeams ? PALETTE.sage : PALETTE.muted}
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
  roomTeams,
  onOpenPackEditor,
  onBackToLobby,
  onStartGame,
  canStart,
  startHint,
  startLabel,
}: GameSetupProps<CharadesConfig>) {
  const competing: ParticipantPublic[] = participants.filter(
    (p) => !(p.isGm && p.gmMode === "moderating"),
  );

  const roomTeamsAvailable = roomTeams?.enabled === true;
  const usingRoomTeams = roomTeamsAvailable && config.useRoomTeams !== false;

  const charadesPacks = packs.filter((p) => p.gameId === CHARADES_GAME_ID);
  const deckOptions =
    charadesPacks.length > 0
      ? charadesPacks.map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          itemCount: p.itemCount,
          isBuiltin: p.isBuiltin,
        }))
      : BUILTIN_DECK_FALLBACK;

  const editionCategories: string[] = [];
  for (const deck of deckOptions) {
    const category = deck.category.trim();
    if (category.length > 0 && !editionCategories.includes(category)) {
      editionCategories.push(category);
    }
  }
  const [editionFilter, setEditionFilter] = useState<string>("all");
  const activeEdition =
    editionFilter === "all" || editionCategories.includes(editionFilter)
      ? editionFilter
      : "all";
  const visibleDecks =
    activeEdition === "all"
      ? deckOptions
      : deckOptions.filter((deck) => deck.category.trim() === activeEdition);
  const editionPackIds = visibleDecks.map((deck) => deck.id);
  const editionAllSelected =
    editionPackIds.length > 0 &&
    editionPackIds.every((id) => config.packIds.includes(id));

  const maxTeams = Math.max(1, Math.min(TEAM_PRESETS.length, Math.max(1, competing.length)));
  const effectiveTeamCount = Math.max(1, Math.min(config.teamCount, maxTeams));
  const teamDefs = TEAM_PRESETS.slice(0, effectiveTeamCount).map((preset: TeamPreset, index) => ({
    preset,
    id: preset.id,
    name: config.teamNames?.[index]?.trim() || preset.name,
    hex: preset.hex,
    colorId: preset.colorId,
  }));
  const teamIds = teamDefs.map((t) => t.id);
  const resolved = resolveAssignments(
    competing.map((p) => p.id),
    teamIds,
    config.teamAssignments,
  );

  const durationOptions: number[] = [...CHARADES_TURN_DURATION_OPTIONS];
  if (!durationOptions.includes(config.turnDurationSec)) {
    durationOptions.push(config.turnDurationSec);
    durationOptions.sort((a, b) => a - b);
  }

  const update = (patch: Partial<CharadesConfig>) => {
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

  const selectAllInEdition = () => {
    const missing = editionPackIds.filter((id) => !config.packIds.includes(id));
    if (missing.length === 0) return;
    update({ packIds: [...config.packIds, ...missing] });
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
    const trimmed = rawValue.slice(0, 28);
    const names = teamDefs.map((team, i) => {
      if (i !== index) return team.name;
      return trimmed.trim().length > 0 ? trimmed : team.preset.name;
    });
    update({ teamNames: names });
  };

  const teamCountActual = config.mode === "teams" ? effectiveTeamCount : 1;
  const rounds =
    config.mode === "teams"
      ? Math.max(1, Math.ceil(competing.length / Math.max(1, teamCountActual)))
      : competing.length;
  const totalTurns =
    config.mode === "teams"
      ? rounds * config.turnsPerPlayer * Math.max(1, teamCountActual)
      : competing.length * config.turnsPerPlayer;
  const estimatedMinutes = Math.max(
    1,
    Math.round((totalTurns * (config.turnDurationSec + 15)) / 60),
  );

  const summary = (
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
      <Clock size={16} color={PALETTE.sage} />
      <span>
        {totalTurns} {totalTurns === 1 ? "turn" : "turns"} total · about {estimatedMinutes}{" "}
        {estimatedMinutes === 1 ? "minute" : "minutes"} of chaos
      </span>
      <RotateCcw size={14} color={PALETTE.muted} style={{ marginLeft: "auto" }} />
    </div>
  );

  const decksStep = (
    <>
      {/* Decks */}
      <Card>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: "1 1 160px" }}>
            <Layers size={18} color={PALETTE.sage} style={{ flexShrink: 0 }} />
            <SectionTitle hint="Tap decks to include or drop them from the shuffle.">
              Prompt Decks
            </SectionTitle>
          </div>
          {onOpenPackEditor ? (
            <button
              type="button"
              className="charades-btn charades-btn-ghost"
              onClick={() => onOpenPackEditor(CHARADES_GAME_ID)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                minHeight: 40,
                padding: "8px 12px",
                fontSize: 12.5,
                flexShrink: 0,
                whiteSpace: "nowrap",
              }}
            >
              <Layers size={14} /> Pack Workshop
            </button>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          {["all", ...editionCategories].map((category) => {
            const active = activeEdition === category;
            const label = category === "all" ? "All Editions" : category;
            return (
              <button
                key={category}
                type="button"
                className="charades-btn"
                aria-pressed={active}
                onClick={() => setEditionFilter(category)}
                style={{
                  minHeight: 40,
                  padding: "8px 14px",
                  fontSize: 12,
                  borderRadius: 999,
                  background: active ? PALETTE.sage : PALETTE.card,
                  color: active ? "#FFFFFF" : PALETTE.espresso,
                  border: `1px solid ${active ? PALETTE.sage : PALETTE.borderStrong}`,
                  boxShadow: active ? "0 3px 0 rgba(45, 122, 94, 0.3)" : "0 2px 0 rgba(31, 26, 23, 0.06)",
                }}
              >
                {label}
              </button>
            );
          })}
          {activeEdition !== "all" ? (
            <button
              type="button"
              className="charades-btn charades-btn-ghost"
              onClick={selectAllInEdition}
              disabled={editionAllSelected}
              style={{ minHeight: 40, padding: "8px 14px", fontSize: 12, marginLeft: "auto" }}
            >
              {editionAllSelected ? "All selected" : "Select all in edition"}
            </button>
          ) : null}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 170px), 1fr))",
            gap: 10,
          }}
        >
          {visibleDecks.map((deck) => {
            const selected = config.packIds.includes(deck.id);
            const lockLast = selected && config.packIds.length <= 1;
            return (
              <button
                key={deck.id}
                type="button"
                onClick={() => toggleDeck(deck.id)}
                aria-pressed={selected}
                disabled={lockLast}
                className="charades-btn"
                style={{
                  textAlign: "left",
                  padding: "12px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  background: selected ? PALETTE.sageSoft : PALETTE.card,
                  color: PALETTE.espresso,
                  border: `1.5px solid ${selected ? PALETTE.sage : PALETTE.border}`,
                  boxShadow: selected
                    ? "0 3px 0 rgba(45, 122, 94, 0.35)"
                    : "0 2px 0 rgba(31, 26, 23, 0.06)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <span style={{ fontWeight: 800, fontSize: 14 }}>{deck.title}</span>
                  <span
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 6,
                      border: `2px solid ${selected ? PALETTE.sage : PALETTE.borderStrong}`,
                      background: selected ? PALETTE.sage : "transparent",
                      color: "#FFFFFF",
                      fontSize: 11,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {selected ? <Check size={14} aria-hidden="true" /> : null}
                  </span>
                </div>
                <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
                  {deck.category} · {deck.itemCount} prompts
                </span>
                {!deck.isBuiltin ? (
                  <span
                    className="charades-chip"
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
    </>
  );

  const teamsStep = (
    <>
      {/* Mode */}
      <Card>
        <SectionTitle>Play Mode</SectionTitle>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            className="charades-btn"
            aria-pressed={config.mode === "teams"}
            onClick={() => update({ mode: "teams" })}
            style={{
              flex: 1,
              padding: "14px 12px",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 4,
              background: config.mode === "teams" ? PALETTE.sage : PALETTE.card,
              color: config.mode === "teams" ? "#FFFFFF" : PALETTE.espresso,
              border: `1px solid ${config.mode === "teams" ? PALETTE.sage : PALETTE.borderStrong}`,
            }}
          >
            <Users size={18} />
            <span style={{ fontSize: 15 }}>Teams</span>
            <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.8 }}>
              Two to four squads trade turns
            </span>
          </button>
          <button
            type="button"
            className="charades-btn"
            aria-pressed={config.mode === "solo"}
            onClick={() => update({ mode: "solo" })}
            style={{
              flex: 1,
              padding: "14px 12px",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 4,
              background: config.mode === "solo" ? PALETTE.terracotta : PALETTE.card,
              color: config.mode === "solo" ? "#FFFFFF" : PALETTE.espresso,
              border: `1px solid ${config.mode === "solo" ? PALETTE.terracotta : PALETTE.borderStrong}`,
            }}
          >
            <Sparkles size={18} />
            <span style={{ fontSize: 15 }}>Free-for-All</span>
            <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.8 }}>
              Actors &amp; guessers both score +1
            </span>
          </button>
        </div>
      </Card>

      {/* Teams */}
      {config.mode === "teams" ? (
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
                  background: PALETTE.sageSoft,
                  border: `1px solid ${PALETTE.sage}`,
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
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <SectionTitle hint="Tap a player pill to move them to the next team.">
                  Teams & Roster
                </SectionTitle>
                <button
                  type="button"
                  className="charades-btn charades-btn-ghost"
                  onClick={autoShuffleTeams}
                  style={{ minHeight: 40, padding: "8px 12px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <Shuffle size={14} />
                  Auto-shuffle
                </button>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {[2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    className="charades-btn"
                    aria-pressed={config.teamCount === count}
                    onClick={() => update({ teamCount: count })}
                    style={{
                      flex: "1 1 70px",
                      minHeight: 40,
                      padding: "9px 10px",
                      fontSize: 13,
                      background: config.teamCount === count ? PALETTE.sage : PALETTE.card,
                      color: config.teamCount === count ? "#FFFFFF" : PALETTE.espresso,
                      border: `1px solid ${config.teamCount === count ? PALETTE.sage : PALETTE.borderStrong}`,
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
                    border: "1px solid #EBD39A",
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
                        value={team.name}
                        ariaLabel={`Team ${index + 1} name`}
                        onCommit={(raw) => updateTeamName(index, raw)}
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
                                className="charades-btn"
                                title="Tap to move to the next team"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  minHeight: 40,
                                  padding: "6px 12px 6px 6px",
                                  borderRadius: 999,
                                  background: PALETTE.card,
                                  color: PALETTE.espresso,
                                  border: `1.5px solid ${swatch.hex}`,
                                  boxShadow: "0 2px 0 rgba(31,26,23,0.08)",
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
      ) : null}
    </>
  );

  const rulesStep = (
    <Card>
      <SectionTitle hint="Bigger timers mean bigger scores (and more chaos).">
        Turn Rules
      </SectionTitle>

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
            <Timer size={15} color={PALETTE.sage} />
            Turn Duration
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {durationOptions.map((seconds) => (
              <button
                key={seconds}
                type="button"
                className="charades-btn"
                aria-pressed={config.turnDurationSec === seconds}
                onClick={() => update({ turnDurationSec: seconds })}
                style={{
                  flex: "1 1 76px",
                  minHeight: 40,
                  padding: "9px 12px",
                  fontSize: 13,
                  background:
                    config.turnDurationSec === seconds ? PALETTE.sage : PALETTE.card,
                  color: config.turnDurationSec === seconds ? "#FFFFFF" : PALETTE.espresso,
                  border: `1px solid ${
                    config.turnDurationSec === seconds ? PALETTE.sage : PALETTE.borderStrong
                  }`,
                }}
              >
                {seconds}s
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              background: PALETTE.cardAlt,
              borderRadius: 14,
              padding: "10px 12px",
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                {config.mode === "teams" ? "Turns per Team" : "Turns per Player"}
              </div>
              <div style={{ fontSize: 11, color: PALETTE.muted }}>
                {config.mode === "teams" ? "1 to 5 turns per squad" : "1 to 5 turns each"}
              </div>
            </div>
            <Stepper
              value={config.turnsPerPlayer}
              min={1}
              max={5}
              label="turns"
              onChange={(next) => update({ turnsPerPlayer: next })}
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              background: PALETTE.cardAlt,
              borderRadius: 14,
              padding: "10px 12px",
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
                <SkipForward size={13} />
                Skip Limit
              </div>
              <div style={{ fontSize: 11, color: PALETTE.muted }}>Per turn (0–10)</div>
            </div>
            <Stepper
              value={config.maxSkipsPerTurn}
              min={0}
              max={10}
              label="skip limit"
              onChange={(next) => update({ maxSkipsPerTurn: next })}
            />
          </div>
        </div>

        <div>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Difficulty</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(
              [
                { value: "all", label: "All" },
                { value: "easy", label: "Easy" },
                { value: "medium", label: "Medium" },
                { value: "hard", label: "Hard" },
              ] as const
            ).map((option) => (
              <SegmentedButton
                key={option.value}
                active={config.difficultyFilter === option.value}
                onClick={() => update({ difficultyFilter: option.value })}
                accent={option.value === "hard" ? PALETTE.terracotta : PALETTE.sage}
              >
                {option.label}
              </SegmentedButton>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );

  const steps: SetupWizardStep[] = [
    {
      id: "decks",
      shortLabel: "Decks",
      title: "Word Decks & Editions",
      subtitle: "Pick editions and decks for the prompt shuffle.",
      content: decksStep,
    },
    {
      id: "teams",
      shortLabel: "Teams",
      title: "Play Mode & Teams",
      subtitle: "Play solo or split into competing teams.",
      content: teamsStep,
    },
    {
      id: "rules",
      shortLabel: "Rules",
      title: "Turn Rules & Difficulty",
      subtitle: "Set turn clock, turns per player, skips, and difficulty.",
      content: rulesStep,
    },
  ];

  return (
    <div
      className="charades-scope"
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <CharadesStyles />

      <SetupWizard
        steps={steps}
        accentColor={PALETTE.terracotta}
        summary={summary}
        onBackToLobby={onBackToLobby}
        onStartGame={onStartGame}
        canStart={canStart}
        startHint={startHint}
        startLabel={startLabel}
      />
    </div>
  );
}
