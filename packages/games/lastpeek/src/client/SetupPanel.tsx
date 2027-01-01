import type { GameSetupProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg, SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import type {
  ContentPackMeta,
  ParticipantPublic,
  RoomTeam,
} from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import {
  Check,
  Clock,
  Crosshair,
  Dices,
  Flame,
  Layers,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  Timer,
  User,
  Users,
  UsersRound,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import {
  LASTPEEK_DEFAULT_CONFIG,
  LASTPEEK_DEFAULT_TEAM_NAMES,
  LASTPEEK_GAME_ID,
  type LastPeekConfig,
  type LastPeekMode,
} from "../shared/index.js";
import { ensureLastPeekTheme, FONT_STACK } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Static option tables                                                       */
/* -------------------------------------------------------------------------- */

const EXCHANGE_OPTIONS = [6, 10, 15] as const;
const AIM_CLOCK_OPTIONS = [8, 12, 16] as const;
const REVEAL_CLOCK_OPTIONS = [4, 5, 7] as const;

type EditionKey = "all" | "nigeria" | "global" | "custom";

const EDITION_PILLS: readonly { key: EditionKey; label: string }[] = [
  { key: "all", label: "All Editions" },
  { key: "nigeria", label: "Nigerian Edition" },
  { key: "global", label: "Global Classics" },
  { key: "custom", label: "Custom" },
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

const SQUAD_PRESETS: readonly TeamSide[] = TEAM_PRESETS.slice(0, 4).map(
  (preset, index) => ({
    id: preset.id,
    label: `Squad ${index + 1}`,
    defaultName: LASTPEEK_DEFAULT_TEAM_NAMES[index] ?? preset.name,
    hex: preset.hex,
    colorId: preset.colorId,
  }),
);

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
  configuredNames?: readonly string[],
): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < teamCount) {
    return raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    const sideMatch = /^side-(\d+)$/i.exec(trimmed);
    if (sideMatch) {
      const idx = Number(sideMatch[1]);
      if (Number.isInteger(idx) && idx >= 0 && idx < teamCount) return idx;
    }
    const teamMatch = /^team[-_]?(\d+)$/i.exec(trimmed);
    if (teamMatch) {
      const rawNum = Number(teamMatch[1]);
      const idx = rawNum === 0 ? 0 : rawNum - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < teamCount) return idx;
    }
    const presetIdIndex = SQUAD_PRESETS.findIndex(
      (side) => side.id.toLowerCase() === lower,
    );
    if (presetIdIndex >= 0 && presetIdIndex < teamCount) return presetIdIndex;
    const presetNameIndex = TEAM_PRESETS.findIndex(
      (preset) => preset.name.toLowerCase() === lower,
    );
    if (presetNameIndex >= 0 && presetNameIndex < teamCount) return presetNameIndex;
    const candidateNames = SQUAD_PRESETS.map((side, index) => {
      const custom = configuredNames?.[index]?.trim();
      return custom && custom.length > 0 ? custom : side.defaultName;
    });
    const customNameIndex = candidateNames.findIndex(
      (name) => name.toLowerCase() === lower,
    );
    if (customNameIndex >= 0 && customNameIndex < teamCount) return customNameIndex;
    const numeric = Number(trimmed);
    if (Number.isInteger(numeric) && numeric >= 0 && numeric < teamCount) return numeric;
  }
  return null;
}

