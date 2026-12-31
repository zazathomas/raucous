import type { GameSetupProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg, SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import type { ContentPackMeta, ParticipantPublic, RoomTeam } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import {
  Check,
  Clock,
  Dices,
  Layers,
  ListChecks,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Target,
  Timer,
  Type,
  User,
  Users,
  UsersRound,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import {
  DOODLEDRIFT_DEFAULT_CONFIG,
  DOODLEDRIFT_DEFAULT_TEAM_NAMES,
  DOODLEDRIFT_GAME_ID,
  type DoodleDriftConfig,
  type DoodleDriftMode,
} from "../shared/index.js";
import { useDoodleDriftTheme } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Static option tables & fallback catalog                                    */
/* -------------------------------------------------------------------------- */

const DRAW_CLOCK_OPTIONS = [20, 25, 30, 40] as const;
const CAPTION_CLOCK_OPTIONS = [10, 14, 18, 24] as const;
const IDENTIFY_CLOCK_OPTIONS = [8, 12, 16, 20] as const;
const PREMIERE_BEAT_OPTIONS = [4, 5, 7, 9] as const;
const TEAM_COUNT_OPTIONS = [2, 3, 4] as const;

type EditionKey = "all" | "nigeria" | "global" | "custom";

const EDITION_PILLS: readonly { key: EditionKey; label: string }[] = [
  { key: "all", label: "All Editions" },
  { key: "nigeria", label: "Nigerian Edition" },
  { key: "global", label: "Global Classics" },
  { key: "custom", label: "Custom" },
];

const FALLBACK_PACKS: ContentPackMeta[] = [
  {
    id: "doodledrift-naija-prompts",
    gameId: DOODLEDRIFT_GAME_ID,
    title: "Naija Sketch Chaos",
    description:
      "30 hilarious Nigerian party scenarios — danfos, jollof, aunties, generators & owambe drama — built to draw fast and drift wildly.",
    category: "Nigerian",
    isBuiltin: true,
    itemCount: 30,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "doodledrift-global-prompts",
    gameId: DOODLEDRIFT_GAME_ID,
    title: "Global Sketch Chaos",
    description:
      "30 universal visual comedy prompts — chaotic animals, absurd jobs & dramatic mishaps anyone can doodle in 25 seconds.",
    category: "Global",
    isBuiltin: true,
    itemCount: 30,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
];

function editionKeyOf(pack: ContentPackMeta): EditionKey {
  const raw = (pack.category ?? "").trim().toLowerCase();
  if (raw.includes("niger") || raw.includes("naija")) return "nigeria";
  if (raw.includes("global") || raw.includes("classic")) return "global";
  return "custom";
}

interface TeamSide {
  id: string;
  label: string;
  defaultName: string;
  hex: string;
  colorId: string;
}

const TEAM_SIDES: readonly TeamSide[] = TEAM_PRESETS.slice(0, 4).map((preset, index) => ({
  id: preset.id,
  label: `Team ${String.fromCharCode(65 + index)}`,
  defaultName:
    DOODLEDRIFT_DEFAULT_TEAM_NAMES[index] ?? preset.name ?? `Team ${index + 1}`,
  hex: preset.hex,
  colorId: preset.colorId,
}));

function includeNumberOption(
  base: readonly number[],
  current: number,
  min: number,
  max: number,
): number[] {
  const clamped = Number.isFinite(current) ? Math.round(current) : (base[0] ?? min);
  if (!base.includes(clamped) && clamped >= min && clamped <= max) {
    return [...base, clamped].sort((a, b) => a - b);
  }
  return [...base];
}

function parseTeamIndexValue(
  raw: string | number | undefined,
  teamCount: number,
): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < teamCount) {
    return raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    const presetIndex = TEAM_SIDES.findIndex((side) => side.id === trimmed);
    if (presetIndex >= 0 && presetIndex < teamCount) return presetIndex;
    const teamMatch = /^team[-_]?(\d+)$/i.exec(trimmed);
    if (teamMatch) {
      const idx = Number(teamMatch[1]) - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < teamCount) return idx;
    }
    const numeric = Number(trimmed);
    if (Number.isInteger(numeric) && numeric >= 0 && numeric < teamCount) return numeric;
  }
  return null;
}

