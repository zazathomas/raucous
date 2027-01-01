import type { GameSetupProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg, SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import type { ContentPackMeta, ParticipantPublic, RoomTeam, TeamPreset } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import {
  BookOpen,
  Check,
  Clock,
  Gauge,
  Layers,
  Lightbulb,
  ListChecks,
  Repeat,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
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
  RIDDLES_DEFAULT_CONFIG,
  isRiddlePoolLimited,
  resolveDealtRiddleCount,
  RIDDLES_DEFAULT_TEAM_NAMES,
  RIDDLES_GAME_ID,
  RIDDLES_MODE_LABELS,
  type RiddlesConfig,
  type RiddlesDifficultyFilter,
  type RiddlesMode,
} from "../shared/index.js";
import { JokerIcon } from "./JokerIcon.js";
import { ensureRiddlesStyles, PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Fallback pack catalog (metadata only — never bundles riddles)              */
/* -------------------------------------------------------------------------- */

const FALLBACK_PACKS: ContentPackMeta[] = [
  {
    id: "riddles-classic-global",
    gameId: RIDDLES_GAME_ID,
    title: "Classic Brainteasers",
    description: "Timeless riddles about shadows, echoes, maps, and everyday mysteries.",
    category: "Global",
    isBuiltin: true,
    itemCount: 35,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "riddles-naija-folktale",
    gameId: RIDDLES_GAME_ID,
    title: "Naija Alo & Street Wit",
    description: "Authentic Nigerian Alo, folktale classics, and Lagos street wit.",
    category: "Nigeria",
    isBuiltin: true,
    itemCount: 32,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "riddles-wordplay-puns",
    gameId: RIDDLES_GAME_ID,
    title: "Wordplay & Puns",
    description: "Sly letter and word riddles where English itself is the punchline.",
    category: "Global",
    isBuiltin: true,
    itemCount: 34,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "riddles-lateral-trick",
    gameId: RIDDLES_GAME_ID,
    title: "Jester's Trick & Lateral",
    description: "Mischievous misdirection and lateral-thinking riddles.",
    category: "Global",
    isBuiltin: true,
    itemCount: 34,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "riddles-everyday-objects",
    gameId: RIDDLES_GAME_ID,
    title: "Everyday Objects",
    description: "Snappy object riddles built for Free-for-All speed rounds.",
    category: "Global",
    isBuiltin: true,
    itemCount: 34,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "riddles-naija-brainbusters",
    gameId: RIDDLES_GAME_ID,
    title: "Naija Brainbusters",
    description: "Clever medium-to-hard Naija culture and Afro-modern brainteasers.",
    category: "Nigeria",
    isBuiltin: true,
    itemCount: 30,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
];

/* -------------------------------------------------------------------------- */
/* Static option tables                                                       */
/* -------------------------------------------------------------------------- */

const MODE_OPTIONS: readonly {
  mode: RiddlesMode;
  title: string;
  subtitle: string;
  icon: LucideIcon;
}[] = [
  {
    mode: "solo",
    title: RIDDLES_MODE_LABELS.solo,
    subtitle: "One player vs the Joker",
    icon: User,
  },
  {
    mode: "turn_based",
    title: RIDDLES_MODE_LABELS.turn_based,
    subtitle: "Players rotate, steal on miss",
    icon: Repeat,
  },
  {
    mode: "teams",
    title: RIDDLES_MODE_LABELS.teams,
    subtitle: "Squads rotate, pass steals on miss",
    icon: UsersRound,
  },
  {
    mode: "free_for_all",
    title: RIDDLES_MODE_LABELS.free_for_all,
    subtitle: "Whole room races simultaneously",
    icon: Zap,
  },
];

const MODE_BLURBS: Record<RiddlesMode, string> = {
  solo: "Every riddle is an open solo challenge against the Joker's clock. Hints shave 30 pts off the solve.",
  turn_based:
    "Players take turns cracking riddles. A wrong guess, pass, or timeout opens a timed steal chance for the next player in line.",
  teams:
    "Squads take turns together. A miss or pass hands a steal chance to the next squad — huddles encouraged.",
  free_for_all:
    "Each riddle opens to the whole room at once. The fastest correct answer takes the points and a speed bonus.",
};

const RIDDLE_COUNT_OPTIONS = [5, 8, 10, 15, 20] as const;
const TURN_CLOCK_OPTIONS = [20, 35, 45, 60] as const;
const STEAL_CLOCK_OPTIONS = [15, 20, 30] as const;
const DIFFICULTY_OPTIONS: readonly RiddlesDifficultyFilter[] = [
  "all",
  "easy",
  "medium",
  "hard",
];
const DIFFICULTY_LABELS: Record<RiddlesDifficultyFilter, string> = {
  all: "All",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function includeNumberOption(
  base: readonly number[],
  current: number,
  min: number,
  max: number,
): number[] {
  const clamped = Number.isFinite(current) ? Math.round(current) : base[0] ?? min;
  if (!base.includes(clamped) && clamped >= min && clamped <= max) {
    return [...base, clamped].sort((a, b) => a - b);
  }
  return [...base];
}

function editionKeyOf(pack: ContentPackMeta): string {
  const raw = (pack.category ?? "").trim();
  if (!raw) return "General";
  const lower = raw.toLowerCase();
  if (lower.includes("niger") || lower.includes("naija")) return "Nigeria";
  if (lower.includes("global")) return "Global";
  return raw;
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
  teamCount: number,
  assignments?: Record<string, string | number>,
): Record<string, number> {
  const resolved: Record<string, number> = {};
  const safeCount = Math.max(1, teamCount);
  const counts = Array.from({ length: safeCount }, () => 0);
  for (const participantId of competingIds) {
    const target = parseTeamIndexValue(assignments?.[participantId], safeCount);
    if (target !== null) {
      resolved[participantId] = target;
      counts[target] = (counts[target] ?? 0) + 1;
    }
  }
  for (const participantId of competingIds) {
    if (resolved[participantId] !== undefined) continue;
    let smallest = 0;
    for (let i = 1; i < safeCount; i += 1) {
      if ((counts[i] ?? 0) < (counts[smallest] ?? 0)) smallest = i;
    }
    resolved[participantId] = smallest;
    counts[smallest] = (counts[smallest] ?? 0) + 1;
  }
  return resolved;
}

/* -------------------------------------------------------------------------- */
/* Presentational pieces                                                      */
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
    <div className="rdl-card" style={{ ...cardStyle, ...style }}>
      {children}
    </div>
  );
}

function SectionTitle({
  icon,
  title,
  hint,
  tone = PALETTE.accentStrong,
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
          className="rdl-wrap"
          style={{ fontWeight: 800, fontSize: 15, color: PALETTE.ink, lineHeight: 1.2 }}
        >
          {title}
        </div>
        {hint ? (
          <div
            className="rdl-wrap"
            style={{ fontSize: 12.5, color: PALETTE.muted, lineHeight: 1.35, marginTop: 2 }}
          >
            {hint}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ModeCard({
  active,
  disabled,
  onClick,
  icon: Icon,
  title,
  subtitle,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: LucideIcon;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      className="rdl-option"
      disabled={disabled}
      aria-pressed={active}
      aria-label={`${title} — ${subtitle}`}
      onClick={onClick}
      style={{
        padding: "11px 11px",
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        gap: 6,
        minWidth: 0,
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
        <span
          aria-hidden="true"
          style={{
            width: 28,
            height: 28,
            borderRadius: 9,
            background: active ? PALETTE.accent : PALETTE.card,
            color: active ? "#FFFFFF" : PALETTE.accentStrong,
            border: `1px solid ${active ? PALETTE.accent : PALETTE.border}`,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon size={16} />
        </span>
        <span
          className="rdl-wrap"
          style={{
            fontSize: 13.5,
            fontWeight: 800,
            color: PALETTE.ink,
            lineHeight: 1.15,
            minWidth: 0,
          }}
        >
          {title}
        </span>
      </span>
      <span
        className="rdl-wrap"
        style={{
          fontSize: 11.5,
          fontWeight: 600,
          color: PALETTE.muted,
          lineHeight: 1.3,
          minWidth: 0,
        }}
      >
        {subtitle}
      </span>
    </button>
  );
}

function PillGroup<T extends string | number>({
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
  format?: (value: T) => string;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      style={{ display: "flex", gap: 8, flexWrap: "wrap", minWidth: 0 }}
    >
      {options.map((option) => {
        const active = option === value;
        return (
          <button
            key={String(option)}
            type="button"
            className="rdl-btn rdl-tabular"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onSelect(option)}
            style={{
              flex: "1 1 auto",
              minHeight: 44,
              padding: "8px 10px",
              fontSize: 13.5,
              fontWeight: 800,
              whiteSpace: "nowrap",
              borderRadius: 12,
              background: active ? PALETTE.accentSoft : PALETTE.card,
              color: PALETTE.ink,
              border: `1.5px solid ${active ? PALETTE.accent : PALETTE.borderStrong}`,
              boxShadow: active
                ? `inset 0 0 0 1px ${PALETTE.accentBorder}`
                : "0 3px 0 rgba(30, 24, 20, 0.08)",
            }}
          >
            {format ? format(option) : String(option)}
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
      className="rdl-option"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 12px",
        minHeight: 52,
        width: "100%",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          background: checked ? PALETTE.accentSoft : PALETTE.card,
          color: checked ? PALETTE.accentStrong : PALETTE.muted,
          border: `1px solid ${checked ? PALETTE.accentBorder : PALETTE.border}`,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon size={16} />
      </span>
      <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
        <span
          className="rdl-wrap"
          style={{ display: "block", fontSize: 13.5, fontWeight: 800, color: PALETTE.ink }}
        >
          {title}
        </span>
        {hint ? (
          <span
            className="rdl-wrap"
            style={{
              display: "block",
              fontSize: 11.5,
              fontWeight: 600,
              color: PALETTE.muted,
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
          background: checked ? PALETTE.accent : PALETTE.borderStrong,
          border: `1px solid ${checked ? PALETTE.accent : PALETTE.border}`,
          position: "relative",
          flexShrink: 0,
          transition: "background 0.15s ease",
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
            boxShadow: "0 1px 2px rgba(0, 0, 0, 0.25)",
            transition: "left 0.15s ease",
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
        className="rdl-wrap"
        style={{
          fontSize: 12,
          color: PALETTE.muted,
          background: PALETTE.cardAlt,
          border: `1px solid ${PALETTE.border}`,
          borderRadius: 12,
          padding: "10px 12px",
          lineHeight: 1.45,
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
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))",
        gap: 10,
        minWidth: 0,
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
              borderRadius: 14,
              padding: 11,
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
              <span
                style={{
                  fontSize: 13.5,
                  fontWeight: 800,
                  minWidth: 0,
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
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
                    className="rdl-chip"
                    style={{
                      background: PALETTE.card,
                      color: PALETTE.ink,
                      borderColor: PALETTE.border,
                      padding: "3px 9px 3px 4px",
                      fontSize: 12,
                    }}
                  >
                    <AvatarBadge colorId={member.avatarColor} iconId={member.avatarIcon} size={20} />
                    <span className="rdl-wrap">{member.nickname}</span>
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
    padding: "9px 10px",
    fontSize: 12.5,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    fontFamily: "inherit",
    fontWeight: 800,
    background: active ? PALETTE.accentSoft : PALETTE.card,
    color: PALETTE.ink,
    border: `1.5px solid ${active ? PALETTE.accent : PALETTE.borderStrong}`,
    boxShadow: "none",
  });
  return (
    <div
      role="group"
      aria-label="Team source"
      style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
    >
      <button
        type="button"
        className="rdl-btn"
        disabled={disabled}
        aria-pressed={usingRoomTeams}
        onClick={() => onChange(true)}
        style={buttonStyle(usingRoomTeams)}
      >
        <Users size={15} /> Room Teams
      </button>
      <button
        type="button"
        className="rdl-btn"
        disabled={disabled}
        aria-pressed={!usingRoomTeams}
        onClick={() => onChange(false)}
        style={buttonStyle(!usingRoomTeams)}
      >
        <SlidersHorizontal size={15} /> Game-Specific Teams
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Setup Panel                                                                */
/* -------------------------------------------------------------------------- */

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
      className="rdl-input"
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
      style={{ minHeight: 44, padding: "8px 11px" }}
    />
  );
}

export function RiddlesSetupPanel({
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
}: GameSetupProps<RiddlesConfig>) {
  const [activeEdition, setActiveEdition] = useState<string>("All");

  useEffect(() => {
    ensureRiddlesStyles();
  }, []);

  // Track the newest config so two clicks in the same tick merge both patches.
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  const emitConfig = (next: RiddlesConfig) => {
    latestConfigRef.current = next;
    onChange(next);
  };

  const update = (patch: Partial<RiddlesConfig>) => {
    emitConfig({ ...latestConfigRef.current, ...patch });
  };

  const roomTeamsAvailable = roomTeams?.enabled === true;
  const usingRoomTeams = roomTeamsAvailable && config.useRoomTeams !== false;
  const competing = participants.filter((p) => !(p.isGm && p.gmMode === "moderating"));
  const isStealMode = config.mode === "turn_based" || config.mode === "teams";

  const configuredTeamCount = Math.max(2, Math.min(4, config.teamCount ?? 2));
  const teamDefs = TEAM_PRESETS.slice(0, configuredTeamCount).map(
    (preset: TeamPreset, index: number) => ({
      preset,
      index,
      name:
        config.teamNames?.[index]?.trim() ||
        preset.name ||
        RIDDLES_DEFAULT_TEAM_NAMES[index] ||
        `Team ${index + 1}`,
      hex: preset.hex,
      colorId: preset.colorId,
    }),
  );
  const resolvedAssignments = resolveAssignments(
    competing.map((p) => p.id),
    configuredTeamCount,
    config.teamAssignments,
  );

  const updateTeamName = (index: number, rawValue: string) => {
    if (!isGm) return;
    const trimmed = rawValue.trim().slice(0, 28);
    const current = latestConfigRef.current;
    const names = Array.from({ length: configuredTeamCount }, (_, i) => {
      if (i !== index) {
        return (
          current.teamNames?.[i]?.trim() ||
          TEAM_PRESETS[i]?.name ||
          RIDDLES_DEFAULT_TEAM_NAMES[i] ||
          `Team ${i + 1}`
        );
      }
      return trimmed.length > 0 ? trimmed : TEAM_PRESETS[i]?.name || `Team ${i + 1}`;
    });
    update({ teamNames: names });
  };

  const setTeamCount = (count: number) => {
    if (!isGm) return;
    const current = latestConfigRef.current;
    const nextNames = Array.from({ length: count }, (_, i) => {
      return (
        current.teamNames?.[i]?.trim() ||
        TEAM_PRESETS[i]?.name ||
        RIDDLES_DEFAULT_TEAM_NAMES[i] ||
        `Team ${i + 1}`
      );
    });
    const nextAssignments: Record<string, number> = {};
    for (const participant of competing) {
      const parsedIdx = parseTeamIndexValue(current.teamAssignments?.[participant.id], count);
      if (parsedIdx !== null) {
        nextAssignments[participant.id] = parsedIdx;
      }
    }
    update({
      teamCount: count,
      teamNames: nextNames,
      teamAssignments: nextAssignments,
    });
  };

  const cycleMemberTeam = (participantId: string) => {
    if (!isGm) return;
    if (configuredTeamCount <= 1) return;
    const liveAssignments = resolveAssignments(
      competing.map((p) => p.id),
      configuredTeamCount,
      latestConfigRef.current.teamAssignments,
    );
    const currentTeam = liveAssignments[participantId] ?? 0;
    const nextTeam = (currentTeam + 1) % configuredTeamCount;
    update({ teamAssignments: { ...liveAssignments, [participantId]: nextTeam } });
  };

  const autoShuffleTeams = () => {
    if (!isGm) return;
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
    const nextMap: Record<string, number> = {};
    shuffled.forEach((id, index) => {
      nextMap[id] = index % configuredTeamCount;
    });
    update({ teamAssignments: nextMap });
  };

  /* ------------------------------ Pack catalog ------------------------------ */

  const gamePacks = packs.filter((pack) => pack.gameId === RIDDLES_GAME_ID);
  const catalog = gamePacks.length > 0 ? gamePacks : FALLBACK_PACKS;
  const catalogIds = catalog.map((pack) => pack.id);

  const editionNames = (() => {
    const set = new Set<string>();
    for (const pack of catalog) set.add(editionKeyOf(pack));
    const ordered: string[] = [];
    for (const canonical of ["Nigeria", "Global"]) {
      if (set.has(canonical)) {
        ordered.push(canonical);
        set.delete(canonical);
      }
    }
    for (const name of [...set].sort((a, b) => a.localeCompare(b))) ordered.push(name);
    return ordered;
  })();
  const editionPills = ["All", ...editionNames];
  const resolvedEdition = editionPills.includes(activeEdition) ? activeEdition : "All";
  const filteredPacks =
    resolvedEdition === "All"
      ? catalog
      : catalog.filter((pack) => editionKeyOf(pack) === resolvedEdition);

  const implicitAllPacks = config.packIds.length === 0;
  const selectedPackIdSet = new Set(
    implicitAllPacks ? catalogIds : config.packIds.filter((id) => catalogIds.includes(id)),
  );
  const selectedPacks = catalog.filter((pack) => selectedPackIdSet.has(pack.id));
  const selectedPackCount = selectedPacks.length;
  const availableRiddleCount = selectedPacks.reduce((sum, pack) => sum + pack.itemCount, 0);
  const hasLimitedRiddlePool = isRiddlePoolLimited(
    config.riddleCount,
    availableRiddleCount,
  );
  const effectiveRiddleCount = resolveDealtRiddleCount(
    config.riddleCount,
    availableRiddleCount,
  );
  const availablePoolNote =
    availableRiddleCount === 1
      ? `1 riddle available in ${selectedPackCount === 1 ? "selected pack" : "selected packs"}`
      : `${availableRiddleCount} riddles available in ${selectedPackCount === 1 ? "selected pack" : "selected packs"}`;

  const togglePack = (packId: string) => {
    if (!isGm) return;
    const current = latestConfigRef.current;
    const currentIds =
      current.packIds.length === 0
        ? [...catalogIds]
        : current.packIds.filter((id) => catalogIds.includes(id));
    const selected = currentIds.includes(packId);
    if (selected && currentIds.length <= 1) return;
    const next = selected
      ? currentIds.filter((id) => id !== packId)
      : [...currentIds, packId];
    const allSelected = catalogIds.length > 0 && catalogIds.every((id) => next.includes(id));
    update({ packIds: allSelected ? [] : next });
  };

  const resetDefaults = () => {
    if (!isGm) return;
    emitConfig({
      ...RIDDLES_DEFAULT_CONFIG,
      packIds: [],
      teamNames: [...RIDDLES_DEFAULT_TEAM_NAMES],
      teamAssignments: {},
    });
    setActiveEdition("All");
  };

  /* -------------------------------- Cards --------------------------------- */

  const modeCard = (
    <>
      <Card>
        <SectionTitle
          icon={<JokerIcon size={17} />}
          title="Game Mode"
          hint="Pick how the room answers riddles and steals the spotlight."
        />
        <div
          role="group"
          aria-label="Game mode"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 9,
          }}
        >
          {MODE_OPTIONS.map((option) => (
            <ModeCard
              key={option.mode}
              active={config.mode === option.mode}
              disabled={!isGm}
              onClick={() => update({ mode: option.mode })}
              icon={option.icon}
              title={option.title}
              subtitle={option.subtitle}
            />
          ))}
        </div>
        <div
          className="rdl-wrap"
          style={{
            fontSize: 12.5,
            lineHeight: 1.45,
            fontWeight: 600,
            color: PALETTE.inkSoft,
            background: PALETTE.accentSoft,
            border: `1px solid ${PALETTE.accentBorder}`,
            borderRadius: 12,
            padding: "9px 11px",
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
          }}
        >
          <BookOpen size={14} style={{ flexShrink: 0, marginTop: 2, color: PALETTE.accentStrong }} />
          <span>{MODE_BLURBS[config.mode]}</span>
        </div>
      </Card>

      {config.mode === "teams" ? (
        <Card>
          <SectionTitle
            icon={<UsersRound size={17} />}
            title="Squads"
            hint="Squads rotate together — a miss or pass opens a steal chance for the next squad."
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
                className="rdl-wrap"
                style={{
                  fontSize: 12,
                  lineHeight: 1.45,
                  fontWeight: 600,
                  color: PALETTE.inkSoft,
                  background: PALETTE.cobaltSoft,
                  border: `1px solid ${PALETTE.cobaltBorder}`,
                  borderRadius: 12,
                  padding: "8px 10px",
                }}
              >
                Synced with Room-Wide Teams. Edit teams in the Room Lobby, or switch to
                Game-Specific Teams to customize just this game.
              </div>
              <RoomTeamsPreview teams={roomTeams?.teams ?? []} participants={participants} />
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <PillGroup<number>
                    options={[2, 3, 4]}
                    value={configuredTeamCount}
                    disabled={!isGm}
                    onSelect={setTeamCount}
                    format={(count) => `${count} Squads`}
                    ariaLabel="Number of squads"
                  />
                </div>
                <button
                  type="button"
                  className="rdl-btn rdl-btn-ghost"
                  disabled={!isGm}
                  onClick={autoShuffleTeams}
                  style={{ padding: "8px 11px", fontSize: 12, minHeight: 44, flexShrink: 0 }}
                >
                  <Shuffle size={14} /> Auto-shuffle
                </button>
              </div>

              {competing.length < 2 ? (
                <div
                  className="rdl-wrap"
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: PALETTE.ink,
                    background: PALETTE.goldSoft,
                    border: `1px solid ${PALETTE.goldBorder}`,
                    borderRadius: 12,
                    padding: "8px 10px",
                    lineHeight: 1.45,
                  }}
                >
                  {competing.length === 0
                    ? "Waiting for competing players to join — late joiners fill the smallest squad."
                    : "Only 1 competing player so far — squads work best with 2 or more, but you can still start."}
                </div>
              ) : null}

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))",
                  gap: 10,
                  minWidth: 0,
                }}
              >
                {teamDefs.map((team, index) => {
                  const members = competing.filter(
                    (p) => resolvedAssignments[p.id] === team.index,
                  );
                  return (
                    <div
                      key={team.preset.id}
                      style={{
                        background: PALETTE.cardAlt,
                        border: `1px solid ${PALETTE.border}`,
                        borderTop: `4px solid ${team.hex}`,
                        borderRadius: 14,
                        padding: 11,
                        display: "flex",
                        flexDirection: "column",
                        gap: 9,
                        minWidth: 0,
                      }}
                    >
                      <TeamNameInput
                        value={team.name}
                        ariaLabel={`Riddle Me This squad ${index + 1} name`}
                        disabled={!isGm}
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
                                className="rdl-btn"
                                disabled={!isGm}
                                onClick={() => cycleMemberTeam(member.id)}
                                title="Tap to move to the next squad"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  padding: "4px 10px 4px 5px",
                                  minHeight: 44,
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
                                <span className="rdl-wrap">{member.nickname}</span>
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
      ) : null}
    </>
  );

  const riddleCountOptions = includeNumberOption(
    RIDDLE_COUNT_OPTIONS,
    config.riddleCount,
    3,
    25,
  );
  const turnClockOptions = includeNumberOption(TURN_CLOCK_OPTIONS, config.turnSeconds, 10, 90);
  const stealClockOptions = includeNumberOption(STEAL_CLOCK_OPTIONS, config.stealSeconds, 8, 45);

  const rulesCard = (
    <>
      <Card>
        <SectionTitle
          icon={<ListChecks size={17} />}
          title="Riddle Count"
          hint="How many riddles the Joker will deal this round."
        />
        <PillGroup<number>
          options={riddleCountOptions}
          value={config.riddleCount}
          disabled={!isGm}
          onSelect={(riddleCount) => update({ riddleCount })}
          format={(count) => String(count)}
          ariaLabel="Riddle count"
        />
        <div
          className="rdl-wrap rdl-tabular"
          style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}
        >
          {effectiveRiddleCount} {effectiveRiddleCount === 1 ? "riddle" : "riddles"} in the
          round
          {hasLimitedRiddlePool ? ` · ${availablePoolNote}` : ""}
        </div>
      </Card>

      <Card>
        <SectionTitle
          icon={<Timer size={17} />}
          title="Clocks"
          hint={
            isStealMode
              ? "The turn clock runs on every riddle; the steal clock opens after a miss or pass."
              : "The countdown each player gets to crack the riddle."
          }
        />

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Clock size={13} color={PALETTE.muted} />
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              Turn Clock
            </span>
          </div>
          <PillGroup<number>
            options={turnClockOptions}
            value={config.turnSeconds}
            disabled={!isGm}
            onSelect={(turnSeconds) => update({ turnSeconds })}
            format={(seconds) => `${seconds}s`}
            ariaLabel="Turn clock"
          />
        </div>

        {isStealMode ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Zap size={13} color={PALETTE.muted} />
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: PALETTE.muted,
                }}
              >
                Steal Clock
              </span>
            </div>
            <PillGroup<number>
              options={stealClockOptions}
              value={config.stealSeconds}
              disabled={!isGm}
              onSelect={(stealSeconds) => update({ stealSeconds })}
              format={(seconds) => `${seconds}s`}
              ariaLabel="Steal clock"
            />
            <div
              className="rdl-wrap"
              style={{ fontSize: 12, lineHeight: 1.4, fontWeight: 600, color: PALETTE.muted }}
            >
              Time each stealer gets after a miss or pass.
            </div>
          </div>
        ) : null}
      </Card>

      <Card>
        <SectionTitle
          icon={<Gauge size={17} />}
          title="Difficulty & Hints"
          hint="Filter riddle difficulty, or turn off hints for a tougher trial."
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Difficulty
          </div>
          <PillGroup<RiddlesDifficultyFilter>
            options={DIFFICULTY_OPTIONS}
            value={config.difficulty}
            disabled={!isGm}
            onSelect={(difficulty) => update({ difficulty })}
            format={(value) => DIFFICULTY_LABELS[value]}
            ariaLabel="Riddle difficulty"
          />
        </div>
        <ToggleRow
          checked={config.hintsEnabled}
          disabled={!isGm}
          onChange={(hintsEnabled) => update({ hintsEnabled })}
          icon={Lightbulb}
          title="Allow Hints (-30 pts)"
          hint="Players can reveal a Joker's Clue during a riddle for 30 pts off the solve."
        />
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
            icon={<Layers size={17} />}
            title="Riddle Packs"
            hint="Choose which decks the Joker may draw from. All packs are on by default."
          />
        </div>
        {onOpenPackEditor ? (
          <button
            type="button"
            className="rdl-btn rdl-btn-ghost"
            onClick={() => onOpenPackEditor(RIDDLES_GAME_ID)}
            style={{ padding: "8px 11px", fontSize: 12, minHeight: 44, flexShrink: 0 }}
          >
            <Layers size={14} /> Pack Workshop
          </button>
        ) : null}
      </div>

      {catalog.length === 0 ? (
        <div
          className="rdl-wrap"
          style={{
            fontSize: 12.5,
            lineHeight: 1.45,
            fontWeight: 600,
            color: PALETTE.muted,
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 12,
            padding: "10px 12px",
          }}
        >
          No riddle packs registered yet. Open Pack Workshop to build a custom deck — the Joker
          will shuffle the built-in packs as soon as they load.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              Edition
            </div>
            <div
              role="group"
              aria-label="Pack edition"
              style={{ display: "flex", gap: 8, flexWrap: "wrap", minWidth: 0 }}
            >
              {editionPills.map((name) => {
                const active = resolvedEdition === name;
                return (
                  <button
                    key={name}
                    type="button"
                    className="rdl-btn rdl-wrap"
                    aria-pressed={active}
                    onClick={() => setActiveEdition(name)}
                    style={{
                      padding: "8px 12px",
                      minHeight: 44,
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
              gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 158px), 1fr))",
              gap: 10,
              minWidth: 0,
            }}
          >
            {filteredPacks.map((pack) => {
              const selected = selectedPackIdSet.has(pack.id);
              return (
                <button
                  key={pack.id}
                  type="button"
                  className="rdl-option"
                  disabled={!isGm}
                  aria-pressed={selected}
                  onClick={() => togglePack(pack.id)}
                  style={{
                    padding: "11px 11px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "stretch",
                    justifyContent: "flex-start",
                    gap: 5,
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
                    <span
                      className="rdl-wrap"
                      style={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.2 }}
                    >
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
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      flexWrap: "wrap",
                      minWidth: 0,
                    }}
                  >
                    <span
                      className="rdl-chip"
                      style={{
                        background: PALETTE.card,
                        color: PALETTE.ink,
                        borderColor: PALETTE.border,
                        padding: "2px 7px",
                        fontSize: 10,
                        fontWeight: 800,
                      }}
                    >
                      {editionKeyOf(pack)}
                    </span>
                    <span
                      className="rdl-wrap rdl-tabular"
                      style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}
                    >
                      {pack.itemCount} {pack.itemCount === 1 ? "riddle" : "riddles"}
                    </span>
                  </div>
                  {!pack.isBuiltin ? (
                    <span
                      className="rdl-chip"
                      style={{
                        alignSelf: "flex-start",
                        background: PALETTE.cobaltSoft,
                        color: PALETTE.cobalt,
                        borderColor: PALETTE.cobaltBorder,
                        padding: "2px 8px",
                        fontSize: 10,
                        marginTop: 1,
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
            className="rdl-wrap rdl-tabular"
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
            {selectedPackCount} of {catalog.length}{" "}
            {catalog.length === 1 ? "pack" : "packs"} selected · {availableRiddleCount} riddles in
            the shuffle
          </div>
        </>
      )}
    </Card>
  );

  /* -------------------------------- Summary -------------------------------- */

  const modeLabel = RIDDLES_MODE_LABELS[config.mode] ?? config.mode;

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
        className="rdl-chip"
        style={{
          background: PALETTE.accentSoft,
          color: PALETTE.accentStrong,
          borderColor: PALETTE.accentBorder,
        }}
      >
        <JokerIcon size={12} /> {modeLabel}
      </span>
      <span
        className="rdl-chip rdl-tabular"
        style={{ background: PALETTE.card, color: PALETTE.ink, borderColor: PALETTE.border }}
      >
        <ListChecks size={12} /> {effectiveRiddleCount}{" "}
        {effectiveRiddleCount === 1 ? "riddle" : "riddles"}
        {hasLimitedRiddlePool ? ` (${availableRiddleCount} available)` : ""}
      </span>
      <span
        className="rdl-chip rdl-tabular"
        style={{ background: PALETTE.card, color: PALETTE.ink, borderColor: PALETTE.border }}
      >
        <Timer size={12} /> {config.turnSeconds}s
        {isStealMode ? ` · steal ${config.stealSeconds}s` : ""}
      </span>
      <span
        className="rdl-chip"
        style={{ background: PALETTE.card, color: PALETTE.ink, borderColor: PALETTE.border }}
      >
        <Gauge size={12} /> {DIFFICULTY_LABELS[config.difficulty]}
      </span>
      <span
        className="rdl-chip"
        style={{ background: PALETTE.card, color: PALETTE.ink, borderColor: PALETTE.border }}
      >
        <Lightbulb size={12} /> {config.hintsEnabled ? "Hints on" : "No hints"}
      </span>
      {catalog.length > 0 ? (
        <span
          className="rdl-chip rdl-tabular"
          style={{ background: PALETTE.card, color: PALETTE.ink, borderColor: PALETTE.border }}
        >
          <Layers size={12} /> {selectedPackCount} {selectedPackCount === 1 ? "pack" : "packs"}
        </span>
      ) : null}
    </div>
  );

  const steps: SetupWizardStep[] = [
    {
      id: "mode",
      shortLabel: "Mode",
      title: "Game Mode",
      subtitle: "Solo, Turn-by-Turn, Group Steals, or Free-for-All.",
      content: modeCard,
    },
    {
      id: "rules",
      shortLabel: "Rules",
      title: "Pacing & Difficulty",
      subtitle: "Set the riddle count, clocks, difficulty, and hint rules.",
      content: rulesCard,
    },
    {
      id: "packs",
      shortLabel: "Packs",
      title: "Riddle Packs",
      subtitle: "Pick which decks the Joker draws from.",
      content: packsCard,
    },
  ];

  const headerAction = isGm ? (
    <button
      type="button"
      className="rdl-btn rdl-btn-ghost"
      onClick={resetDefaults}
      title="Reset to default settings"
      style={{ padding: "8px 10px", fontSize: 12, minHeight: 44 }}
    >
      <RotateCcw size={13} /> Reset
    </button>
  ) : undefined;

  return (
    <div className="rdl-scope" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SetupWizard
        accentColor="#6B3FA0"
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

export const SetupPanel = RiddlesSetupPanel;
