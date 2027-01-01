import type { GameSetupProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg, SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import type { ContentPackMeta, ParticipantPublic, RoomTeam, TeamPreset } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import {
  Check,
  Clock,
  Copy,
  Dices,
  Grid3x3,
  Layers,
  LayoutGrid,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Timer,
  Type,
  User,
  Users,
  UsersRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import {
  WORDSHAKE_GAME_ID,
  WORDSHAKE_PACK_FOOD_FEAST,
  WORDSHAKE_PACK_NAIJA_VIBES,
  WORDSHAKE_PACK_POP_PARTY,
  WORDSHAKE_PACK_WORLD_TRAVEL,
  WORDSHAKE_THEME_BONUS,
  type WordShakeConfig,
  type WordShakeGridSize,
  type WordShakeMinLength,
  type WordShakeRoundSeconds,
} from "../shared/index.js";
import { ensureWordShakeTheme, PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Fallback pack catalog (metadata only — never bundles words)                */
/* -------------------------------------------------------------------------- */

const FALLBACK_PACKS: ContentPackMeta[] = [
  {
    id: WORDSHAKE_PACK_NAIJA_VIBES,
    gameId: WORDSHAKE_GAME_ID,
    title: "Naija Vibes",
    description: "Pidgin favourites, Afrobeats, food, and everyday Naija culture woven into bonus words.",
    category: "Nigerian Edition",
    isBuiltin: true,
    itemCount: 48,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: WORDSHAKE_PACK_FOOD_FEAST,
    gameId: WORDSHAKE_GAME_ID,
    title: "Food Feast",
    description: "Kitchen classics, street snacks and sweet-tooth words worth extra bonus points.",
    category: "Global Themes",
    isBuiltin: true,
    itemCount: 46,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: WORDSHAKE_PACK_POP_PARTY,
    gameId: WORDSHAKE_GAME_ID,
    title: "Pop Party",
    description: "Party words, screen favourites and after-dark fun for loud tables.",
    category: "Global Themes",
    isBuiltin: true,
    itemCount: 46,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: WORDSHAKE_PACK_WORLD_TRAVEL,
    gameId: WORDSHAKE_GAME_ID,
    title: "World Travel",
    description: "Passports, cities, landmarks and far-flung adventures to spot on the grid.",
    category: "Global Themes",
    isBuiltin: true,
    itemCount: 48,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
];

const GRID_OPTIONS: readonly WordShakeGridSize[] = [4, 3];
const MIN_LENGTH_OPTIONS: readonly WordShakeMinLength[] = [3, 4];
const ROUND_COUNT_OPTIONS = [1, 2, 3, 4, 5] as const;
const ROUND_SECONDS_OPTIONS: readonly WordShakeRoundSeconds[] = [60, 90, 120, 180];

/* -------------------------------------------------------------------------- */
/* Small presentational pieces                                                */
/* -------------------------------------------------------------------------- */

const cardStyle: CSSProperties = {
  padding: 16,
  display: "flex",
  flexDirection: "column",
  gap: 13,
  minWidth: 0,
};

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="wsh-card" style={{ ...cardStyle, ...style }}>
      {children}
    </div>
  );
}

function SectionTitle({
  icon,
  title,
  hint,
  tone = PALETTE.accent,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
      <span
        aria-hidden="true"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 32,
          height: 32,
          borderRadius: 10,
          background: PALETTE.accentSoft,
          color: tone,
          flexShrink: 0,
        }}
      >
        {icon}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="wsh-wrap"
          style={{ fontWeight: 800, fontSize: 15, color: PALETTE.ink, lineHeight: 1.2 }}
        >
          {title}
        </div>
        {hint ? (
          <div
            className="wsh-wrap"
            style={{ fontSize: 12.5, color: PALETTE.muted, lineHeight: 1.35, marginTop: 2 }}
          >
            {hint}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ChoiceCard({
  active,
  disabled,
  onClick,
  icon: Icon,
  title,
  badge,
  detail,
  ariaLabel,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: LucideIcon;
  title: string;
  badge?: string;
  detail: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      className="wsh-btn"
      disabled={disabled}
      aria-pressed={active}
      aria-label={ariaLabel ?? title}
      onClick={onClick}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 44,
        textAlign: "left",
        justifyContent: "flex-start",
        alignItems: "stretch",
        flexDirection: "column",
        gap: 4,
        padding: 13,
        borderRadius: 16,
        border: `1.5px solid ${active ? PALETTE.accent : PALETTE.border}`,
        background: active ? PALETTE.accentSoft : PALETTE.cardAlt,
        color: PALETTE.ink,
        boxShadow: active ? `0 4px 0 ${PALETTE.accentBorder}` : "0 2px 0 rgba(31,26,23,0.05)",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
        <Icon size={18} color={active ? PALETTE.accent : PALETTE.muted} style={{ flexShrink: 0 }} />
        <span
          style={{
            flex: 1,
            minWidth: 0,
            fontWeight: 800,
            fontSize: 14.5,
            lineHeight: 1.2,
            overflowWrap: "break-word",
            wordBreak: "normal",
          }}
        >
          {title}
        </span>
      </span>
      {badge ? (
        <span
          className="wsh-chip wsh-tabular"
          style={{
            alignSelf: "flex-start",
            flexShrink: 0,
            whiteSpace: "nowrap",
            padding: "2px 8px",
            fontSize: 10.5,
            fontWeight: 800,
            background: active ? PALETTE.accent : PALETTE.card,
            color: active ? "#FFFFFF" : PALETTE.muted,
            border: `1px solid ${active ? PALETTE.accent : PALETTE.border}`,
          }}
        >
          {badge}
        </span>
      ) : null}
      <span
        className="wsh-wrap"
        style={{ fontSize: 12, color: PALETTE.muted, lineHeight: 1.35, fontWeight: 600 }}
      >
        {detail}
      </span>
    </button>
  );
}

function NumberPills<T extends number>({
  options,
  value,
  disabled,
  onSelect,
  format,
  ariaLabel,
}: {
  options: readonly T[];
  value: T;
  disabled?: boolean;
  onSelect: (next: T) => void;
  format: (value: T) => string;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
    >
      {options.map((option) => {
        const active = option === value;
        return (
          <button
            key={option}
            type="button"
            className="wsh-btn wsh-tabular"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onSelect(option)}
            style={{
              flex: "1 1 56px",
              minHeight: 44,
              padding: "8px 10px",
              fontSize: 14,
              fontWeight: 800,
              borderRadius: 12,
              background: active ? PALETTE.accentSoft : PALETTE.card,
              color: PALETTE.ink,
              border: `1.5px solid ${active ? PALETTE.accent : PALETTE.borderStrong}`,
              boxShadow: active
                ? `inset 0 0 0 1px ${PALETTE.accentBorder}`
                : "0 3px 0 rgba(31, 26, 23, 0.08)",
            }}
          >
            {format(option)}
          </button>
        );
      })}
    </div>
  );
}

function AvatarBadge({
  colorId,
  iconId,
  size = 24,
}: {
  colorId: string;
  iconId: string;
  size?: number;
}) {
  const swatch = getAvatarColor(colorId);
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: swatch.hex,
        border: `1.5px solid ${swatch.softHex}`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: "100%",
          height: "100%",
          borderRadius: "50%",
          overflow: "hidden",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <OperativeAvatarSvg id={iconId} />
      </span>
    </span>
  );
}

function optionGridStyle(): CSSProperties {
  return {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 158px), 1fr))",
    gap: 10,
  };
}