function resolveAssignments(
  competingIds: readonly string[],
  teamIds: readonly string[],
  assignments?: Record<string, string | number>,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  if (teamIds.length === 0) return resolved;
  const counts = new Map<string, number>();
  for (const teamId of teamIds) counts.set(teamId, 0);
  for (const participantId of competingIds) {
    const idx = parseTeamIndexValue(assignments?.[participantId], teamIds.length);
    const targetId = idx !== null ? teamIds[idx] : undefined;
    if (targetId) {
      resolved[participantId] = targetId;
      counts.set(targetId, (counts.get(targetId) ?? 0) + 1);
    }
  }
  for (const participantId of competingIds) {
    if (resolved[participantId]) continue;
    const smallestId = teamIds[0];
    if (!smallestId) continue;
    let bestId = smallestId;
    for (const teamId of teamIds) {
      if ((counts.get(teamId) ?? 0) < (counts.get(bestId) ?? 0)) bestId = teamId;
    }
    resolved[participantId] = bestId;
    counts.set(bestId, (counts.get(bestId) ?? 0) + 1);
  }
  return resolved;
}

/* -------------------------------------------------------------------------- */
/* Presentational primitives                                                  */
/* -------------------------------------------------------------------------- */

const inputLikeFocusReset: CSSProperties = { outlineOffset: 2 };

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="dd-card" style={{ padding: 14, gap: 11, ...style }}>
      {children}
    </div>
  );
}