function resolveAssignments(
  competingIds: readonly string[],
  teamIds: readonly string[],
  assignments?: Record<string, string | number>,
  configuredNames?: readonly string[],
): Record<string, string> {
  const resolved: Record<string, string> = {};
  if (teamIds.length === 0) return resolved;
  const counts = new Map<string, number>();
  for (const teamId of teamIds) counts.set(teamId, 0);
  for (const participantId of competingIds) {
    const idx = parseTeamIndexValue(
      assignments?.[participantId],
      teamIds.length,
      configuredNames,
    );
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

const cardStyle: CSSProperties = {
  padding: 15,
  display: "flex",
  flexDirection: "column",
  gap: 12,
  minWidth: 0,
};

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="lp-card" style={{ ...cardStyle, ...style }}>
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
          background: "var(--lp-accent-soft)",
          color: "var(--lp-accent-strong)",
          flexShrink: 0,
        }}
      >
        {icon}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="lp-wrap"
          style={{ fontWeight: 800, fontSize: 15, color: "var(--lp-ink)", lineHeight: 1.2 }}
        >
          {title}
        </div>
        {hint ? (
          <div
            className="lp-wrap"
            style={{
              fontSize: 12.5,
              color: "var(--lp-muted)",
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
      className="lp-option"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      style={{ minHeight: 46, gap: 5 }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
        <Icon size={18} color={active ? "var(--lp-accent)" : "var(--lp-muted)"} style={{ flexShrink: 0 }} />
        <span
          className="lp-wrap"
          style={{ flex: 1, fontWeight: 800, fontSize: 14.5, lineHeight: 1.2 }}
        >
          {title}
        </span>
      </span>
      {badge ? (
        <span
          className={`lp-chip lp-tabular ${
            active ? "lp-chip--accent lp-nowrap" : "lp-chip--neutral lp-nowrap"
          }`}
          style={{ alignSelf: "flex-start", padding: "2px 8px", fontSize: 10.5 }}
        >
          {badge}
        </span>
      ) : null}
      <span
        className="lp-wrap"
        style={{ fontSize: 12, color: "var(--lp-muted)", lineHeight: 1.35, fontWeight: 600 }}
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
    <div role="group" aria-label={ariaLabel} className="lp-pill-row" style={{ gap: 8 }}>
      {options.map((option) => {
        const active = option === value;
        return (
          <button
            key={option}
            type="button"
            className="lp-pill-btn lp-tabular"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onSelect(option)}
            style={{
              flex: "1 1 64px",
              minHeight: 44,
              padding: "8px 10px",
              fontSize: 14,
              fontWeight: 800,
              borderRadius: 12,
            }}
          >
            {format(option)}
          </button>
        );
      })}
    </div>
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
      className="lp-toggle"
    >
      <span className="lp-toggle__icon" aria-hidden="true">
        <Icon size={16} />
      </span>
      <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
        <span
          className="lp-wrap"
          style={{ display: "block", fontSize: 13.5, fontWeight: 800, color: "var(--lp-ink)" }}
        >
          {title}
        </span>
        {hint ? (
          <span
            className="lp-wrap"
            style={{
              display: "block",
              fontSize: 11.5,
              fontWeight: 600,
              color: "var(--lp-muted)",
              lineHeight: 1.35,
              marginTop: 1,
            }}
          >
            {hint}
          </span>
        ) : null}
      </span>
      <span className="lp-toggle__track" aria-hidden="true">
        <span className="lp-toggle__thumb" />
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
      className="lp-avatar"
      style={{ width: size, height: size, background: swatch.hex }}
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
      <div className="lp-empty" style={{ textAlign: "left" }}>
        No teams set up in the Room Lobby yet. Switch to Game-Specific Teams to split this match
        on your own.
      </div>
    );
  }
  return (
    <>
      <div className="lp-team-cards lp-team-cards--stack">
        {teams.map((team) => {
        const swatch = getAvatarColor(team.color);
        const members = team.memberIds
          .map((id) => byId.get(id))
          .filter((p): p is ParticipantPublic => Boolean(p));
        return (
          <div
            key={team.id}
            className="lp-team-card"
            style={{ borderTopColor: swatch.hex }}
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
                className="lp-ellipsis"
                title={team.name}
                style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 800 }}
              >
                {team.name}
              </span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
              {members.length === 0 ? (
                <span style={{ fontSize: 12, color: "var(--lp-muted)" }}>No players yet</span>
              ) : (
                members.map((member) => (
                  <span
                    key={member.id}
                    className="lp-chip lp-chip--neutral"
                    style={{ padding: "3px 9px 3px 4px", fontSize: 12, maxWidth: "100%" }}
                  >
                    <AvatarBadge
                      colorId={member.avatarColor}
                      iconId={member.avatarIcon}
                      size={20}
                    />
                    <span className="lp-ellipsis" title={member.nickname}>
                      {member.nickname}
                    </span>
                  </span>
                ))
              )}
            </div>
          </div>
        );
      })}
      </div>
    </>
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
    <div role="group" aria-label="Team source" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button
        type="button"
        className="lp-btn"
        disabled={disabled}
        aria-pressed={usingRoomTeams}
        onClick={() => onChange(true)}
        style={{
          flex: 1,
          minHeight: 44,
          padding: "9px 10px",
          fontSize: 12.5,
          borderRadius: 12,
          background: usingRoomTeams ? "var(--lp-accent-soft)" : "var(--lp-card)",
          color: "var(--lp-ink)",
          border: `1.5px solid ${usingRoomTeams ? "var(--lp-accent)" : "var(--lp-border-strong)"}`,
          boxShadow: "none",
        }}
      >
        <Users size={16} /> Room Teams
      </button>
      <button
        type="button"
        className="lp-btn"
        disabled={disabled}
        aria-pressed={!usingRoomTeams}
        onClick={() => onChange(false)}
        style={{
          flex: 1,
          minHeight: 44,
          padding: "9px 10px",
          fontSize: 12.5,
          borderRadius: 12,
          background: !usingRoomTeams ? "var(--lp-accent-soft)" : "var(--lp-card)",
          color: "var(--lp-ink)",
          border: `1.5px solid ${!usingRoomTeams ? "var(--lp-accent)" : "var(--lp-border-strong)"}`,
          boxShadow: "none",
        }}
      >
        <SlidersHorizontal size={16} /> Game-Specific Teams
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Setup props & component                                                    */
/* -------------------------------------------------------------------------- */

export type LastPeekSetupProps = GameSetupProps<LastPeekConfig> & {
  onOpenPackWorkshop?: (gameId: string) => void;
};

export function LastPeekSetupPanel({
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
}: LastPeekSetupProps) {
  const [activeEdition, setActiveEdition] = useState<EditionKey>("all");

  useEffect(() => {
    ensureLastPeekTheme();
  }, []);

  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  const emitConfig = (next: LastPeekConfig) => {
    latestConfigRef.current = next;
    onChange(next);
  };

  const update = (patch: Partial<LastPeekConfig>) => {
    emitConfig({ ...latestConfigRef.current, ...patch });
  };

  const roomTeamsAvailable = roomTeams?.enabled === true;
  const usingRoomTeams = roomTeamsAvailable && config.useRoomTeams !== false;
  const competing = participants.filter((p) => !(p.isGm && p.gmMode === "moderating"));
  const openWorkshop = onOpenPackWorkshop ?? onOpenPackEditor;

  // Smart default: follow Room Teams when enabled on mount (if mode is still solo)
  // or when Room Teams flips on later.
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

  /* ------------------------------- Squads ------------------------------- */

  const teamCount = Math.min(4, Math.max(2, Math.round(config.teamCount ?? 2)));
  const squadSides = SQUAD_PRESETS.slice(0, teamCount);
  const teamIds = squadSides.map((side) => side.id);
  const configuredNames = config.teamNames ?? [];
  const resolvedAssignments = resolveAssignments(
    competing.map((p) => p.id),
    teamIds,
    config.teamAssignments,
    configuredNames,
  );
  // Preserve raw keystrokes (including trailing spaces) while the GM is typing a squad name.
  const [teamNameDrafts, setTeamNameDrafts] = useState<Record<number, string>>({});
  const teamNameAt = (index: number): string => {
    const draft = teamNameDrafts[index];
    if (draft !== undefined) return draft;
    const raw = configuredNames[index];
    if (raw === undefined) return SQUAD_PRESETS[index]?.defaultName || "Squad";
    return raw.trim() || SQUAD_PRESETS[index]?.defaultName || "Squad";
  };

  const setPlayMode = (mode: LastPeekMode) => {
    if (mode === "solo") {
      update({ mode: "solo", useRoomTeams: false });
      return;
    }
    const current = latestConfigRef.current;
    const targetCount = 2;
    const targetTeamIds = SQUAD_PRESETS.slice(0, targetCount).map((side) => side.id);
    const normalizedAssignments = resolveAssignments(
      competing.map((p) => p.id),
      targetTeamIds,
      current.teamAssignments,
      current.teamNames ?? [],
    );
    update({
      mode: "teams",
      teamCount: targetCount,
      teamAssignments: normalizedAssignments,
      ...(roomTeamsAvailable ? { useRoomTeams: true } : { useRoomTeams: false }),
    });
  };

  const setTeamCount = (nextCount: number) => {
    if (!isGm) return;
    const normalizedCount = Math.min(4, Math.max(2, Math.round(nextCount)));
    const current = latestConfigRef.current;
    const currentNames = current.teamNames ?? [];
    // Persist all four squad names so shrinking 4 -> 2 -> 4 keeps hidden custom names.
    const nextNames = SQUAD_PRESETS.map(
      (side, index) => currentNames[index]?.trim() || side.defaultName,
    );
    const liveAssignments = resolveAssignments(
      competing.map((p) => p.id),
      SQUAD_PRESETS.slice(0, normalizedCount).map((side) => side.id),
      current.teamAssignments,
      nextNames,
    );
    update({
      teamCount: normalizedCount,
      teamNames: nextNames,
      teamAssignments: liveAssignments,
    });
  };

  const cycleMemberTeam = (participantId: string) => {
    if (!isGm) return;
    const liveTeamIds = SQUAD_PRESETS.slice(0, teamCount).map((side) => side.id);
    const liveAssignments = resolveAssignments(
      competing.map((p) => p.id),
      liveTeamIds,
      latestConfigRef.current.teamAssignments,
      latestConfigRef.current.teamNames ?? [],
    );
    const currentId = liveAssignments[participantId] ?? liveTeamIds[0];
    const currentIndex = currentId ? liveTeamIds.indexOf(currentId) : -1;
    const nextId = liveTeamIds[(currentIndex + 1) % liveTeamIds.length];
    if (!nextId) return;
    update({ teamAssignments: { ...liveAssignments, [participantId]: nextId } });
  };

  const autoShuffleTeams = () => {
    if (!isGm) return;
    const liveTeamIds = SQUAD_PRESETS.slice(0, teamCount).map((side) => side.id);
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
    const nextNames = SQUAD_PRESETS.map((side, i) => {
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
    const nextNames = SQUAD_PRESETS.map((side, i) => {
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
      ? packs.filter((pack) => pack.gameId === LASTPEEK_GAME_ID || pack.isBuiltin)
      : [];
  const visiblePacks = catalog.length > 0 ? catalog : packs;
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
      ...LASTPEEK_DEFAULT_CONFIG,
      packIds: [],
      mode: roomTeamsAvailable ? "teams" : "solo",
      useRoomTeams: true,
      teamCount: 2,
      teamNames: [...LASTPEEK_DEFAULT_CONFIG.teamNames],
      teamAssignments: {},
    });
    setTeamNameDrafts({});
    setActiveEdition("all");
  };

  /* ------------------------------ Summary ------------------------------- */

  const paceSummary = [
    Math.round(config.exchangeCount),
    Math.round(config.aimSeconds),
    Math.round(config.revealSeconds),
  ];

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
            title="Arena Editions"
            hint="Pick which arena packs supply the cover walls. Leave everything unselected to draw from every built-in arena."
          />
        </div>
        {openWorkshop ? (
          <button
            type="button"
            className="lp-btn lp-btn-ghost"
            onClick={() => openWorkshop?.(LASTPEEK_GAME_ID)}
            style={{
              padding: "8px 11px",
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

      <div role="group" aria-label="Arena edition filter" className="lp-pill-row">
        {EDITION_PILLS.map((pill) => {
          const active = activeEdition === pill.key;
          return (
            <button
              key={pill.key}
              type="button"
              className="lp-pill-btn lp-tabular"
              aria-pressed={active}
              onClick={() => setActiveEdition(pill.key)}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {visiblePacks.length === 0 ? (
        <div className="lp-empty" style={{ lineHeight: 1.5 }}>
          Built-in arena packs are used by default for every cover wall. Use Pack Workshop to
          craft custom arenas — they will appear here for selection.
        </div>
      ) : filteredPacks.length === 0 ? (
        <div className="lp-empty">
          No arena packs in this edition yet. Try another edition or build one in Pack Workshop.
        </div>
      ) : (
        <div className="lp-pack-grid">
          {filteredPacks.map((pack) => {
            const selected = selectedPackIds.includes(pack.id);
            return (
              <button
                key={pack.id}
                type="button"
                className="lp-option"
                disabled={!isGm}
                aria-pressed={selected}
                onClick={() => togglePack(pack.id)}
                style={{ padding: "11px 12px", gap: 4 }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 6,
                    minWidth: 0,
                  }}
                >
                  <span
                    className="lp-wrap"
                    style={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.2 }}
                  >
                    {pack.title}
                  </span>
                  <span aria-hidden="true" className="lp-pack-check">
                    {selected ? <Check size={12} strokeWidth={3} /> : null}
                  </span>
                </span>
                <span
                  className="lp-wrap"
                  style={{ fontSize: 11.5, fontWeight: 600, color: "var(--lp-muted)" }}
                >
                  {pack.category || "General"} ·{" "}
                  <span className="lp-tabular">{pack.itemCount}</span>{" "}
                  {pack.itemCount === 1 ? "arena" : "arenas"}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div
        className="lp-wrap"
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: "var(--lp-muted)",
          lineHeight: 1.45,
          background: "var(--lp-card-alt)",
          border: "1px solid var(--lp-border)",
          borderRadius: 12,
          padding: "8px 10px",
        }}
      >
        {selectedPackIds.length > 0 ? (
          <>
            Using <span className="lp-tabular">{selectedPackIds.length}</span> selected{" "}
            {selectedPackIds.length === 1 ? "pack" : "packs"}. Arenas rotate between
            rematches so every match looks and feels fresh.
          </>
        ) : (
          <>
            All built-in arenas are in play across rooftop, courtyard, arcade, harbor, neon and
            market settings.
          </>
        )}
      </div>
    </Card>
  );

  const paceCard = (
    <>
      <Card>
        <SectionTitle
          icon={<Timer size={17} />}
          title="Exchanges"
          hint="Every exchange is one simultaneous peek-and-fire showdown."
        />
        <NumberPills<number>
          options={includeNumberOption(EXCHANGE_OPTIONS, config.exchangeCount, 4, 20)}
          value={Math.round(config.exchangeCount)}
          disabled={!isGm}
          onSelect={(exchangeCount) => update({ exchangeCount })}
          format={(n) => `${n}`}
          ariaLabel="Number of exchanges"
        />
        <div
          className="lp-wrap"
          style={{ fontSize: 12, fontWeight: 600, color: "var(--lp-muted)", lineHeight: 1.4 }}
        >
          <span className="lp-tabular">{Math.round(config.exchangeCount)}</span> exchanges ·
          about{" "}
          <span className="lp-tabular">
            {Math.max(
              1,
              Math.round((config.exchangeCount * (config.aimSeconds + config.revealSeconds)) / 60),
            )}
          </span>{" "}
          minutes of shootout.
        </div>
      </Card>

      <Card>
        <SectionTitle
          icon={<Clock size={17} />}
          title="Aim Clock"
          hint="How long everyone gets to pick cover, aim down sights, and lock their shot."
        />
        <NumberPills<number>
          options={includeNumberOption(AIM_CLOCK_OPTIONS, config.aimSeconds, 6, 25)}
          value={Math.round(config.aimSeconds)}
          disabled={!isGm}
          onSelect={(aimSeconds) => update({ aimSeconds })}
          format={(n) => `${n}s`}
          ariaLabel="Aim clock"
        />
      </Card>

      <Card>
        <SectionTitle
          icon={<Sparkles size={17} />}
          title="Reveal Clock"
          hint="The dramatic slow-mo reveal window before the next exchange loads."
        />
        <NumberPills<number>
          options={includeNumberOption(REVEAL_CLOCK_OPTIONS, config.revealSeconds, 3, 12)}
          value={Math.round(config.revealSeconds)}
          disabled={!isGm}
          onSelect={(revealSeconds) => update({ revealSeconds })}
          format={(n) => `${n}s`}
          ariaLabel="Reveal clock"
        />
      </Card>

      <Card>
        <SectionTitle
          icon={<ShieldCheck size={17} />}
          title="Tactical Modifiers"
          hint="Tune the pressure. These rules are explained to every player on the briefing card."
        />
        <ToggleRow
          checked={config.hotWindowEnabled}
          disabled={!isGm}
          onChange={(hotWindowEnabled) => update({ hotWindowEnabled })}
          icon={Flame}
          title="Hot Window (+1 / +2)"
          hint="Marks one golden window per rival. Surviving from your Hot Window scores +1, and it powers overcharged plays."
        />
        <ToggleRow
          checked={config.overchargeEnabled}
          disabled={!isGm}
          onChange={(overchargeEnabled) => update({ overchargeEnabled })}
          icon={Zap}
          title="1× Overcharge (+4)"
          hint="Once per match each player can charge a shot for a blazing +4 on a direct hit."
        />
        <ToggleRow
          checked={config.autoAdvance}
          disabled={!isGm}
          onChange={(autoAdvance) => update({ autoAdvance })}
          icon={Clock}
          title="Auto-Advance Reveal"
          hint="Reveal closes when the reveal clock runs out instead of waiting for the host."
        />
      </Card>
    </>
  );

  const teamsEditor =
    config.mode === "teams" ? (
      <Card>
        <SectionTitle
          icon={<UsersRound size={17} />}
          title="Squad Battle"
          hint="2–4 Squads. Everyone still peeks and fires on their own phone — squad scores combine for the crown."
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
              className="lp-wrap"
              style={{
                fontSize: 12,
                lineHeight: 1.45,
                color: "var(--lp-ink)",
                background: "var(--lp-card-alt)",
                border: "1px solid var(--lp-border)",
                borderRadius: 12,
                padding: "8px 10px",
                fontWeight: 600,
              }}
            >
              Synced with Room-Wide Teams. Edit teams in the Room Lobby, or switch to
              Game-Specific Teams to customize this shootout only.
            </div>
            <RoomTeamsPreview teams={roomTeams?.teams ?? []} participants={participants} />
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
              <span className="lp-kicker" style={{ color: "var(--lp-muted)" }}>
                Number of squads
              </span>
              <NumberPills<number>
                options={[2, 3, 4]}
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
                className="lp-btn lp-btn-ghost"
                disabled={!isGm}
                onClick={autoShuffleTeams}
                style={{ padding: "8px 12px", fontSize: 12, minHeight: 44 }}
              >
                <Shuffle size={14} /> Auto-shuffle squads
              </button>
            </div>

            {competing.length < 2 ? (
              <div className="lp-banner lp-banner--gold">
                {competing.length === 0
                  ? "Waiting for competing players to join — squads fill up automatically as they arrive."
                  : "Only 1 competing player so far — Squad Battle works best with 2 or more."}
              </div>
            ) : null}

            <div className="lp-team-cards lp-team-cards--stack">
              {squadSides.map((side, index) => {
                const members = competing.filter(
                  (p) => resolvedAssignments[p.id] === side.id,
                );
                return (
                  <div
                    key={side.id}
                    className="lp-team-card"
                    style={{ borderTopColor: side.hex }}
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
                      <span className="lp-kicker" style={{ color: "var(--lp-muted)" }}>
                        {side.label}
                      </span>
                    </div>
                    <input
                      className="lp-input"
                      aria-label={`${side.label} name`}
                      value={teamNameAt(index)}
                      maxLength={32}
                      disabled={!isGm}
                      onChange={(event) => updateTeamName(index, event.target.value)}
                      onBlur={() => commitTeamName(index)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          commitTeamName(index);
                        }
                      }}
                      style={{ background: "var(--lp-card)", minHeight: 44 }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
                      {members.length === 0 ? (
                        <span style={{ fontSize: 12, color: "var(--lp-muted)" }}>
                          No players yet
                        </span>
                      ) : (
                        members.map((member) => (
                          <button
                            key={member.id}
                            type="button"
                            className="lp-btn lp-btn-ghost"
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
                              background: "var(--lp-card)",
                              color: "var(--lp-ink)",
                            }}
                          >
                            <AvatarBadge
                              colorId={member.avatarColor}
                              iconId={member.avatarIcon}
                              size={22}
                            />
                            <span className="lp-ellipsis" title={member.nickname}>
                              {member.nickname}
                            </span>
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
          hint="Solo runs 1v1 Duels for two players or a Free-for-All for bigger tables. Squad Battle splits the room into 2–4 squads."
        />
        <div className="lp-option-grid">
          <ChoiceCard
            active={config.mode === "solo"}
            disabled={!isGm}
            onClick={() => setPlayMode("solo")}
            icon={Swords}
            title="Solo Skirmish"
            badge="1v1 Duel / Free-for-All"
            detail="Every operative hunts and defends for their own score. Two players becomes a 1v1 Duel."
          />
          <ChoiceCard
            active={config.mode === "teams"}
            disabled={!isGm}
            onClick={() => setPlayMode("teams")}
            icon={UsersRound}
            title="Squad Battle"
            badge="2–4 Squads"
            detail="Split into 2–4 squads. Everyone still peeks and fires — player scores roll up into squad totals."
          />
        </div>
      </Card>
      {teamsEditor}
    </>
  );

  const steps: SetupWizardStep[] = [
    {
      id: "arena",
      shortLabel: "Arena",
      title: "Arena Editions",
      subtitle: "Select which arena packs build the cover walls and skyline scenery.",
      content: packsCard,
    },
    {
      id: "pace",
      shortLabel: "Pace",
      title: "Match Pace & Tactical Modifiers",
      subtitle: "Set exchanges, aiming and reveal clocks, plus Hot Window, Overcharge and auto-advance.",
      content: paceCard,
    },
    {
      id: "squads",
      shortLabel: "Squads",
      title: "Mode & Squads",
      subtitle: "Run a solo skirmish or split the room into 2–4 squads.",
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
        background: "var(--lp-card-alt)",
        border: "1px solid var(--lp-border)",
        borderRadius: 16,
        padding: "10px 12px",
        minWidth: 0,
      }}
    >
      <span className="lp-chip lp-chip--accent lp-tabular">
        <Layers size={12} />
        {selectedPackIds.length > 0
          ? `${selectedPackIds.length} ${selectedPackIds.length === 1 ? "pack" : "packs"}`
          : "All built-in arenas"}
      </span>
      <span className="lp-chip lp-chip--neutral lp-tabular">
        <Timer size={12} /> {paceSummary[0]} exchanges
      </span>
      <span className="lp-chip lp-chip--neutral lp-tabular">
        <Clock size={12} /> Aim {paceSummary[1]}s · Reveal {paceSummary[2]}s
      </span>
      <span
        className={`lp-chip lp-wrap ${config.hotWindowEnabled ? "lp-chip--gold" : "lp-chip--neutral"}`}
      >
        <Flame size={12} /> Hot Window {config.hotWindowEnabled ? "on" : "off"}
      </span>
      <span
        className={`lp-chip lp-wrap ${config.overchargeEnabled ? "lp-chip--danger" : "lp-chip--neutral"}`}
      >
        <Zap size={12} /> Overcharge {config.overchargeEnabled ? "on" : "off"}
      </span>
      <span className="lp-chip lp-chip--neutral lp-wrap">
        {config.mode === "teams" ? <UsersRound size={12} /> : <User size={12} />}{" "}
        {config.mode === "teams" ? "Squad Battle" : "Solo Skirmish"}
      </span>
      <span className={`lp-chip ${config.autoAdvance ? "lp-chip--jade" : "lp-chip--neutral"}`}>
        <Dices size={12} /> {config.autoAdvance ? "Auto-advance" : "Host-paced reveal"}
      </span>
    </div>
  );

  const headerAction = isGm ? (
    <button
      type="button"
      className="lp-btn lp-btn-ghost"
      onClick={resetDefaults}
      title="Reset to default settings"
      style={{ padding: "8px 10px", fontSize: 12, minHeight: 40 }}
    >
      <RotateCcw size={13} /> Reset
    </button>
  ) : undefined;

  return (
    <div
      className="lp-scope"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 14,
        fontFamily: FONT_STACK,
      }}
    >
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

export const SetupPanel = LastPeekSetupPanel;
export default LastPeekSetupPanel;

/* Re-export a few icons for downstream custom step cards if ever needed. */
export const LASTPEEK_SETUP_ICONS = { Crosshair, ShieldCheck } as const;