/* -------------------------------------------------------------------------- */
/* Team helpers                                                               */
/* -------------------------------------------------------------------------- */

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
      className="wsh-input"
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
      style={{ background: PALETTE.card, minHeight: 42 }}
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
        className="wsh-wrap"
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
              gap: 8,
              minWidth: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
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
              <span className="wsh-wrap" style={{ fontSize: 14, fontWeight: 800 }}>
                {team.name}
              </span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {members.length === 0 ? (
                <span style={{ fontSize: 12, color: PALETTE.muted }}>No players yet</span>
              ) : (
                members.map((member) => (
                  <span
                    key={member.id}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 10px 4px 5px",
                      borderRadius: 999,
                      background: PALETTE.card,
                      border: `1.5px solid ${PALETTE.border}`,
                      fontSize: 12,
                      fontWeight: 700,
                      minWidth: 0,
                    }}
                  >
                    <AvatarBadge colorId={member.avatarColor} iconId={member.avatarIcon} size={22} />
                    <span className="wsh-wrap">{member.nickname}</span>
                  </span>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TeamSourceToggle({
  usingRoomTeams,
  disabled,
  onChange,
}: {
  usingRoomTeams: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  const buttonStyle = (active: boolean): CSSProperties => ({
    flex: 1,
    minHeight: 44,
    padding: "10px 12px",
    fontSize: 13,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 12,
    fontFamily: "inherit",
    fontWeight: 800,
    background: active ? PALETTE.accentSoft : PALETTE.card,
    color: PALETTE.ink,
    border: `1.5px solid ${active ? PALETTE.accent : PALETTE.borderStrong}`,
    boxShadow: "none",
  });
  return (
    <div role="group" aria-label="Team source" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      <button
        type="button"
        className="wsh-btn"
        disabled={disabled}
        aria-pressed={usingRoomTeams}
        onClick={() => onChange(true)}
        style={buttonStyle(usingRoomTeams)}
      >
        <Users size={16} /> Room Teams
      </button>
      <button
        type="button"
        className="wsh-btn"
        disabled={disabled}
        aria-pressed={!usingRoomTeams}
        onClick={() => onChange(false)}
        style={buttonStyle(!usingRoomTeams)}
      >
        <SlidersHorizontal size={16} /> Game-Specific Teams
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Setup Panel                                                                */
/* -------------------------------------------------------------------------- */

export function WordShakeSetupPanel({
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
}: GameSetupProps<WordShakeConfig>) {
  const [activeCategory, setActiveCategory] = useState<string>("All");

  useEffect(() => {
    ensureWordShakeTheme();
  }, []);

  // Track the newest config so two clicks in the same tick merge both patches.
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  const emitConfig = (next: WordShakeConfig) => {
    latestConfigRef.current = next;
    onChange(next);
  };

  const update = (patch: Partial<WordShakeConfig>) => {
    emitConfig({ ...latestConfigRef.current, ...patch });
  };

  const packIds = Array.isArray(config.packIds) ? config.packIds : [];
  const bonusEnabled = packIds.length > 0;
  const roomTeamsAvailable = roomTeams?.enabled === true;
  const usingRoomTeams = roomTeamsAvailable && config.useRoomTeams !== false;
  const competing = participants.filter((p) => !(p.isGm && p.gmMode === "moderating"));

  // Smart default: follow Room Teams when enabled on mount (untouched default)
  // or when Room Teams flips on later. Explicit Individuals marks useRoomTeams=false.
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

  /* ---------------------------- Teams config ---------------------------- */

  const maxTeams = Math.max(1, Math.min(TEAM_PRESETS.length, Math.max(1, competing.length)));
  const configuredTeamCount = Math.max(2, Math.min(4, config.teamCount ?? 2));
  const effectiveTeamCount = Math.max(1, Math.min(configuredTeamCount, maxTeams));
  const teamDefs = TEAM_PRESETS.slice(0, configuredTeamCount).map((preset: TeamPreset, index) => ({
    preset,
    id: preset.id,
    name: config.teamNames?.[index]?.trim() || preset.name,
    hex: preset.hex,
    colorId: preset.colorId,
  }));
  const activeTeamIds = teamDefs.slice(0, effectiveTeamCount).map((t) => t.id);
  const resolvedAssignments = resolveAssignments(
    competing.map((p) => p.id),
    activeTeamIds.length > 0 ? activeTeamIds : teamDefs.map((t) => t.id),
    config.teamAssignments,
  );

  const setPlayMode = (mode: WordShakeConfig["mode"]) => {
    if (mode === "solo") {
      update({ mode: "solo", useRoomTeams: false });
    } else {
      update({ mode: "teams", ...(roomTeamsAvailable ? { useRoomTeams: true } : {}) });
    }
  };

  const cycleMemberTeam = (participantId: string) => {
    const liveIds = teamDefs.slice(0, effectiveTeamCount).map((t) => t.id);
    if (liveIds.length <= 1) return;
    const liveAssignments = resolveAssignments(
      competing.map((p) => p.id),
      liveIds,
      latestConfigRef.current.teamAssignments,
    );
    const current = liveAssignments[participantId];
    const currentIndex = current ? liveIds.indexOf(current) : -1;
    const nextId = liveIds[(currentIndex + 1) % liveIds.length];
    if (!nextId) return;
    update({ teamAssignments: { ...liveAssignments, [participantId]: nextId } });
  };

  const autoShuffleTeams = () => {
    const liveIds = teamDefs.slice(0, effectiveTeamCount).map((t) => t.id);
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
      const teamId = liveIds[index % liveIds.length];
      if (teamId) nextMap[id] = teamId;
    });
    update({ teamAssignments: nextMap });
  };

  const updateTeamName = (index: number, rawValue: string) => {
    const trimmed = rawValue.trim().slice(0, 28);
    const liveNames = latestConfigRef.current.teamNames ?? [];
    const names = teamDefs.map((team, i) => {
      if (i !== index) return liveNames[i]?.trim() || team.preset.name;
      return trimmed.length > 0 ? trimmed : team.preset.name;
    });
    update({ teamNames: names });
  };

  /* ---------------------------- Pack catalog ---------------------------- */

  const catalog =
    packs.length > 0
      ? packs.filter((pack) => pack.gameId === WORDSHAKE_GAME_ID || pack.isBuiltin)
      : FALLBACK_PACKS;
  const visiblePacks = catalog.length > 0 ? catalog : packs.length > 0 ? packs : FALLBACK_PACKS;

  const categoryOf = (pack: ContentPackMeta): string =>
    (pack.category ?? "").trim().length > 0 ? pack.category.trim() : "General";

  const categoryNames = [...new Set(visiblePacks.map(categoryOf))];
  const pillOptions = ["All", ...categoryNames];
  const resolvedCategory = pillOptions.includes(activeCategory) ? activeCategory : "All";
  const filteredPacks =
    resolvedCategory === "All"
      ? visiblePacks
      : visiblePacks.filter((pack) => categoryOf(pack) === resolvedCategory);

  const defaultBonusPackIds = (() => {
    const builtin = visiblePacks.filter((pack) => pack.isBuiltin).map((pack) => pack.id);
    const source = builtin.length > 0 ? builtin : visiblePacks.map((pack) => pack.id);
    return source.slice(0, 10);
  })();

  const enableBonusPacks = () => {
    if (!isGm) return;
    const current = latestConfigRef.current;
    const currentIds = Array.isArray(current.packIds) ? current.packIds : [];
    if (currentIds.length > 0) return;
    update({ packIds: defaultBonusPackIds });
  };

  const disableBonusPacks = () => {
    if (!isGm) return;
    update({ packIds: [] });
  };

  const togglePack = (packId: string) => {
    if (!isGm) return;
    const current = latestConfigRef.current;
    const currentIds = Array.isArray(current.packIds) ? current.packIds : [];
    const next = currentIds.includes(packId)
      ? currentIds.filter((id) => id !== packId)
      : [...currentIds, packId].slice(0, 10);
    update({ packIds: next });
  };

  const resetDefaults = () => {
    if (!isGm) return;
    emitConfig({
      ...latestConfigRef.current,
      gridSize: 4,
      minWordLength: 3,
      scoringMode: "unique_only",
      roundCount: 3,
      roundSeconds: 90,
      packIds: [],
      mode: roomTeamsAvailable ? "teams" : "solo",
      useRoomTeams: true,
      teamCount: 2,
      teamNames: [],
      teamAssignments: {},
    });
    setActiveCategory("All");
  };

  /* ------------------------------- Steps -------------------------------- */

  const rulesCard = (
    <>
      <Card>
        <SectionTitle
          icon={<LayoutGrid size={17} />}
          title="Grid Size"
          hint="Classic 4×4 uses all 16 letter dice. Sprint 3×3 is tighter and faster."
        />
        <div style={optionGridStyle()}>
          <ChoiceCard
            active={config.gridSize === 4}
            disabled={!isGm}
            onClick={() => update({ gridSize: 4 })}
            icon={LayoutGrid}
            title="4×4 Classic"
            badge="16 dice"
            detail="The classic 16-die board — plenty of routes for long words."
          />
          <ChoiceCard
            active={config.gridSize === 3}
            disabled={!isGm}
            onClick={() => update({ gridSize: 3 })}
            icon={Grid3x3}
            title="3×3 Sprint"
            badge="9 dice"
            detail="Hand-sized quick board for fast rounds and young players."
          />
        </div>
      </Card>

      <Card>
        <SectionTitle
          icon={<Copy size={17} />}
          title="Duplicate Words"
          hint="Do shared finds cancel out, or does everyone keep full marks?"
        />
        <div style={optionGridStyle()}>
          <ChoiceCard
            active={config.scoringMode === "unique_only"}
            disabled={!isGm}
            onClick={() => update({ scoringMode: "unique_only" })}
            icon={Sparkles}
            title="Unique Only"
            badge="Duplicates cancel"
            detail="Only words nobody else found keep their points. Ties collide to 0."
          />
          <ChoiceCard
            active={config.scoringMode === "keep_all"}
            disabled={!isGm}
            onClick={() => update({ scoringMode: "keep_all" })}
            icon={Users}
            title="Keep All Words"
            badge="Full marks"
            detail="Every valid word keeps its full score, even when friends find it too."
          />
        </div>
        <div
          className="wsh-wrap"
          style={{
            fontSize: 12,
            lineHeight: 1.45,
            fontWeight: 600,
            color: PALETTE.muted,
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 12,
            padding: "8px 10px",
          }}
        >
          {config.scoringMode === "unique_only"
            ? "Unique Only (Duplicates Cancel): if two or more players trace the same word, it is struck out at reveal and scores 0 for everyone."
            : "Keep All Words (Full Marks): everyone scores every valid word they trace — no cancel-outs at reveal."}
        </div>
      </Card>

      <Card>
        <SectionTitle
          icon={<Type size={17} />}
          title="Minimum Word Length"
          hint="Shortest word that can be submitted."
        />
        <NumberPills<WordShakeMinLength>
          options={MIN_LENGTH_OPTIONS}
          value={config.minWordLength}
          disabled={!isGm}
          onSelect={(minWordLength) => update({ minWordLength })}
          format={(n) => `${n}+ Letters`}
          ariaLabel="Minimum word length"
        />
      </Card>

      <Card>
        <SectionTitle
          icon={<Timer size={17} />}
          title="Rounds & Timer"
          hint="Each round shakes a fresh board. Pick how many rounds and how long each lasts."
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              <Layers size={13} /> Rounds
            </span>
            <span
              className="wsh-tabular"
              style={{ fontSize: 12, fontWeight: 800, color: PALETTE.ink }}
            >
              {config.roundCount} {config.roundCount === 1 ? "round" : "rounds"}
            </span>
          </div>
          <NumberPills<number>
            options={ROUND_COUNT_OPTIONS}
            value={config.roundCount}
            disabled={!isGm}
            onSelect={(roundCount) => update({ roundCount })}
            format={(n) => String(n)}
            ariaLabel="Round count"
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Clock size={13} color={PALETTE.muted} />
            <span
              style={{
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              Round Timer
            </span>
          </div>
          <NumberPills<WordShakeRoundSeconds>
            options={ROUND_SECONDS_OPTIONS}
            value={config.roundSeconds}
            disabled={!isGm}
            onSelect={(roundSeconds) => update({ roundSeconds })}
            format={(seconds) => `${seconds}s`}
            ariaLabel="Round timer"
          />
        </div>
      </Card>
    </>
  );

  const packsCard = (
    <Card>
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
          minWidth: 0,
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <SectionTitle
            icon={<Dices size={17} />}
            title="Bonus Packs (Optional)"
            hint="Classic Pure Dice is the default. Add theme packs to weave bonus words onto each grid."
          />
        </div>
        {onOpenPackEditor ? (
          <button
            type="button"
            className="wsh-btn wsh-btn-ghost"
            onClick={() => onOpenPackEditor(WORDSHAKE_GAME_ID)}
            style={{
              padding: "8px 12px",
              fontSize: 12,
              minHeight: 40,
              flexShrink: 0,
              whiteSpace: "nowrap",
            }}
          >
            <Layers size={14} /> Pack Workshop
          </button>
        ) : null}
      </div>

      <div style={optionGridStyle()}>
        <ChoiceCard
          active={!bonusEnabled}
          disabled={!isGm}
          onClick={disableBonusPacks}
          icon={Dices}
          title="Classic Pure Dice"
          badge="Default"
          detail="Pure shaken letter dice — no theme words added."
        />
        <ChoiceCard
          active={bonusEnabled}
          disabled={!isGm}
          onClick={enableBonusPacks}
          icon={Sparkles}
          title="Add Bonus Theme Packs"
          badge={`+${WORDSHAKE_THEME_BONUS} pts`}
          detail={`Each themed word woven onto the board is worth +${WORDSHAKE_THEME_BONUS} bonus pts.`}
        />
      </div>

      {bonusEnabled ? (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              Category
            </div>
            <div
              role="group"
              aria-label="Pack category"
              style={{ display: "flex", gap: 8, flexWrap: "wrap", minWidth: 0 }}
            >
              {pillOptions.map((name) => {
                const active = resolvedCategory === name;
                return (
                  <button
                    key={name}
                    type="button"
                    className="wsh-btn wsh-wrap"
                    aria-pressed={active}
                    onClick={() => setActiveCategory(name)}
                    style={{
                      padding: "8px 13px",
                      minHeight: 40,
                      fontSize: 12,
                      fontWeight: 800,
                      borderRadius: 999,
                      background: active ? PALETTE.accent : PALETTE.card,
                      color: active ? "#FFFFFF" : PALETTE.ink,
                      border: `1px solid ${active ? PALETTE.accent : PALETTE.borderStrong}`,
                      boxShadow: "none",
                    }}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 170px), 1fr))",
              gap: 10,
              minWidth: 0,
            }}
          >
            {filteredPacks.map((pack) => {
              const selected = packIds.includes(pack.id);
              return (
                <button
                  key={pack.id}
                  type="button"
                  className="wsh-btn"
                  disabled={!isGm}
                  aria-pressed={selected}
                  onClick={() => togglePack(pack.id)}
                  style={{
                    textAlign: "left",
                    padding: "12px 12px",
                    minHeight: 44,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "stretch",
                    justifyContent: "flex-start",
                    gap: 4,
                    background: selected ? PALETTE.accentSoft : PALETTE.card,
                    color: PALETTE.ink,
                    border: `1.5px solid ${selected ? PALETTE.accent : PALETTE.border}`,
                    boxShadow: "none",
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                      gap: 6,
                      minWidth: 0,
                    }}
                  >
                    <span className="wsh-wrap" style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.2 }}>
                      {pack.title}
                    </span>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 6,
                        border: `2px solid ${selected ? PALETTE.accent : PALETTE.borderStrong}`,
                        background: selected ? PALETTE.accent : "transparent",
                        color: "#FFFFFF",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        marginTop: 1,
                      }}
                    >
                      {selected ? <Check size={12} strokeWidth={3} /> : null}
                    </span>
                  </div>
                  <span
                    className="wsh-wrap wsh-tabular"
                    style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted }}
                  >
                    {categoryOf(pack)} · {pack.itemCount} words
                  </span>
                  {!pack.isBuiltin ? (
                    <span
                      className="wsh-chip"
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
            className="wsh-wrap wsh-tabular"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 12,
              padding: "8px 10px",
              lineHeight: 1.45,
            }}
          >
            <Star size={12} style={{ verticalAlign: "-1px", marginRight: 5 }} />
            {packIds.length} {packIds.length === 1 ? "pack" : "packs"} selected · +
            {WORDSHAKE_THEME_BONUS} pts per theme word on the board
          </div>
        </>
      ) : (
        <div
          className="wsh-wrap"
          style={{
            fontSize: 12,
            lineHeight: 1.45,
            fontWeight: 600,
            color: PALETTE.muted,
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 12,
            padding: "8px 10px",
          }}
        >
          Classic Pure Dice is on — every board is built purely from the standard letter dice. Switch
          to Add Bonus Theme Packs to weave themed bonus words worth +{WORDSHAKE_THEME_BONUS} pts
          each.
        </div>
      )}
    </Card>
  );

  const teamsEditor =
    config.mode === "teams" ? (
      <Card>
        <SectionTitle
          icon={<UsersRound size={17} />}
          title="Teams"
          hint="Squad word lists pool together. In Unique Only mode, rival squads finding the same word cancel it out."
        />

        {roomTeamsAvailable ? (
          <TeamSourceToggle
            usingRoomTeams={usingRoomTeams}
            disabled={!isGm}
            onChange={(next) => update({ useRoomTeams: next })}
          />
        ) : null}

        {usingRoomTeams ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              className="wsh-wrap"
              style={{
                fontSize: 12,
                lineHeight: 1.45,
                color: PALETTE.muted,
                background: PALETTE.cobaltSoft,
                border: `1px solid ${PALETTE.cobaltBorder}`,
                borderRadius: 12,
                padding: "8px 10px",
              }}
            >
              Synced with Room-Wide Teams. Edit teams in the Room Lobby, or switch to Game-Specific
              Teams to customize just this game.
            </div>
            <RoomTeamsPreview teams={roomTeams?.teams ?? []} participants={participants} />
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", flex: 1, minWidth: 0 }}>
                {[2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    className="wsh-btn"
                    disabled={!isGm}
                    aria-pressed={configuredTeamCount === count}
                    onClick={() => update({ teamCount: count })}
                    style={{
                      flex: "1 1 70px",
                      minHeight: 44,
                      padding: "9px 10px",
                      borderRadius: 12,
                      fontWeight: 800,
                      fontSize: 13,
                      background: configuredTeamCount === count ? PALETTE.accentSoft : PALETTE.card,
                      color: PALETTE.ink,
                      border: `1.5px solid ${
                        configuredTeamCount === count ? PALETTE.accent : PALETTE.borderStrong
                      }`,
                      boxShadow: "none",
                    }}
                  >
                    {count} Teams
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="wsh-btn wsh-btn-ghost"
                disabled={!isGm}
                onClick={autoShuffleTeams}
                style={{ padding: "8px 12px", fontSize: 12, minHeight: 44 }}
              >
                <Shuffle size={14} /> Auto-shuffle
              </button>
            </div>

            {competing.length < 2 ? (
              <div
                className="wsh-wrap"
                style={{
                  fontSize: 12.5,
                  color: PALETTE.ink,
                  background: PALETTE.ochreSoft,
                  border: `1px solid ${PALETTE.ochreBorder}`,
                  borderRadius: 12,
                  padding: "8px 10px",
                  lineHeight: 1.45,
                }}
              >
                {competing.length === 0
                  ? "Waiting for competing players to join — solo squads can still play, and late joiners fill the smallest squad."
                  : "Only 1 competing player so far — teams work best with 2 or more, but you can still start."}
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
                const members = competing.filter((p) => resolvedAssignments[p.id] === team.id);
                const active = activeTeamIds.includes(team.id);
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
                      opacity: active ? 1 : 0.5,
                      minWidth: 0,
                    }}
                  >
                    <TeamNameInput
                      value={team.name}
                      ariaLabel={`Word Shake team ${index + 1} name`}
                      disabled={!isGm}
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
                              className="wsh-btn"
                              disabled={!isGm}
                              onClick={() => cycleMemberTeam(member.id)}
                              title="Tap to move to the next team"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                padding: "4px 10px 4px 5px",
                                minHeight: 40,
                                borderRadius: 999,
                                background: PALETTE.card,
                                color: PALETTE.ink,
                                border: `1.5px solid ${swatch.hex}`,
                                fontSize: 12,
                                fontWeight: 700,
                                boxShadow: "none",
                                maxWidth: "100%",
                              }}
                            >
                              <AvatarBadge
                                colorId={member.avatarColor}
                                iconId={member.avatarIcon}
                                size={22}
                              />
                              <span className="wsh-wrap">{member.nickname}</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>
    ) : null;

  const playersCard = (
    <>
      <Card>
        <SectionTitle
          icon={<Users size={17} />}
          title="Play Mode"
          hint="Individuals race for their own word list. Teams pool words and cancel rival squads' duplicates."
        />
        <div style={optionGridStyle()}>
          <ChoiceCard
            active={config.mode === "solo"}
            disabled={!isGm}
            onClick={() => setPlayMode("solo")}
            icon={User}
            title="Individual"
            detail="Every player builds their own word list and score."
          />
          <ChoiceCard
            active={config.mode === "teams"}
            disabled={!isGm}
            onClick={() => setPlayMode("teams")}
            icon={UsersRound}
            title="Teams"
            detail="Squad members combine their words into one shared list."
          />
        </div>
      </Card>
      {teamsEditor}
    </>
  );

  const steps: SetupWizardStep[] = [
    {
      id: "rules",
      shortLabel: "Rules",
      title: "Rules & Grid",
      subtitle: "Pick the grid, duplicate-word rule, minimum length, rounds and timer.",
      content: rulesCard,
    },
    {
      id: "packs",
      shortLabel: "Packs",
      title: "Bonus Packs (Optional)",
      subtitle: "Play Classic Pure Dice, or weave in theme packs for bonus points.",
      content: packsCard,
    },
    {
      id: "teams",
      shortLabel: "Players",
      title: "Players & Teams",
      subtitle: "Play individually or split the room into squads.",
      content: playersCard,
    },
  ];

  const scoringLabel = config.scoringMode === "unique_only" ? "Unique Only" : "Keep All Words";
  const summary = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexWrap: "wrap",
        gap: 6,
        background: PALETTE.cardAlt,
        border: `1px solid ${PALETTE.border}`,
        borderRadius: 16,
        padding: "10px 12px",
        minWidth: 0,
      }}
    >
      <span
        className="wsh-chip wsh-tabular"
        style={{
          background: PALETTE.accentSoft,
          color: PALETTE.accentStrong,
          border: `1px solid ${PALETTE.accentBorder}`,
        }}
      >
        <LayoutGrid size={12} /> {config.gridSize === 4 ? "4×4 Classic" : "3×3 Sprint"}
      </span>
      <span
        className="wsh-chip wsh-tabular"
        style={{
          background: PALETTE.card,
          color: PALETTE.ink,
          border: `1px solid ${PALETTE.border}`,
        }}
      >
        <Type size={12} /> {config.minWordLength}+ letters
      </span>
      <span
        className="wsh-chip wsh-wrap"
        style={{
          background: PALETTE.card,
          color: PALETTE.ink,
          border: `1px solid ${PALETTE.border}`,
        }}
      >
        <Copy size={12} /> {scoringLabel}
      </span>
      <span
        className="wsh-chip wsh-tabular"
        style={{
          background: PALETTE.card,
          color: PALETTE.ink,
          border: `1px solid ${PALETTE.border}`,
        }}
      >
        <Timer size={12} /> {config.roundCount} × {config.roundSeconds}s
      </span>
      <span
        className="wsh-chip wsh-wrap"
        style={{
          background: PALETTE.card,
          color: PALETTE.ink,
          border: `1px solid ${PALETTE.border}`,
        }}
      >
        {bonusEnabled ? (
          <>
            <Sparkles size={12} /> {packIds.length} bonus {packIds.length === 1 ? "pack" : "packs"}
          </>
        ) : (
          <>
            <Dices size={12} /> Classic Pure Dice
          </>
        )}
      </span>
      <span
        className="wsh-chip"
        style={{
          background: PALETTE.card,
          color: PALETTE.ink,
          border: `1px solid ${PALETTE.border}`,
        }}
      >
        <Users size={12} /> {config.mode === "teams" ? "Teams" : "Individual"}
      </span>
    </div>
  );

  const headerAction = isGm ? (
    <button
      type="button"
      className="wsh-btn wsh-btn-ghost"
      onClick={resetDefaults}
      title="Reset to default settings"
      style={{ padding: "8px 10px", fontSize: 12, minHeight: 40 }}
    >
      <RotateCcw size={13} /> Reset
    </button>
  ) : undefined;

  return (
    <div className="wsh-scope" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SetupWizard
        accentColor="#0F8B6D"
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

export const SetupPanel = WordShakeSetupPanel;
