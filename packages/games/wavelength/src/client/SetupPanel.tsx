import type { ParticipantPublic, RoomTeam, TeamPreset } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import type { GameSetupProps } from "@raucous/game-sdk";
import { SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import {
  Check,
  Clock,
  Gauge,
  Layers,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Users,
  UsersRound,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

import {
  WAVELENGTH_BUILTIN_PACK_IDS,
  WAVELENGTH_DEFAULT_PACK_IDS,
  WAVELENGTH_GAME_ID,
  WAVELENGTH_ROUND_OPTIONS,
  WAVELENGTH_TEAM_COUNT_OPTIONS,
} from "../shared/index.js";
import type { WavelengthConfig } from "../shared/index.js";
import { AvatarBadge, SectionTitle, WavelengthStyles } from "./primitives.js";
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
    id: WAVELENGTH_BUILTIN_PACK_IDS[0],
    title: "Naija Culture & Vibe Check",
    category: "Naija Edition",
    itemCount: 34,
    isBuiltin: true,
  },
  {
    id: WAVELENGTH_BUILTIN_PACK_IDS[1],
    title: "Global Vibes & Hot Takes",
    category: "Global",
    itemCount: 34,
    isBuiltin: true,
  },
  {
    id: WAVELENGTH_BUILTIN_PACK_IDS[2],
    title: "Dating Radar",
    category: "Global",
    itemCount: 32,
    isBuiltin: true,
  },
  {
    id: WAVELENGTH_BUILTIN_PACK_IDS[3],
    title: "Food, Bangers & Pop Culture",
    category: "Naija Edition",
    itemCount: 32,
    isBuiltin: true,
  },
  {
    id: WAVELENGTH_BUILTIN_PACK_IDS[4],
    title: "After Dark",
    category: "After Dark",
    itemCount: 32,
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

function includeNumberOption(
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

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="wl-card"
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
  accent = PALETTE.accent,
  disabled = false,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: string;
  disabled?: boolean;
}) {
  const activeText = accent === PALETTE.ochre ? "var(--g-on-ochre, #FFFFFF)" : "#FFFFFF";
  return (
    <button
      type="button"
      className="wl-btn"
      onClick={onClick}
      aria-pressed={active}
      disabled={disabled}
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

/**
 * Local draft input for a team name: keeps spaces and in-progress edits while
 * typing, then commits the trimmed name on blur or Enter.
 */
function TeamNameInput({
  value,
  ariaLabel,
  disabled,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  disabled?: boolean;
  onCommit: (raw: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    const cleaned = draft.trim();
    if (cleaned.length === 0) {
      setDraft(value);
      return;
    }
    if (cleaned === value) {
      setDraft(value);
      return;
    }
    onCommit(cleaned);
  };

  return (
    <input
      className="wl-input"
      aria-label={ariaLabel}
      value={draft}
      maxLength={28}
      disabled={disabled}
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
  return (
    <div
      role="group"
      aria-label="Team source"
      style={{ display: "flex", gap: 10, flexWrap: "wrap" }}
    >
      <button
        type="button"
        className="wl-btn"
        aria-pressed={usingRoomTeams}
        onClick={() => onChange(true)}
        style={{
          flex: 1,
          padding: "10px 12px",
          fontSize: 13,
          background: usingRoomTeams ? PALETTE.terracottaSoft : PALETTE.card,
          color: PALETTE.espresso,
          border: `1.5px solid ${usingRoomTeams ? PALETTE.accent : PALETTE.borderStrong}`,
        }}
      >
        <UsersRound size={16} color={usingRoomTeams ? PALETTE.accent : PALETTE.muted} />
        Room Teams
      </button>
      <button
        type="button"
        className="wl-btn"
        aria-pressed={!usingRoomTeams}
        onClick={() => onChange(false)}
        style={{
          flex: 1,
          padding: "10px 12px",
          fontSize: 13,
          background: !usingRoomTeams ? PALETTE.terracottaSoft : PALETTE.card,
          color: PALETTE.espresso,
          border: `1.5px solid ${!usingRoomTeams ? PALETTE.accent : PALETTE.borderStrong}`,
        }}
      >
        <SlidersHorizontal size={16} color={!usingRoomTeams ? PALETTE.accent : PALETTE.muted} />
        Game-Specific Teams
      </button>
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
  accent = PALETTE.accent,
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
      className="wl-btn"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        width: "100%",
        textAlign: "left",
        padding: "10px 12px",
        background: checked ? PALETTE.terracottaSoft : PALETTE.cardAlt,
        color: PALETTE.espresso,
        border: `1.5px solid ${checked ? accent : PALETTE.border}`,
        boxShadow: "none",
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
  onBackToLobby,
  onStartGame,
  canStart,
  startHint,
  startLabel,
}: GameSetupProps<WavelengthConfig>) {
  const competing: ParticipantPublic[] = participants.filter(
    (p) => !(p.isGm && p.gmMode === "moderating"),
  );

  const roomTeamsAvailable = roomTeams?.enabled === true;
  const usingRoomTeams = roomTeamsAvailable && config.useRoomTeams !== false;
  const isTeams = config.mode === "teams";

  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;
  const emitConfig = (next: WavelengthConfig) => {
    latestConfigRef.current = next;
    onChange(next);
  };

  // Smart default: follow Room Teams when enabled on an untouched default
  // setup (or when Room Teams flips on later). Explicit solo toggle sets
  // useRoomTeams=false so it is preserved.
  const prevRoomTeamsEnabledRef = useRef(roomTeamsAvailable);
  const smartDefaultInitializedRef = useRef(false);
  useEffect(() => {
    const wasEnabled = prevRoomTeamsEnabledRef.current;
    prevRoomTeamsEnabledRef.current = roomTeamsAvailable;
    if (!isGm) return;
    if (!smartDefaultInitializedRef.current) {
      smartDefaultInitializedRef.current = true;
      if (roomTeamsAvailable) {
        const current = latestConfigRef.current;
        if (current.mode === "solo" && current.useRoomTeams !== false) {
          emitConfig({ ...current, mode: "teams", useRoomTeams: true });
        }
      }
      return;
    }
    if (roomTeamsAvailable && !wasEnabled) {
      const current = latestConfigRef.current;
      emitConfig({ ...current, mode: "teams", useRoomTeams: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomTeamsAvailable, isGm]);

  const wlPacks = packs.filter((p) => p.gameId === WAVELENGTH_GAME_ID);
  const deckOptions =
    wlPacks.length > 0
      ? wlPacks.map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          itemCount: p.itemCount,
          isBuiltin: p.isBuiltin,
        }))
      : BUILTIN_PACK_FALLBACK;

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

  const roundOptions = includeNumberOption(WAVELENGTH_ROUND_OPTIONS, config.totalRounds, 2, 16);
  const clueOptions = includeNumberOption([30, 45, 60, 75], config.clueTimeSec, 15, 90);
  const guessOptions = includeNumberOption([20, 35, 50, 65], config.guessTimeSec, 15, 90);
  const betOptions = includeNumberOption([10, 15, 20, 30, 45], config.betTimeSec, 10, 45);

  const [activeEditionPill, setActiveEditionPill] = useState<string>(
    activeEdition === "All" ? "All" : activeEdition,
  );

  const update = (patch: Partial<WavelengthConfig>) => {
    emitConfig({ ...latestConfigRef.current, ...patch });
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
    setActiveEditionPill(editionName);
    if (editionName === "All") {
      update({ packIds: deckOptions.map((deck) => deck.id) });
      return;
    }
    const edition = editionOptions.find((option) => option.name === editionName);
    if (edition && edition.packIds.length > 0) {
      update({ packIds: [...edition.packIds] });
    }
  };

  const useCurrentEdition = () => {
    if (activeEdition !== "All" && activeEditionOption) {
      update({ packIds: [...activeEditionOption.packIds] });
    } else {
      update({ packIds: deckOptions.map((deck) => deck.id) });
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
    const trimmed = rawValue.trim().slice(0, 28);
    const names = teamDefs.map((team, i) => {
      if (i !== index) return team.name;
      return trimmed.length > 0 ? trimmed : team.preset.name;
    });
    update({ teamNames: names });
  };

  const resetDefaults = () => {
    onChange({
      ...config,
      mode: "solo",
      useRoomTeams: true,
      totalRounds: 6,
      clueTimeSec: 45,
      guessTimeSec: 35,
      betTimeSec: 20,
      enableStealBet: true,
      packIds: [...WAVELENGTH_DEFAULT_PACK_IDS],
      teamCount: 2,
    });
    setActiveEditionPill("All");
  };

  const selectedCardCount = deckOptions
    .filter((pack) => config.packIds.includes(pack.id))
    .reduce((sum, pack) => sum + pack.itemCount, 0);

  const estimatedMinutes = Math.max(
    1,
    Math.round(
      (config.totalRounds * (config.clueTimeSec + config.guessTimeSec + 15)) / 60,
    ),
  );

  const pillOptions = [
    {
      name: "All",
      packIds: deckOptions.map((deck) => deck.id),
      itemCount: deckOptions.reduce((sum, deck) => sum + deck.itemCount, 0),
    },
    ...editionOptions,
  ];
  const resolvedPill =
    pillOptions.find((edition) => edition.name === activeEditionPill)?.name ?? "All";

  const modeCard = (
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Users size={18} color={PALETTE.accent} />
          <SectionTitle hint="Solo scores every guesser (and the Psychic) individually. Teams give each squad one shared needle.">
            Play Mode
          </SectionTitle>
        </div>
        <div role="group" aria-label="Play mode" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <SegmentedButton
            active={config.mode === "solo"}
            onClick={() => update({ mode: "solo", useRoomTeams: false })}
          >
            <Users size={15} /> Solo Psychics
          </SegmentedButton>
          <SegmentedButton
            active={config.mode === "teams"}
            onClick={() =>
              update({ mode: "teams", ...(roomTeamsAvailable ? { useRoomTeams: true } : {}) })
            }
            accent={PALETTE.cobalt}
          >
            <UsersRound size={15} /> Team Showdown
          </SegmentedButton>
        </div>
      </Card>
  );

  const packsCard = (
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
            <Layers size={18} color={PALETTE.accent} />
            <SectionTitle hint="Tap packs to mix editions. At least one stays selected.">
              Spectrum Packs
            </SectionTitle>
          </div>
          {onOpenPackEditor ? (
            <button
              type="button"
              className="wl-btn wl-btn-ghost"
              onClick={() => onOpenPackEditor(WAVELENGTH_GAME_ID)}
              style={{ padding: "8px 12px", fontSize: 12, minHeight: 40, flexShrink: 0, whiteSpace: "nowrap" }}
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
          <button
            type="button"
            className="wl-btn wl-btn-ghost"
            onClick={useCurrentEdition}
            style={{ padding: "6px 10px", fontSize: 12, minHeight: 40 }}
          >
            <Check size={13} /> {activeEdition === "All" ? "Use all editions" : "Use this edition"}
          </button>
        </div>

        <div
          role="group"
          aria-label="Edition"
          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
        >
          {pillOptions.map((edition) => {
            const active = resolvedPill === edition.name;
            return (
              <button
                key={edition.name}
                type="button"
                className="wl-btn"
                aria-pressed={active}
                onClick={() => selectEdition(edition.name)}
                title={`${edition.packIds.length} ${
                  edition.packIds.length === 1 ? "pack" : "packs"
                } · ${edition.itemCount} spectra`}
                style={{
                  padding: "8px 14px",
                  fontSize: 12,
                  minHeight: 40,
                  borderRadius: 999,
                  background: active ? PALETTE.accent : PALETTE.card,
                  color: active ? "#FFFFFF" : PALETTE.espresso,
                  border: `1px solid ${active ? PALETTE.accent : PALETTE.borderStrong}`,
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
                className="wl-btn"
                style={{
                  textAlign: "left",
                  padding: "12px 12px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "stretch",
                  justifyContent: "flex-start",
                  gap: 4,
                  background: selected ? PALETTE.terracottaSoft : PALETTE.card,
                  color: PALETTE.espresso,
                  border: `1.5px solid ${selected ? PALETTE.accent : PALETTE.border}`,
                  boxShadow: "none",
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
                      border: `2px solid ${selected ? PALETTE.accent : PALETTE.borderStrong}`,
                      background: selected ? PALETTE.accent : "transparent",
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
                  {deck.category} · {deck.itemCount} spectra
                </span>
                {!deck.isBuiltin ? (
                  <span
                    className="wl-chip"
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

        <div
          className="wl-tabular"
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.muted,
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 12,
            padding: "8px 10px",
          }}
        >
          {selectedCardCount} spectra in the shuffle · {config.packIds.length}{" "}
          {config.packIds.length === 1 ? "pack" : "packs"} selected
        </div>
      </Card>
  );

  const teamsCard =
    isTeams ? (
        <Card>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <UsersRound size={18} color={PALETTE.cobalt} />
            <SectionTitle hint="Each round one squad's Psychic gives the clue while teammates share one needle.">
              Teams & Steal Bets
            </SectionTitle>
          </div>

          {roomTeamsAvailable ? (
            <TeamSourceToggle
              usingRoomTeams={usingRoomTeams}
              onChange={(next) => update({ useRoomTeams: next })}
            />
          ) : null}

          {usingRoomTeams ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  fontSize: 12,
                  lineHeight: 1.45,
                  color: PALETTE.muted,
                  background: PALETTE.terracottaSoft,
                  border: `1px solid ${PALETTE.accent}`,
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
                  <Users size={18} color={PALETTE.cobalt} />
                  <SectionTitle hint="Tap a player pill to move them to the next team.">
                    Teams & Roster
                  </SectionTitle>
                </div>
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost"
                  onClick={autoShuffleTeams}
                  style={{
                    padding: "8px 12px",
                    fontSize: 12,
                    minHeight: 40,
                  }}
                >
                  <Shuffle size={14} />
                  Auto-shuffle
                </button>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {WAVELENGTH_TEAM_COUNT_OPTIONS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    className="wl-btn"
                    aria-pressed={config.teamCount === count}
                    onClick={() => update({ teamCount: count })}
                    style={{
                      flex: "1 1 70px",
                      padding: "9px 10px",
                      fontSize: 13,
                      background: config.teamCount === count ? PALETTE.cobalt : PALETTE.card,
                      color: config.teamCount === count ? "#FFFFFF" : PALETTE.espresso,
                      border: `1px solid ${
                        config.teamCount === count ? PALETTE.cobalt : PALETTE.borderStrong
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
                        value={team.name}
                        ariaLabel={`Team ${index + 1} name`}
                        onCommit={(raw) => updateTeamName(index, raw)}
                      />
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {members.length === 0 ? (
                          <span style={{ fontSize: 12, color: PALETTE.muted }}>
                            No players yet
                          </span>
                        ) : (
                          members.map((member) => {
                            const swatch = getAvatarColor(member.avatarColor);
                            return (
                              <button
                                key={member.id}
                                type="button"
                                onClick={() => cycleMemberTeam(member.id)}
                                className="wl-btn"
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
                                  boxShadow: "none",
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

          <ToggleRow
            title="Enable Steal Bets"
            description={
              config.enableStealBet
                ? "After the active squad locks its needle, rivals bet Left or Right — a correct call steals +1 unless the squad hit Bullseye."
                : "Rivals sit out the bet phase. Rounds score straight from the needle."
            }
            checked={config.enableStealBet}
            onChange={(next) => update({ enableStealBet: next })}
            accent={PALETTE.cobalt}
          />
        </Card>
      ) : null;

  const roundsCard = (
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Timer size={18} color={PALETTE.accent} />
          <SectionTitle hint="Every round is one spectrum, one clue, one sweep of the shutter.">
            Rounds & Timers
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
              className="wl-tabular"
              style={{ fontSize: 12, fontWeight: 700, color: PALETTE.espresso }}
            >
              {config.totalRounds} rounds
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {roundOptions.map((count) => (
              <div key={count} style={{ flex: "1 1 56px", minWidth: 56, display: "flex" }}>
                <SegmentedButton
                  active={config.totalRounds === count}
                  onClick={() => update({ totalRounds: count })}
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
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              color: PALETTE.muted,
            }}
          >
            <Clock size={13} /> CLUE TIMER
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {clueOptions.map((seconds) => (
              <div key={seconds} style={{ flex: "1 1 64px", minWidth: 64, display: "flex" }}>
                <SegmentedButton
                  active={config.clueTimeSec === seconds}
                  onClick={() => update({ clueTimeSec: seconds })}
                  accent={PALETTE.ochre}
                >
                  {seconds}s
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
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              color: PALETTE.muted,
            }}
          >
            <Gauge size={13} /> GUESS TIMER
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {guessOptions.map((seconds) => (
              <div key={seconds} style={{ flex: "1 1 64px", minWidth: 64, display: "flex" }}>
                <SegmentedButton
                  active={config.guessTimeSec === seconds}
                  onClick={() => update({ guessTimeSec: seconds })}
                  accent={PALETTE.cobalt}
                >
                  {seconds}s
                </SegmentedButton>
              </div>
            ))}
          </div>
        </div>

        {isTeams ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12,
                fontWeight: 800,
                color: PALETTE.muted,
              }}
            >
              <Clock size={13} /> BET TIMER (STEAL BETS)
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {betOptions.map((seconds) => (
                <div key={seconds} style={{ flex: "1 1 64px", minWidth: 64, display: "flex" }}>
                  <SegmentedButton
                    active={config.betTimeSec === seconds}
                    onClick={() => update({ betTimeSec: seconds })}
                    accent={PALETTE.cobalt}
                  >
                    {seconds}s
                  </SegmentedButton>
                </div>
              ))}
            </div>
          </div>
        ) : null}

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
            lineHeight: 1.45,
          }}
        >
          <Zap size={13} color={PALETTE.ochre} />
          Bullseye +4 · Close +3 · Near +2. Solo Psychics earn synergy up to +3;{" "}
          {isTeams && config.enableStealBet
            ? "rivals can steal +1 with a correct Left/Right bet."
            : "team squads share one needle."}
        </div>
      </Card>
  );

  const steps: SetupWizardStep[] = [
    {
      id: "packs",
      shortLabel: "Packs",
      title: "Spectrum Packs",
      subtitle: "Mix editions and spectrum packs for the dial.",
      content: packsCard,
    },
    {
      id: "teams",
      shortLabel: "Mode",
      title: "Play Mode & Teams",
      subtitle: "Solo psychics or shared team dials.",
      content: (
        <>
          {modeCard}
          {teamsCard}
        </>
      ),
    },
    {
      id: "rules",
      shortLabel: "Timers",
      title: "Rounds & Timers",
      subtitle: "Set total rounds and clue, guess, and bet timers.",
      content: roundsCard,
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
      <Sparkles size={16} color={PALETTE.accent} />
      <span>
        {isTeams ? "Team Showdown" : "Solo Psychics"} · {config.totalRounds} rounds · about{" "}
        {estimatedMinutes} {estimatedMinutes === 1 ? "minute" : "minutes"}
      </span>
    </div>
  );

  const headerAction = isGm ? (
    <button
      type="button"
      className="wl-btn wl-btn-ghost"
      onClick={resetDefaults}
      title="Reset to default settings"
      style={{ padding: "8px 10px", fontSize: 12, minHeight: 40 }}
    >
      <RotateCcw size={13} />
      Reset
    </button>
  ) : undefined;

  return (
    <div className="wl-scope" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <WavelengthStyles />
      <SetupWizard
        accentColor={PALETTE.accent}
        steps={steps}
        summary={summary}
        headerAction={headerAction}
        onBackToLobby={onBackToLobby}
        onStartGame={onStartGame}
        canStart={canStart}
        startHint={startHint}
        startLabel={startLabel}
      />
    </div>
  );
}