function SectionTitle({
  icon,
  title,
  hint,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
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
          background: "var(--dd-accent-soft)",
          color: "var(--dd-accent-strong)",
          flexShrink: 0,
        }}
      >
        {icon}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="dd-wrap"
          style={{ fontWeight: 800, fontSize: 15, color: "var(--dd-ink)", lineHeight: 1.2 }}
        >
          {title}
        </div>
        {hint ? (
          <div
            className="dd-wrap"
            style={{
              fontSize: 12.5,
              color: "var(--dd-muted)",
              lineHeight: 1.35,
              marginTop: 2,
            }}
          >
            {hint}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PillButton({
  active,
  disabled,
  onClick,
  children,
  ariaLabel,
  style,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  ariaLabel?: string;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      className="dd-btn dd-tabular"
      disabled={disabled}
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onClick}
      style={{
        flex: "1 1 64px",
        minHeight: 44,
        padding: "8px 10px",
        fontSize: 13.5,
        fontWeight: 800,
        borderRadius: 12,
        background: active ? "var(--dd-accent-soft)" : "var(--dd-card)",
        color: active ? "var(--dd-accent-strong)" : "var(--dd-ink)",
        border: `1.5px solid ${active ? "var(--dd-accent)" : "var(--dd-border-strong)"}`,
        boxShadow: "none",
        ...style,
      }}
    >
      {children}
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
      style={{ display: "flex", gap: 8, flexWrap: "wrap", minWidth: 0 }}
    >
      {options.map((option) => (
        <PillButton
          key={option}
          active={option === value}
          disabled={disabled}
          onClick={() => onSelect(option)}
        >
          {format(option)}
        </PillButton>
      ))}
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
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: LucideIcon;
  title: string;
  badge?: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      className="dd-option-btn"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      style={{
        minHeight: 46,
        flexDirection: "column",
        alignItems: "stretch",
        gap: 5,
        padding: 12,
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
        <Icon
          size={18}
          color={active ? "var(--dd-accent)" : "var(--dd-muted)"}
          style={{ flexShrink: 0 }}
          aria-hidden="true"
        />
        <span
          className="dd-wrap"
          style={{ flex: 1, fontWeight: 800, fontSize: 14.5, lineHeight: 1.2 }}
        >
          {title}
        </span>
      </span>
      {badge ? (
        <span
          className="dd-hud-chip"
          style={{
            alignSelf: "flex-start",
            padding: "2px 8px",
            fontSize: 10.5,
            ...(active
              ? {
                  background: "var(--dd-accent-soft)",
                  color: "var(--dd-accent-strong)",
                }
              : {}),
          }}
        >
          {badge}
        </span>
      ) : null}
      <span
        className="dd-wrap"
        style={{ fontSize: 12, color: "var(--dd-muted)", lineHeight: 1.35, fontWeight: 600 }}
      >
        {detail}
      </span>
    </button>
  );
}

function ToggleRow({
  checked,
  disabled,
  onChange,
  icon: Icon,
  title,
  hint,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  icon: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        padding: "10px 12px",
        minHeight: 54,
        borderRadius: 16,
        border: `1.5px solid ${checked ? "var(--dd-accent)" : "var(--dd-border)"}`,
        background: checked ? "var(--dd-accent-soft)" : "var(--dd-card-alt)",
        color: "var(--dd-ink)",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.55 : 1,
        fontFamily: "inherit",
        textAlign: "left",
        minWidth: 0,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: checked ? "var(--dd-accent)" : "var(--dd-card)",
          color: checked ? "#FFFFFF" : "var(--dd-muted)",
          border: "1px solid var(--dd-border)",
          flexShrink: 0,
        }}
      >
        <Icon size={16} />
      </span>
      <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
        <span
          className="dd-wrap"
          style={{ display: "block", fontSize: 13.5, fontWeight: 800, color: "var(--dd-ink)" }}
        >
          {title}
        </span>
        {hint ? (
          <span
            className="dd-wrap"
            style={{
              display: "block",
              fontSize: 11.5,
              fontWeight: 600,
              color: "var(--dd-muted)",
              lineHeight: 1.35,
              marginTop: 1,
            }}
          >
            {hint}
          </span>
        ) : null}
      </span>
      <span
        aria-hidden="true"
        style={{
          width: 44,
          height: 26,
          borderRadius: 999,
          background: checked ? "var(--dd-accent)" : "var(--dd-border-strong)",
          position: "relative",
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: checked ? 20 : 2,
            width: 20,
            height: 20,
            borderRadius: "50%",
            background: "#FFFFFF",
            boxShadow: "0 1px 2px rgba(0, 0, 0, 0.28)",
          }}
        />
      </span>
    </button>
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
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        flexShrink: 0,
        padding: 0,
        lineHeight: 0,
        background: swatch.hex,
        border: "2px solid var(--dd-card)",
        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.2)",
      }}
    >
      <span
        style={{
          width: "100%",
          height: "100%",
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
        className="dd-card-sub"
        style={{
          textAlign: "left",
          background: "var(--dd-card-alt)",
          border: "1px dashed var(--dd-border-strong)",
          borderRadius: 14,
          padding: 12,
        }}
      >
        No teams set up in the Room Lobby yet. Switch to Game-Specific Teams to split this match
        on your own.
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
      {teams.map((team) => {
        const swatch = getAvatarColor(team.color);
        const members = team.memberIds
          .map((id) => byId.get(id))
          .filter((p): p is ParticipantPublic => Boolean(p));
        return (
          <div
            key={team.id}
            className="dd-card"
            style={{
              padding: 11,
              gap: 7,
              borderTop: `5px solid ${swatch.hex}`,
              boxShadow: "none",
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
              <span
                className="dd-wrap"
                style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 800 }}
              >
                {team.name}
              </span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
              {members.length === 0 ? (
                <span style={{ fontSize: 12, color: "var(--dd-muted)" }}>No players yet</span>
              ) : (
                members.map((member) => (
                  <span
                    key={member.id}
                    className="dd-hud-chip"
                    style={{ padding: "3px 9px 3px 4px", fontSize: 12, maxWidth: "100%" }}
                  >
                    <AvatarBadge
                      colorId={member.avatarColor}
                      iconId={member.avatarIcon}
                      size={20}
                    />
                    <span className="dd-wrap">{member.nickname}</span>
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
  return (
    <div
      role="group"
      aria-label="Team source"
      style={{ display: "flex", gap: 8, flexWrap: "wrap", minWidth: 0 }}
    >
      <PillButton
        active={usingRoomTeams}
        disabled={disabled}
        onClick={() => onChange(true)}
        style={{ flex: "1 1 140px", fontSize: 12.5 }}
      >
        <Users size={16} aria-hidden="true" /> Room Teams
      </PillButton>
      <PillButton
        active={!usingRoomTeams}
        disabled={disabled}
        onClick={() => onChange(false)}
        style={{ flex: "1 1 140px", fontSize: 12.5 }}
      >
        <SlidersHorizontal size={16} aria-hidden="true" /> Game-Specific Teams
      </PillButton>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Setup props & component                                                    */
/* -------------------------------------------------------------------------- */

export type DoodleDriftSetupProps = GameSetupProps<DoodleDriftConfig> & {
  onOpenPackWorkshop?: (gameId: string) => void;
};

export function DoodleDriftSetupPanel({
  config,
  onChange,
  participants,
  packs,
  isGm,
  roomTeams,
  onOpenPackEditor,
  onOpenPackWorkshop,
  onBackToLobby,
  onStartGame,
  canStart,
  startHint,
  startLabel,
}: DoodleDriftSetupProps) {
  useDoodleDriftTheme();
  const [activeEdition, setActiveEdition] = useState<EditionKey>("all");

  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  const emitConfig = (next: DoodleDriftConfig) => {
    latestConfigRef.current = next;
    onChange(next);
  };

  const update = (patch: Partial<DoodleDriftConfig>) => {
    emitConfig({ ...latestConfigRef.current, ...patch });
  };

  const roomTeamsAvailable = roomTeams?.enabled === true;
  const usingRoomTeams = roomTeamsAvailable && config.useRoomTeams !== false;
  const competing = participants.filter((p) => !(p.isGm && p.gmMode === "moderating"));
  const openWorkshop = onOpenPackWorkshop ?? onOpenPackEditor;

  // Smart default: follow Room Teams when enabled on mount or when it flips on later.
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
      emitConfig({ ...current, mode: "teams", useRoomTeams: current.useRoomTeams !== false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomTeamsAvailable, isGm]);

  /* ------------------------------- Squads ------------------------------- */

  const teamCount = Math.min(4, Math.max(2, Math.round(config.teamCount ?? 2)));
  const teamSides = TEAM_SIDES.slice(0, teamCount);
  const teamIds = teamSides.map((side) => side.id);
  const resolvedAssignments = resolveAssignments(
    competing.map((p) => p.id),
    teamIds,
    config.teamAssignments,
  );
  const configuredNames = config.teamNames ?? [];
  // Preserve raw keystrokes (including trailing spaces) while the GM is typing a squad name.
  const [teamNameDrafts, setTeamNameDrafts] = useState<Record<number, string>>({});
  const teamNameAt = (index: number): string => {
    const draft = teamNameDrafts[index];
    if (draft !== undefined) return draft;
    const raw = configuredNames[index];
    if (raw === undefined) return TEAM_SIDES[index]?.defaultName || `Team ${index + 1}`;
    return raw;
  };

  const setPlayMode = (mode: DoodleDriftMode) => {
    if (mode === "solo") {
      update({ mode: "solo", useRoomTeams: false });
    } else {
      update({
        mode: "teams",
        teamCount: 2,
        ...(roomTeamsAvailable ? { useRoomTeams: true } : { useRoomTeams: false }),
      });
    }
  };

  const setTeamCount = (nextCount: number) => {
    if (!isGm) return;
    const current = latestConfigRef.current;
    const currentNames = [...(current.teamNames ?? [])];
    const nextNames = TEAM_SIDES.slice(0, nextCount).map((side, index) =>
      currentNames[index]?.trim() || side.defaultName,
    );
    const liveAssignments = resolveAssignments(
      competing.map((p) => p.id),
      TEAM_SIDES.slice(0, nextCount).map((side) => side.id),
      current.teamAssignments,
    );
    setTeamNameDrafts({});
    update({
      teamCount: nextCount,
      teamNames: nextNames,
      teamAssignments: liveAssignments,
    });
  };

  const cycleMemberTeam = (participantId: string) => {
    if (!isGm) return;
    const liveTeamIds = TEAM_SIDES.slice(0, teamCount).map((side) => side.id);
    const liveAssignments = resolveAssignments(
      competing.map((p) => p.id),
      liveTeamIds,
      latestConfigRef.current.teamAssignments,
    );
    const currentId = liveAssignments[participantId] ?? liveTeamIds[0];
    const currentIndex = currentId ? liveTeamIds.indexOf(currentId) : -1;
    const nextId = liveTeamIds[(currentIndex + 1) % liveTeamIds.length];
    if (!nextId) return;
    update({ teamAssignments: { ...liveAssignments, [participantId]: nextId } });
  };

  const autoShuffleTeams = () => {
    if (!isGm) return;
    const liveTeamIds = TEAM_SIDES.slice(0, teamCount).map((side) => side.id);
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
      const teamId = liveTeamIds[index % liveTeamIds.length];
      if (teamId) nextMap[id] = teamId;
    });
    update({ teamAssignments: nextMap });
  };

  const updateTeamName = (index: number, rawValue: string) => {
    if (!isGm) return;
    const raw = rawValue.slice(0, 32);
    setTeamNameDrafts((prev) => ({ ...prev, [index]: raw }));
    const normalized = raw.trim();
    // Keep blank drafts local until blur so the config never carries an invalid empty name.
    if (normalized.length === 0) return;
    const liveNames = latestConfigRef.current.teamNames ?? [];
    const nextNames = TEAM_SIDES.slice(0, teamCount).map((side, i) => {
      if (i === index) return normalized;
      return liveNames[i]?.trim() || side.defaultName;
    });
    update({ teamNames: nextNames });
  };

  const commitTeamName = (index: number) => {
    if (!isGm) return;
    const draft = teamNameDrafts[index];
    if (draft === undefined) return;
    const normalized = draft.trim();
    const liveNames = latestConfigRef.current.teamNames ?? [];
    const nextNames = TEAM_SIDES.slice(0, teamCount).map((side, i) => {
      if (i === index) return normalized.length > 0 ? normalized : side.defaultName;
      return liveNames[i]?.trim() || side.defaultName;
    });
    setTeamNameDrafts((prev) => {
      const copy = { ...prev };
      delete copy[index];
      return copy;
    });
    update({ teamNames: nextNames });
  };

  /* ------------------------------- Packs -------------------------------- */

  const catalog =
    packs.length > 0
      ? packs.filter((pack) => pack.gameId === DOODLEDRIFT_GAME_ID)
      : [];
  const visiblePacks = catalog.length > 0 ? catalog : FALLBACK_PACKS;
  const filteredPacks =
    activeEdition === "all"
      ? visiblePacks
      : visiblePacks.filter((pack) => editionKeyOf(pack) === activeEdition);
  const selectedPackIds = Array.isArray(config.packIds) ? config.packIds : [];

  const togglePack = (packId: string) => {
    if (!isGm) return;
    const current = latestConfigRef.current;
    const currentIds = Array.isArray(current.packIds) ? current.packIds : [];
    const next = currentIds.includes(packId)
      ? currentIds.filter((id) => id !== packId)
      : [...currentIds, packId].slice(0, 16);
    update({ packIds: next });
  };

  const resetDefaults = () => {
    if (!isGm) return;
    emitConfig({
      ...DOODLEDRIFT_DEFAULT_CONFIG,
      packIds: [],
      mode: roomTeamsAvailable ? "teams" : "solo",
      useRoomTeams: true,
      teamCount: 2,
      teamNames: [...TEAM_SIDES.slice(0, 2).map((side) => side.defaultName)],
      teamAssignments: {},
    });
    setTeamNameDrafts({});
    setActiveEdition("all");
  };

  /* ------------------------------ Summary ------------------------------- */

  const drawSeconds = Math.round(config.drawSeconds);
  const interpretSeconds = Math.round(config.interpretSeconds);
  const identifySeconds = Math.round(config.identifySeconds);
  const premiereBeatSeconds = Math.round(config.premiereBeatSeconds);

  /* ------------------------------- Cards -------------------------------- */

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
            icon={<Layers size={17} />}
            title="Sketch Prompt Editions"
            hint="Pick which prompt packs feed the secret drawing prompts. Leave everything unselected to draw from every available Doodle Drift pack."
          />
        </div>
        {openWorkshop ? (
          <button
            type="button"
            className="dd-btn dd-btn-ghost"
            onClick={() => openWorkshop?.(DOODLEDRIFT_GAME_ID)}
            style={{
              padding: "8px 11px",
              fontSize: 12,
              minHeight: 40,
              flexShrink: 0,
              whiteSpace: "nowrap",
            }}
          >
            <Layers size={14} aria-hidden="true" /> Pack Workshop
          </button>
        ) : null}
      </div>

      <div
        role="group"
        aria-label="Prompt edition filter"
        style={{ display: "flex", gap: 8, flexWrap: "wrap", minWidth: 0 }}
      >
        {EDITION_PILLS.map((pill) => {
          const active = activeEdition === pill.key;
          return (
            <PillButton
              key={pill.key}
              active={active}
              onClick={() => setActiveEdition(pill.key)}
              style={{ flex: "0 1 auto", padding: "7px 12px", fontSize: 12 }}
            >
              {pill.label}
            </PillButton>
          );
        })}
      </div>

      {visiblePacks.length === 0 ? (
        <div className="dd-card-sub" style={{ lineHeight: 1.5 }}>
          Built-in prompt packs are used by default for every match. Use Pack Workshop to craft
          custom doodle prompts — they will appear here for selection.
        </div>
      ) : filteredPacks.length === 0 ? (
        <div className="dd-card-sub">
          No prompt packs in this edition yet. Try another edition or build one in Pack Workshop.
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 168px), 1fr))",
            gap: 10,
            minWidth: 0,
          }}
        >
          {filteredPacks.map((pack) => {
            const selected = selectedPackIds.includes(pack.id);
            return (
              <button
                key={pack.id}
                type="button"
                className="dd-option-btn"
                disabled={!isGm}
                aria-pressed={selected}
                onClick={() => togglePack(pack.id)}
                style={{ padding: "11px 12px", gap: 8, alignItems: "flex-start" }}
              >
                <span style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flex: 1 }}>
                  <span
                    className="dd-wrap"
                    style={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.2 }}
                  >
                    {pack.title}
                  </span>
                  <span
                    className="dd-wrap dd-tabular"
                    style={{ fontSize: 11.5, fontWeight: 600, color: "var(--dd-muted)" }}
                  >
                    {pack.category || "General"} · {pack.itemCount}{" "}
                    {pack.itemCount === 1 ? "prompt" : "prompts"}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 6,
                    border: `2px solid ${selected ? "var(--dd-accent)" : "var(--dd-border-strong)"}`,
                    background: selected ? "var(--dd-accent)" : "transparent",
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
              </button>
            );
          })}
        </div>
      )}

      <div
        className="dd-wrap"
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: "var(--dd-muted)",
          lineHeight: 1.45,
          background: "var(--dd-card-alt)",
          border: "1px solid var(--dd-border)",
          borderRadius: 12,
          padding: "8px 10px",
        }}
      >
        {selectedPackIds.length > 0 ? (
          <>
            Using <span className="dd-tabular">{selectedPackIds.length}</span> selected{" "}
            {selectedPackIds.length === 1 ? "pack" : "packs"}. Prompts rotate across every selected
            edition so no two chains start from the same prompt.
          </>
        ) : (
          <>
            All available Doodle Drift packs are in play.
          </>
        )}
      </div>
    </Card>
  );

  const paceCard = (
    <>
      <Card>
        <SectionTitle
          icon={<Clock size={17} />}
          title="Sketch Clock"
          hint="How long everyone gets to sketch their secret prompt — and redraw a received caption."
        />
        <NumberPills<number>
          options={includeNumberOption(DRAW_CLOCK_OPTIONS, config.drawSeconds, 12, 60)}
          value={drawSeconds}
          disabled={!isGm}
          onSelect={(drawSecondsValue) => update({ drawSeconds: drawSecondsValue })}
          format={(n) => `${n}s`}
          ariaLabel="Sketch clock"
        />
      </Card>

      <Card>
        <SectionTitle
          icon={<Type size={17} />}
          title="Caption & Spot Clocks"
          hint="Time to caption a mystery doodle and to spot the original prompt from three choices."
        />
        <div className="dd-stack" style={{ gap: 6 }}>
          <span className="dd-eyebrow">Caption clock</span>
          <NumberPills<number>
            options={includeNumberOption(CAPTION_CLOCK_OPTIONS, config.interpretSeconds, 8, 30)}
            value={interpretSeconds}
            disabled={!isGm}
            onSelect={(value) => update({ interpretSeconds: value })}
            format={(n) => `${n}s`}
            ariaLabel="Caption clock"
          />
        </div>
        <div className="dd-stack" style={{ gap: 6 }}>
          <span className="dd-eyebrow">Spot-the-prompt clock</span>
          <NumberPills<number>
            options={includeNumberOption(IDENTIFY_CLOCK_OPTIONS, config.identifySeconds, 6, 25)}
            value={identifySeconds}
            disabled={!isGm}
            onSelect={(value) => update({ identifySeconds: value })}
            format={(n) => `${n}s`}
            ariaLabel="Spot-the-prompt clock"
          />
        </div>
      </Card>

      <Card>
        <SectionTitle
          icon={<Sparkles size={17} />}
          title="Premiere & Reveal"
          hint="Each chain beat pops on the Big Screen on this clock while everyone votes for the wildest drift."
        />
        <NumberPills<number>
          options={includeNumberOption(PREMIERE_BEAT_OPTIONS, config.premiereBeatSeconds, 3, 10)}
          value={premiereBeatSeconds}
          disabled={!isGm}
          onSelect={(value) => update({ premiereBeatSeconds: value })}
          format={(n) => `${n}s`}
          ariaLabel="Premiere beat clock"
        />
        <ToggleRow
          checked={config.autoAdvancePremiere}
          disabled={!isGm}
          onChange={(autoAdvancePremiere) => update({ autoAdvancePremiere })}
          icon={Timer}
          title="Auto-Advance Premiere"
          hint="Reveal beats advance on the clock. Turn this off for host-paced beats driven from the phones."
        />
      </Card>
    </>
  );

  const teamsEditor =
    config.mode === "teams" ? (
      <Card>
        <SectionTitle
          icon={<UsersRound size={17} />}
          title="Squad Relay"
          hint="Everyone still sketches and captions on their own phone — squad scores roll up for the crown."
        />

        {roomTeamsAvailable ? (
          <TeamSourceToggle
            usingRoomTeams={usingRoomTeams}
            disabled={!isGm}
            onChange={(next) => update({ useRoomTeams: next })}
          />
        ) : null}

        {usingRoomTeams ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
            <div
              className="dd-wrap"
              style={{
                fontSize: 12,
                lineHeight: 1.45,
                color: "var(--dd-ink)",
                background: "var(--dd-card-alt)",
                border: "1px solid var(--dd-border)",
                borderRadius: 12,
                padding: "8px 10px",
                fontWeight: 600,
              }}
            >
              Synced with Room-Wide Teams. Edit teams in the Room Lobby, or switch to
              Game-Specific Teams to customize this relay only.
            </div>
            <RoomTeamsPreview teams={roomTeams?.teams ?? []} participants={participants} />
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
              <span className="dd-eyebrow">Number of squads</span>
              <NumberPills<number>
                options={TEAM_COUNT_OPTIONS as unknown as readonly number[]}
                value={teamCount}
                disabled={!isGm}
                onSelect={(value) => setTeamCount(value)}
                format={(n) => `${n}`}
                ariaLabel="Number of squads"
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="dd-btn dd-btn-ghost"
                disabled={!isGm}
                onClick={autoShuffleTeams}
                style={{ padding: "8px 12px", fontSize: 12, minHeight: 44 }}
              >
                <Shuffle size={14} aria-hidden="true" /> Auto-shuffle squads
              </button>
            </div>

            {competing.length < 2 ? (
              <div
                className="dd-wrap"
                role="status"
                style={{
                  fontSize: 12.5,
                  fontWeight: 700,
                  lineHeight: 1.4,
                  color: "var(--g-ochre, #885700)",
                  background: "var(--g-ochre-soft, #FFF4D6)",
                  border: "1px solid var(--dd-border)",
                  borderRadius: 12,
                  padding: "8px 10px",
                }}
              >
                {competing.length === 0
                  ? "Waiting for competing players to join — squads fill up automatically as they arrive."
                  : "Only 1 competing player so far — Squad Relay works best with 2 or more."}
              </div>
            ) : null}

            <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
              {teamSides.map((side, index) => {
                const members = competing.filter(
                  (p) => resolvedAssignments[p.id] === side.id,
                );
                return (
                  <div
                    key={side.id}
                    className="dd-card"
                    style={{
                      padding: 11,
                      gap: 7,
                      borderTop: `5px solid ${side.hex}`,
                      boxShadow: "none",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: "50%",
                          background: side.hex,
                          flexShrink: 0,
                        }}
                      />
                      <span className="dd-eyebrow" style={{ color: "var(--dd-muted)" }}>
                        {side.label}
                      </span>
                    </div>
                    <input
                      aria-label={`${side.label} name`}
                      value={teamNameAt(index)}
                      maxLength={32}
                      disabled={!isGm}
                      onChange={(event) => updateTeamName(index, event.target.value)}
                      onBlur={() => commitTeamName(index)}
                      style={{
                        fontFamily: "inherit",
                        fontSize: 15,
                        fontWeight: 700,
                        color: "var(--dd-ink)",
                        background: "var(--dd-card)",
                        border: "1.5px solid var(--dd-border-strong)",
                        borderRadius: 12,
                        padding: "10px 12px",
                        width: "100%",
                        minWidth: 0,
                        minHeight: 44,
                        ...inputLikeFocusReset,
                      }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
                      {members.length === 0 ? (
                        <span style={{ fontSize: 12, color: "var(--dd-muted)" }}>
                          No players yet
                        </span>
                      ) : (
                        members.map((member) => (
                          <button
                            key={member.id}
                            type="button"
                            className="dd-btn dd-btn-ghost"
                            disabled={!isGm}
                            onClick={() => cycleMemberTeam(member.id)}
                            title="Tap to move to the next squad"
                            style={{
                              padding: "4px 10px 4px 5px",
                              minHeight: 44,
                              borderRadius: 999,
                              fontSize: 12,
                              fontWeight: 700,
                              gap: 6,
                              maxWidth: "100%",
                              justifyContent: "flex-start",
                              boxShadow: "none",
                              borderColor: side.hex,
                              background: "var(--dd-card)",
                              color: "var(--dd-ink)",
                            }}
                          >
                            <AvatarBadge
                              colorId={member.avatarColor}
                              iconId={member.avatarIcon}
                              size={22}
                            />
                            <span className="dd-wrap">{member.nickname}</span>
                          </button>
                        ))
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
          icon={<Target size={17} />}
          title="Play Mode"
          hint="Solo Sketch Relay keeps every score on its own. Squad Relay splits the room into squads whose combined points crown the winners."
        />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 158px), 1fr))",
            gap: 10,
            minWidth: 0,
          }}
        >
          <ChoiceCard
            active={config.mode === "solo"}
            disabled={!isGm}
            onClick={() => setPlayMode("solo")}
            icon={User}
            title="Solo Sketch Relay"
            badge="Every doodler for themselves"
            detail="Everyone sketches, captions and guesses on their own phone for individual glory."
          />
          <ChoiceCard
            active={config.mode === "teams"}
            disabled={!isGm}
            onClick={() => setPlayMode("teams")}
            icon={UsersRound}
            title="Squad Relay"
            badge="Teams share the crown"
            detail="Split into squads. Player scores roll up into a combined squad total."
          />
        </div>
      </Card>
      {teamsEditor}
    </>
  );

  const steps: SetupWizardStep[] = [
    {
      id: "packs",
      shortLabel: "Prompts",
      title: "Sketch Prompt Editions",
      subtitle: "Select which prompt packs supply the secret drawing prompts.",
      content: packsCard,
    },
    {
      id: "pace",
      shortLabel: "Pace",
      title: "Clocks & Premiere",
      subtitle: "Set the sketch, caption, spot-the-prompt and premiere beat clocks.",
      content: paceCard,
    },
    {
      id: "squads",
      shortLabel: "Squads",
      title: "Mode & Squads",
      subtitle: "Run a Solo Sketch Relay or split the room into squads.",
      content: playersCard,
    },
  ];

  const summary = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexWrap: "wrap",
        gap: 6,
        background: "var(--dd-card-alt)",
        border: "1px solid var(--dd-border)",
        borderRadius: 16,
        padding: "10px 12px",
        minWidth: 0,
      }}
    >
      <span className="dd-hud-chip dd-hud-chip--accent">
        <Layers size={12} aria-hidden="true" />
        {selectedPackIds.length > 0
          ? `${selectedPackIds.length} ${selectedPackIds.length === 1 ? "pack" : "packs"}`
          : "All built-in prompts"}
      </span>
      <span className="dd-hud-chip">
        <Clock size={12} aria-hidden="true" /> Draw {drawSeconds}s · Caption {interpretSeconds}s ·
        Spot {identifySeconds}s
      </span>
      <span className="dd-hud-chip">
        <Sparkles size={12} aria-hidden="true" /> Premiere {premiereBeatSeconds}s
      </span>
      <span className="dd-hud-chip dd-wrap">
        {config.mode === "teams" ? (
          <UsersRound size={12} aria-hidden="true" />
        ) : (
          <User size={12} aria-hidden="true" />
        )}{" "}
        {config.mode === "teams" ? "Squad Relay" : "Solo Sketch Relay"}
      </span>
      <span className="dd-hud-chip dd-wrap">
        <Zap size={12} aria-hidden="true" />{" "}
        {config.autoAdvancePremiere ? "Auto-advance" : "Host-paced premiere"}
      </span>
    </div>
  );

  const headerAction = isGm ? (
    <button
      type="button"
      className="dd-btn dd-btn-ghost"
      onClick={resetDefaults}
      title="Reset to default settings"
      style={{ padding: "8px 10px", fontSize: 12, minHeight: 40 }}
    >
      <RotateCcw size={13} aria-hidden="true" /> Reset
    </button>
  ) : undefined;

  return (
    <div className="dd-shell" style={{ gap: 14 }}>
      <SetupWizard
        accentColor="#D94F2B"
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

export const SetupPanel = DoodleDriftSetupPanel;
export default DoodleDriftSetupPanel;

export const DOODLEDRIFT_SETUP_ICONS = { Dices, ListChecks, Sparkles } as const;
