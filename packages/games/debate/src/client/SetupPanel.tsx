import type { ParticipantPublic, RoomTeam, TeamPreset } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import type { GameSetupProps } from "@raucous/game-sdk";
import { SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import {
  Check,
  Clock,
  Gavel,
  Layers,
  Mic,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useRef, useState } from "react";

import {
  DEBATE_DEFAULT_PACK_IDS,
  DEBATE_GAME_ID,
  DEBATE_JUDGE_DURATION_OPTIONS,
  DEBATE_ROUND_COUNT_OPTIONS,
  DEBATE_SPEAK_DURATION_OPTIONS,
} from "../shared/index.js";
import type { DebateConfig } from "../shared/index.js";
import { AvatarBadge, DebateStyles, SectionTitle } from "./primitives.js";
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
    id: DEBATE_DEFAULT_PACK_IDS[0],
    title: "Spicy Hot Takes",
    category: "Controversial & Hot Takes",
    itemCount: 45,
    isBuiltin: true,
  },
  {
    id: DEBATE_DEFAULT_PACK_IDS[1],
    title: "Tin Foil Club",
    category: "Conspiracy Theories",
    itemCount: 45,
    isBuiltin: true,
  },
  {
    id: DEBATE_DEFAULT_PACK_IDS[2],
    title: "Work, Hustle & Money",
    category: "Occupations & Work",
    itemCount: 45,
    isBuiltin: true,
  },
  {
    id: DEBATE_DEFAULT_PACK_IDS[3],
    title: "Naija & Pop Culture",
    category: "Naija Debates & Pop Culture",
    itemCount: 45,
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
      className="debate-card"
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
  accent = PALETTE.cobalt,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: string;
}) {
  return (
    <button
      type="button"
      className="debate-btn"
      onClick={onClick}
      aria-pressed={active}
      style={{
        flex: "1 1 auto",
        padding: "10px 10px",
        minHeight: 40,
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

function ToggleRow({
  title,
  description,
  checked,
  onChange,
  accent = PALETTE.cobalt,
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
      className="debate-btn"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        width: "100%",
        textAlign: "left",
        padding: "10px 12px",
        background: checked ? PALETTE.cobaltSoft : PALETTE.cardAlt,
        color: PALETTE.espresso,
        border: `1.5px solid ${checked ? PALETTE.cobalt : PALETTE.border}`,
        boxShadow: "0 2px 0 rgba(31, 26, 23, 0.07)",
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
            boxShadow: "0 2px 4px rgba(31,26,23,0.25)",
            transition: "left 0.15s ease",
          }}
        />
      </span>
    </button>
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
    padding: "10px 12px",
    fontSize: 13,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    background: active ? PALETTE.cobaltSoft : PALETTE.card,
    color: PALETTE.espresso,
    border: `1.5px solid ${active ? PALETTE.cobalt : PALETTE.borderStrong}`,
    boxShadow: active
      ? `0 3px 0 color-mix(in srgb, PALETTE.cobalt 35%, transparent)`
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
        className="debate-btn"
        aria-pressed={usingRoomTeams}
        onClick={() => onChange(true)}
        style={buttonStyle(usingRoomTeams)}
      >
        <Users size={16} color={usingRoomTeams ? PALETTE.cobalt : PALETTE.muted} />
        Room Teams
      </button>
      <button
        type="button"
        className="debate-btn"
        aria-pressed={!usingRoomTeams}
        onClick={() => onChange(false)}
        style={buttonStyle(!usingRoomTeams)}
      >
        <SlidersHorizontal
          size={16}
          color={!usingRoomTeams ? PALETTE.cobalt : PALETTE.muted}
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
}: GameSetupProps<DebateConfig>) {
  const competing: ParticipantPublic[] = participants.filter(
    (p) => !(p.isGm && p.gmMode === "moderating"),
  );

  const roomTeamsAvailable = roomTeams?.enabled === true;
  const usingRoomTeams = roomTeamsAvailable && config.useRoomTeams !== false;

  const debatePacks = packs.filter((p) => p.gameId === DEBATE_GAME_ID);
  const deckOptions =
    debatePacks.length > 0
      ? debatePacks.map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          itemCount: p.itemCount,
          isBuiltin: p.isBuiltin,
        }))
      : BUILTIN_DECK_FALLBACK;

  // Editions are derived from the live pack list so custom regional decks get
  // their own edition pill automatically.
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

  const roundOptions: number[] = [...DEBATE_ROUND_COUNT_OPTIONS];
  if (!roundOptions.includes(config.roundCount)) {
    roundOptions.push(config.roundCount);
    roundOptions.sort((a, b) => a - b);
  }
  const speakOptions: number[] = [...DEBATE_SPEAK_DURATION_OPTIONS];
  if (!speakOptions.includes(config.speakDurationSec)) {
    speakOptions.push(config.speakDurationSec);
    speakOptions.sort((a, b) => a - b);
  }
  const judgeOptions: number[] = [...DEBATE_JUDGE_DURATION_OPTIONS];
  if (!judgeOptions.includes(config.judgeDurationSec)) {
    judgeOptions.push(config.judgeDurationSec);
    judgeOptions.sort((a, b) => a - b);
  }

  const [teamNameDrafts, setTeamNameDrafts] = useState<Record<number, string>>({});
  // Track the newest config so two clicks in the same tick merge both patches.
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  const update = (patch: Partial<DebateConfig>) => {
    const next = { ...latestConfigRef.current, ...patch };
    latestConfigRef.current = next;
    onChange(next);
  };

  const toggleDeck = (packId: string) => {
    const current = latestConfigRef.current;
    const selected = current.packIds.includes(packId);
    if (selected) {
      if (current.packIds.length <= 1) return;
      update({ packIds: current.packIds.filter((id) => id !== packId) });
    } else {
      update({ packIds: [...current.packIds, packId] });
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
    const liveAssignments = resolveAssignments(
      competing.map((p) => p.id),
      teamIds,
      latestConfigRef.current.teamAssignments,
    );
    const current = liveAssignments[participantId];
    const currentIndex = current ? teamIds.indexOf(current) : -1;
    const nextId = teamIds[(currentIndex + 1) % teamIds.length];
    if (!nextId) return;
    update({ teamAssignments: { ...liveAssignments, [participantId]: nextId } });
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

  const teamNameValue = (index: number, fallback: string): string => {
    const draft = teamNameDrafts[index];
    if (draft !== undefined) return draft;
    return config.teamNames?.[index]?.trim() || fallback;
  };

  const setTeamNameDraft = (index: number, rawValue: string) => {
    const raw = rawValue.slice(0, 28);
    setTeamNameDrafts((prev) => ({ ...prev, [index]: raw }));
  };

  const commitTeamName = (index: number) => {
    const draft = teamNameDrafts[index];
    if (draft === undefined) return;
    const normalized = draft.trim().slice(0, 28);
    const liveNames = latestConfigRef.current.teamNames;
    const names = teamDefs.map((team, i) => {
      if (i !== index) return liveNames?.[i]?.trim() || team.preset.name;
      return normalized.length > 0 ? normalized : team.preset.name;
    });
    setTeamNameDrafts((prev) => {
      const copy = { ...prev };
      delete copy[index];
      return copy;
    });
    update({ teamNames: names });
  };

  const entityCount =
    config.mode === "teams"
      ? Math.max(1, Math.min(competing.length || config.teamCount, effectiveTeamCount))
      : Math.max(1, competing.length);
  const totalSpeeches = entityCount * config.roundCount;
  const secondsPerSpeech =
    (config.speakDurationSec > 0 ? config.speakDurationSec : 60) + config.judgeDurationSec + 12;
  const estimatedMinutes = Math.max(1, Math.round((totalSpeeches * secondsPerSpeech) / 60));

  const modeCard = (
      <Card>
        <SectionTitle hint="Teams share a side and rotate who steps up to the mic.">
          Play Mode
        </SectionTitle>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            className="debate-btn"
            aria-pressed={config.mode === "solo"}
            onClick={() => update({ mode: "solo" })}
            style={{
              flex: 1,
              padding: "14px 12px",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 4,
              background: config.mode === "solo" ? PALETTE.cobalt : PALETTE.card,
              color: config.mode === "solo" ? "#FFFFFF" : PALETTE.espresso,
              border: `1px solid ${config.mode === "solo" ? PALETTE.cobalt : PALETTE.borderStrong}`,
            }}
          >
            <Sparkles size={18} />
            <span style={{ fontSize: 15 }}>Solo Debaters</span>
            <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.85 }}>
              Every player picks a side and gets solo mic time
            </span>
          </button>
          <button
            type="button"
            className="debate-btn"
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
            <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.85 }}>
              2–4 squads huddle, pick sides, and rotate spokespeople
            </span>
          </button>
        </div>
      </Card>
  );

  const decksCard = (
      <Card>
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: "1 1 160px" }}>
            <Layers size={18} color={PALETTE.cobalt} style={{ flexShrink: 0 }} />
            <SectionTitle hint="Tap decks to include or drop them from the topic shuffle.">
              Topic Decks
            </SectionTitle>
          </div>
          {onOpenPackEditor ? (
            <button
              type="button"
              className="debate-btn debate-btn-ghost"
              onClick={() => onOpenPackEditor(DEBATE_GAME_ID)}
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
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Category / Edition
          </div>
          {activeEdition !== "All" && activeEditionOption ? (
            <button
              type="button"
              className="debate-btn debate-btn-ghost"
              onClick={() => selectEdition(activeEditionOption.name)}
              title={`Use every deck in ${activeEditionOption.name}`}
              style={{
                padding: "6px 10px",
                fontSize: 12,
                minHeight: 40,
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Check size={13} /> Use this edition
            </button>
          ) : (
            <button
              type="button"
              className="debate-btn debate-btn-ghost"
              onClick={() => selectEdition("All")}
              title="Use every deck from every edition"
              style={{
                padding: "6px 10px",
                fontSize: 12,
                minHeight: 40,
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Check size={13} /> Use all editions
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Category or edition"
          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
        >
          {[
            {
              name: "All",
              packIds: deckOptions.map((deck) => deck.id),
              itemCount: deckOptions.reduce((sum, deck) => sum + deck.itemCount, 0),
            },
            ...editionOptions,
          ].map((edition) => {
            const active = activeEdition === edition.name;
            return (
              <button
                key={edition.name}
                type="button"
                className="debate-btn"
                aria-pressed={active}
                onClick={() => selectEdition(edition.name)}
                title={`${edition.packIds.length} ${
                  edition.packIds.length === 1 ? "deck" : "decks"
                } · ${edition.itemCount} motions`}
                style={{
                  padding: "8px 14px",
                  fontSize: 12,
                  minHeight: 40,
                  borderRadius: 999,
                  background: active ? PALETTE.cobalt : PALETTE.card,
                  color: active ? "#FFFFFF" : PALETTE.espresso,
                  border: `1px solid ${active ? PALETTE.cobalt : PALETTE.borderStrong}`,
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
                className="debate-btn"
                style={{
                  textAlign: "left",
                  padding: "12px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  background: selected ? PALETTE.cobaltSoft : PALETTE.card,
                  color: PALETTE.espresso,
                  border: `1.5px solid ${selected ? PALETTE.cobalt : PALETTE.border}`,
                  boxShadow: selected
                    ? "0 3px 0 rgba(47, 93, 168, 0.32)"
                    : "0 2px 0 rgba(31, 26, 23, 0.06)",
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
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 6,
                      border: `2px solid ${selected ? PALETTE.cobalt : PALETTE.borderStrong}`,
                      background: selected ? PALETTE.cobalt : "transparent",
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
                  {deck.category} · {deck.itemCount} motions
                </span>
                {!deck.isBuiltin ? (
                  <span
                    className="debate-chip"
                    style={{
                      alignSelf: "flex-start",
                      background: PALETTE.ochreSoft,
                      color: "#8A6012",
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
  );

  const teamsCard =
    config.mode === "teams" ? (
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
                  background: PALETTE.cobaltSoft,
                  border: `1px solid ${PALETTE.cobalt}`,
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
            <SectionTitle hint="Tap a player pill to move them to the next squad.">
              Teams & Roster
            </SectionTitle>
            <button
              type="button"
              className="debate-btn debate-btn-ghost"
              onClick={autoShuffleTeams}
              style={{
                padding: "8px 12px",
                minHeight: 40,
                fontSize: 12,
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
            {[2, 3, 4].map((count) => (
              <button
                key={count}
                type="button"
                className="debate-btn"
                aria-pressed={config.teamCount === count}
                onClick={() => update({ teamCount: count })}
                style={{
                  flex: "1 1 70px",
                  padding: "9px 10px",
                  minHeight: 40,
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
                border: `1px solid ${PALETTE.ochreBorder}`,
                borderRadius: 12,
                padding: "8px 10px",
              }}
            >
              {competing.length === 0
                ? "Waiting for competing debaters to join the room."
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
                  <input
                    className="debate-input"
                    aria-label={`Team ${index + 1} name`}
                    value={teamNameValue(index, team.preset.name)}
                    maxLength={28}
                    onChange={(e) => setTeamNameDraft(index, e.target.value)}
                    onBlur={() => commitTeamName(index)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitTeamName(index);
                        e.currentTarget.blur();
                      }
                    }}
                    style={{ background: PALETTE.card }}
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
                            className="debate-btn"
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
      ) : null;

  const rulesCard = (
      <Card>
        <SectionTitle hint="Timers keep the room moving; silent speakers can be cut off by the GM.">
          Debate Rules
        </SectionTitle>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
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
              <RotateCcw size={15} color={PALETTE.cobalt} />
              Rounds
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${roundOptions.length}, minmax(0, 1fr))`,
                gap: 8,
              }}
            >
              {roundOptions.map((count) => (
                <button
                  key={count}
                  type="button"
                  className="debate-btn"
                  aria-pressed={config.roundCount === count}
                  aria-label={`${count} ${count === 1 ? "round" : "rounds"}`}
                  onClick={() => update({ roundCount: count })}
                  style={{
                    minHeight: 44,
                    padding: "9px 4px",
                    fontSize: 14,
                    background: config.roundCount === count ? PALETTE.cobalt : PALETTE.card,
                    color: config.roundCount === count ? "#FFFFFF" : PALETTE.espresso,
                    border: `1px solid ${
                      config.roundCount === count ? PALETTE.cobalt : PALETTE.borderStrong
                    }`,
                  }}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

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
              <Mic size={15} color={PALETTE.cobalt} />
              Speaking Timer
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {speakOptions.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  className="debate-btn"
                  aria-pressed={config.speakDurationSec === seconds}
                  onClick={() => update({ speakDurationSec: seconds })}
                  style={{
                    flex: "1 1 70px",
                    padding: "9px 12px",
                    minHeight: 40,
                    fontSize: 13,
                    background: config.speakDurationSec === seconds ? PALETTE.cobalt : PALETTE.card,
                    color: config.speakDurationSec === seconds ? "#FFFFFF" : PALETTE.espresso,
                    border: `1px solid ${
                      config.speakDurationSec === seconds ? PALETTE.cobalt : PALETTE.borderStrong
                    }`,
                  }}
                >
                  {seconds === 0 ? "Off" : `${seconds}s`}
                </button>
              ))}
            </div>
            {config.speakDurationSec === 0 ? (
              <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted, marginTop: 6 }}>
                Untimed — the speaker or a GM taps “Done” to open voting.
              </div>
            ) : null}
          </div>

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
              <Gavel size={15} color={PALETTE.cobalt} />
              Judging Timer
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {judgeOptions.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  className="debate-btn"
                  aria-pressed={config.judgeDurationSec === seconds}
                  onClick={() => update({ judgeDurationSec: seconds })}
                  style={{
                    flex: "1 1 70px",
                    padding: "9px 12px",
                    minHeight: 40,
                    fontSize: 13,
                    background: config.judgeDurationSec === seconds ? PALETTE.cobalt : PALETTE.card,
                    color: config.judgeDurationSec === seconds ? "#FFFFFF" : PALETTE.espresso,
                    border: `1px solid ${
                      config.judgeDurationSec === seconds ? PALETTE.cobalt : PALETTE.borderStrong
                    }`,
                  }}
                >
                  {seconds}s
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <ToggleRow
              title="Auto-start when everyone picks a side"
              description="Last side to lock in kicks off the speeches automatically."
              checked={config.autoAdvanceOnAllStances}
              onChange={(next) => update({ autoAdvanceOnAllStances: next })}
              accent={PALETTE.cobalt}
            />
            <ToggleRow
              title="Auto-reveal when everyone votes"
              description="Verdict stamps down as soon as the last eligible voter judges."
              checked={config.autoAdvanceOnAllJudged}
              onChange={(next) => update({ autoAdvanceOnAllJudged: next })}
              accent={PALETTE.sage}
            />
          </div>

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
              <Timer size={15} color={PALETTE.cobalt} />
              Motion Difficulty
            </div>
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
                  accent={option.value === "hard" ? PALETTE.terracotta : PALETTE.cobalt}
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
      title: "Motion Decks & Editions",
      subtitle: "Pick hot-take decks for the topic shuffle.",
      content: decksCard,
    },
    {
      id: "teams",
      shortLabel: "Teams",
      title: "Play Mode & Teams",
      subtitle: "Debate solo or rotate speakers on teams.",
      content: (
        <>
          {modeCard}
          {teamsCard}
        </>
      ),
    },
    {
      id: "rules",
      shortLabel: "Rules",
      title: "Debate Rules & Timers",
      subtitle: "Tune rounds, speaking & judging timers, difficulty, and auto-advance.",
      content: rulesCard,
    },
  ];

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
      <Clock size={16} color={PALETTE.cobalt} />
      <span>
        {config.roundCount} {config.roundCount === 1 ? "round" : "rounds"} · {totalSpeeches}{" "}
        {totalSpeeches === 1 ? "speech" : "speeches"} · about {estimatedMinutes}{" "}
        {estimatedMinutes === 1 ? "minute" : "minutes"} of hot takes
      </span>
    </div>
  );

  return (
    <div
      className="debate-scope"
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <DebateStyles />
      <SetupWizard
        accentColor={PALETTE.cobalt}
        steps={steps}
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
