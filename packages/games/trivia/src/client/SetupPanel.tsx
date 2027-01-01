import type { GameSetupProps } from "@raucous/game-sdk";
import { SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import type { ContentPackMeta, ParticipantPublic, RoomTeam, TeamPreset } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import {
  Brain,
  Briefcase,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Eye,
  FlaskConical,
  Flame,
  Globe2,
  Layers,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trophy,
  User,
  Users,
  UtensilsCrossed,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import {
  TRIVIA_BUILTIN_SUBCATEGORIES,
  TRIVIA_GAME_ID,
  normalizeSubcategory,
  subcategoryKey,
  type TriviaConfig,
} from "../shared";
import {
  AvatarBadge,
  FONT_BODY,
  Keyframes,
  Pill,
  WARM,
} from "./ui";

/* -------------------------------------------------------------------------- */
/* Fallback pack catalog (metadata only — never bundles question answers)     */
/* -------------------------------------------------------------------------- */

const FALLBACK_PACKS: ContentPackMeta[] = [
  {
    id: "builtin-trivia-nigeria",
    gameId: TRIVIA_GAME_ID,
    title: "Naija & Beyond",
    description:
      "History, Afrobeats, Nollywood, cuisine, states, sports, and iconic Nigerian culture.",
    category: "Nigerian Trivia",
    isBuiltin: true,
    itemCount: 35,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-trivia-naira-history",
    gameId: TRIVIA_GAME_ID,
    title: "Naira, Leaders & Heritage",
    description:
      "Nigerian Naira banknotes, currency history, founding icons, historic kingdoms, and national heritage.",
    category: "Nigerian Trivia",
    isBuiltin: true,
    itemCount: 33,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-trivia-naija-pop",
    gameId: TRIVIA_GAME_ID,
    title: "Naija Pop, Afrobeats & Culture",
    description:
      "Afrobeats milestones, Nollywood hits, Nigerian slang, cuisine, sports legends, and modern Naija culture.",
    category: "Nigerian Trivia",
    isBuiltin: true,
    itemCount: 35,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-trivia-movies",
    gameId: TRIVIA_GAME_ID,
    title: "Silver Screen & Pop",
    description: "Big-screen classics, quotable lines and comfort-TV favourites.",
    category: "Movies & TV",
    isBuiltin: true,
    itemCount: 35,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-trivia-occupations",
    gameId: TRIVIA_GAME_ID,
    title: "Tools of the Trade",
    description:
      "Professions, workplace jargon, iconic uniforms, and surprising facts about how people earn a living.",
    category: "Occupations & Careers",
    isBuiltin: true,
    itemCount: 33,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-trivia-general",
    gameId: TRIVIA_GAME_ID,
    title: "Clubhouse Classics",
    description: "Crowd-pleasing general knowledge classics to warm up any table.",
    category: "General Knowledge",
    isBuiltin: true,
    itemCount: 30,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-trivia-science",
    gameId: TRIVIA_GAME_ID,
    title: "Weird Science & Tech",
    description: "Space, atoms, code and the myths that refuse to die.",
    category: "Science & Tech",
    isBuiltin: true,
    itemCount: 30,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-trivia-world",
    gameId: TRIVIA_GAME_ID,
    title: "Atlas & Appetite",
    description: "Capitals, rivers and the dishes that define a place.",
    category: "World & Food",
    isBuiltin: true,
    itemCount: 30,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-trivia-music-sports",
    gameId: TRIVIA_GAME_ID,
    title: "Anthems & Arenas",
    description: "Stadium chants, chart-toppers and record-breaking feats.",
    category: "Music & Sports",
    isBuiltin: true,
    itemCount: 30,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
  },
];

/* -------------------------------------------------------------------------- */
/* Subcategory themes & grouping                                              */
/* -------------------------------------------------------------------------- */

interface SubcategoryTheme {
  icon: LucideIcon;
  color: string;
  soft: string;
  border: string;
}

const SUBCATEGORY_THEMES: Record<string, SubcategoryTheme> = {
  "nigerian trivia": {
    icon: Globe2,
    color: WARM.sage,
    soft: WARM.sageSoft,
    border: "#BFE1D5",
  },
  "movies & tv": {
    icon: Clapperboard,
    color: WARM.terracotta,
    soft: WARM.terracottaSoft,
    border: "#F1C7BA",
  },
  "occupations & careers": {
    icon: Briefcase,
    color: WARM.cobalt,
    soft: WARM.cobaltSoft,
    border: "#C4D5EF",
  },
  "general knowledge": {
    icon: Brain,
    color: "#A67512",
    soft: WARM.ochreSoft,
    border: "#EFDCAE",
  },
  "science & tech": {
    icon: FlaskConical,
    color: WARM.plum,
    soft: WARM.plumSoft,
    border: "#E3C3D6",
  },
  "world & food": {
    icon: UtensilsCrossed,
    color: "#1F7A8C",
    soft: "#E0F2F5",
    border: "#BCE0E7",
  },
  "music & sports": {
    icon: Trophy,
    color: "#5B4B8A",
    soft: "#EAE7F5",
    border: "#CBC4E4",
  },
};

const DEFAULT_THEME: SubcategoryTheme = {
  icon: Sparkles,
  color: WARM.stone,
  soft: WARM.cream,
  border: WARM.border,
};

function themeForSubcategory(key: string): SubcategoryTheme {
  return SUBCATEGORY_THEMES[key] ?? DEFAULT_THEME;
}

interface SubcategoryGroup {
  key: string;
  name: string;
  packs: ContentPackMeta[];
  totalQuestions: number;
  allCustom: boolean;
}

function buildSubcategoryGroups(packs: ContentPackMeta[]): SubcategoryGroup[] {
  const groups = new Map<string, SubcategoryGroup>();
  for (const pack of packs) {
    const name = normalizeSubcategory(pack.category ?? "");
    const key = subcategoryKey(name);
    let group = groups.get(key);
    if (!group) {
      group = { key, name, packs: [], totalQuestions: 0, allCustom: true };
      groups.set(key, group);
    }
    group.packs.push(pack);
    group.totalQuestions += pack.itemCount;
    if (pack.isBuiltin) {
      group.allCustom = false;
    }
  }

  const builtinOrder = new Map<string, number>(
    TRIVIA_BUILTIN_SUBCATEGORIES.map((name, index) => [subcategoryKey(name), index]),
  );
  return [...groups.values()].sort((a, b) => {
    const ai = builtinOrder.get(a.key);
    const bi = builtinOrder.get(b.key);
    if (ai !== undefined && bi !== undefined) return ai - bi;
    if (ai !== undefined) return -1;
    if (bi !== undefined) return 1;
    return a.name.localeCompare(b.name);
  });
}

const QUESTION_COUNT_CHIPS = [5, 10, 15, 20, 30, 50];
const TIMER_CHIPS = [10, 15, 20, 30, 45, 60];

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
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 32,
          height: 32,
          borderRadius: 10,
          background: WARM.terracottaSoft,
          color: WARM.terracotta,
        }}
      >
        {icon}
      </span>
      <div>
        <div style={{ fontFamily: FONT_BODY, fontWeight: 800, fontSize: 15, color: WARM.espresso }}>
          {title}
        </div>
        {hint ? (
          <div style={{ fontFamily: FONT_BODY, fontSize: 12.5, color: WARM.stone }}>{hint}</div>
        ) : null}
      </div>
    </div>
  );
}

function ToggleRow({
  icon,
  title,
  description,
  checked,
  disabled,
  onToggle,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 14px",
        borderRadius: 16,
        border: `1px solid ${WARM.border}`,
        background: WARM.cream,
      }}
    >
      <span style={{ color: WARM.terracotta, display: "inline-flex", flexShrink: 0 }}>{icon}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: FONT_BODY, fontWeight: 800, fontSize: 14, color: WARM.espresso }}>
          {title}
        </div>
        <div style={{ fontFamily: FONT_BODY, fontSize: 12.5, color: WARM.stone, lineHeight: 1.35 }}>
          {description}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        disabled={disabled}
        className="trivia-touch-btn"
        onClick={onToggle}
        style={{
          flexShrink: 0,
          width: 56,
          height: 40,
          minHeight: 40,
          borderRadius: 999,
          border: "none",
          padding: 0,
          background: "transparent",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: disabled ? "default" : "pointer",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 50,
            height: 30,
            borderRadius: 999,
            padding: 3,
            background: checked ? WARM.sage : WARM.borderStrong,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: checked ? "flex-end" : "flex-start",
            transition: "background-color 160ms ease",
          }}
        >
          <span
            style={{
              width: 24,
              height: 24,
              borderRadius: "50%",
              background: WARM.card,
              boxShadow: "0 1px 3px rgba(31,26,23,0.25)",
              display: "block",
            }}
          />
        </span>
      </button>
    </div>
  );
}

function ChipRow({
  options,
  value,
  disabled,
  onSelect,
  suffix,
}: {
  options: number[];
  value: number;
  disabled: boolean;
  onSelect: (value: number) => void;
  suffix?: string;
}) {
  const values = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {values.map((option) => {
        const selected = option === value;
        return (
          <button
            key={option}
            type="button"
            className={selected ? "trivia-touch-btn trivia-chip-selected" : "trivia-touch-btn"}
            disabled={disabled}
            onClick={() => onSelect(option)}
            aria-pressed={selected}
            style={{
              minHeight: 42,
              padding: "8px 14px",
              borderRadius: 12,
              fontFamily: FONT_BODY,
              fontWeight: 800,
              fontSize: 14,
              fontVariantNumeric: "tabular-nums",
              border: `1.5px solid ${selected ? WARM.terracotta : WARM.border}`,
              background: selected ? WARM.terracottaSoft : WARM.card,
              color: selected ? undefined : WARM.espresso,
              boxShadow: selected ? "inset 0 0 0 1px rgba(224,90,58,0.25)" : "none",
            }}
          >
            {option}
            {suffix ? <span style={{ fontWeight: 600, fontSize: 12 }}> {suffix}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

const cardStyle: CSSProperties = {
  background: WARM.card,
  border: `1px solid ${WARM.border}`,
  borderRadius: 20,
  padding: 18,
  boxShadow: "0 10px 28px rgba(31, 26, 23, 0.05)",
};

const quickPillStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  minHeight: 40,
  padding: "8px 14px",
  borderRadius: 999,
  border: `1px solid ${WARM.border}`,
  background: WARM.cream,
  color: WARM.espresso,
  fontFamily: FONT_BODY,
  fontWeight: 800,
  fontSize: 12.5,
};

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
          color: WARM.stone,
          background: WARM.cream,
          border: `1px solid ${WARM.border}`,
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
              background: WARM.cream,
              border: `1px solid ${WARM.border}`,
              borderTop: `4px solid ${swatch.hex}`,
              borderRadius: 16,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 8,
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
                <span style={{ fontSize: 12, color: WARM.stone }}>No players yet</span>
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
                      background: WARM.card,
                      border: `1.5px solid ${WARM.border}`,
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    <AvatarBadge colorId={member.avatarColor} iconId={member.avatarIcon} size={22} />
                    {member.nickname}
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
    fontFamily: FONT_BODY,
    fontWeight: 800,
    background: active ? WARM.terracottaSoft : WARM.card,
    color: WARM.espresso,
    border: `1.5px solid ${active ? WARM.terracotta : WARM.borderStrong}`,
  });
  return (
    <div role="group" aria-label="Team source" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      <button
        type="button"
        className="trivia-touch-btn"
        disabled={disabled}
        aria-pressed={usingRoomTeams}
        onClick={() => onChange(true)}
        style={buttonStyle(usingRoomTeams)}
      >
        <Users size={16} /> Room Teams
      </button>
      <button
        type="button"
        className="trivia-touch-btn"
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
}: GameSetupProps<TriviaConfig>) {
  const [fineTuneOpen, setFineTuneOpen] = useState(false);
  const [mixCursor, setMixCursor] = useState(0);
  const [teamNameDrafts, setTeamNameDrafts] = useState<Record<number, string>>({});
  // Track the newest config so two clicks in the same tick merge both patches.
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  const emitConfig = (next: TriviaConfig) => {
    latestConfigRef.current = next;
    onChange(next);
  };

  const update = (patch: Partial<TriviaConfig>) => {
    emitConfig({ ...latestConfigRef.current, ...patch });
  };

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
  }, [roomTeamsAvailable, isGm]);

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
  const teamNameValue = (index: number, fallback: string): string => {
    const draft = teamNameDrafts[index];
    if (draft !== undefined) return draft;
    return config.teamNames?.[index]?.trim() || fallback;
  };
  const activeTeamIds = teamDefs.slice(0, effectiveTeamCount).map((t) => t.id);
  const resolvedAssignments = resolveAssignments(
    competing.map((p) => p.id),
    activeTeamIds.length > 0 ? activeTeamIds : teamDefs.map((t) => t.id),
    config.teamAssignments,
  );

  const setPlayMode = (mode: TriviaConfig["mode"]) => {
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

  const catalog =
    packs.length > 0 ? packs.filter((pack) => pack.gameId === TRIVIA_GAME_ID || pack.isBuiltin) : FALLBACK_PACKS;
  const visiblePacks = catalog.length > 0 ? catalog : packs.length > 0 ? packs : FALLBACK_PACKS;
  const groups = buildSubcategoryGroups(visiblePacks);

  const selectedSubKeys = new Set(config.subcategories.map(subcategoryKey));
  const selectedPackIdSet = new Set(config.packIds);

  function isPackSelected(pack: ContentPackMeta, group: SubcategoryGroup): boolean {
    const current = latestConfigRef.current;
    const subKeys = new Set(current.subcategories.map(subcategoryKey));
    return subKeys.has(group.key) || current.packIds.includes(pack.id);
  }

  function groupSelectionState(group: SubcategoryGroup): "all" | "partial" | "none" {
    const current = latestConfigRef.current;
    const subKeys = new Set(current.subcategories.map(subcategoryKey));
    if (subKeys.has(group.key)) return "all";
    const selectedCount = group.packs.filter((pack) => current.packIds.includes(pack.id)).length;
    if (selectedCount === 0) return "none";
    return selectedCount === group.packs.length ? "all" : "partial";
  }

  const selectedPacks = visiblePacks.filter((pack) => {
    const key = subcategoryKey(normalizeSubcategory(pack.category ?? ""));
    return selectedSubKeys.has(key) || selectedPackIdSet.has(pack.id);
  });
  const selectedGroups = groups.filter((group) => groupSelectionState(group) !== "none");
  const selectedSubcategoryCount = selectedGroups.length;
  // Mirror the server's fallback: when nothing is selected, the General
  // Knowledge pack (or the first available pack) is what actually gets played,
  // so the pool summary must not claim "0 in pool" (R5-21).
  const generalKey = subcategoryKey("General Knowledge");
  const fallbackPoolPack =
    visiblePacks.find((pack) => pack.id === "builtin-trivia-general") ??
    visiblePacks.find(
      (pack) => subcategoryKey(normalizeSubcategory(pack.category ?? "")) === generalKey,
    ) ??
    visiblePacks[0];
  const selectedQuestions = selectedPacks.reduce((sum, pack) => sum + pack.itemCount, 0);
  const availableQuestions =
    selectedSubcategoryCount === 0 && selectedPacks.length === 0
      ? (fallbackPoolPack?.itemCount ?? 0)
      : selectedQuestions;

  function toggleSubcategory(group: SubcategoryGroup) {
    if (!isGm) return;
    const current = latestConfigRef.current;
    const state = groupSelectionState(group);
    const groupPackIds = new Set(group.packs.map((pack) => pack.id));
    const nextPackIds = current.packIds.filter((id) => !groupPackIds.has(id));
    const nextSubcategories = current.subcategories.filter(
      (name) => subcategoryKey(name) !== group.key,
    );
    if (state === "all") {
      update({ subcategories: nextSubcategories, packIds: nextPackIds });
    } else {
      update({
        subcategories: [...nextSubcategories, group.name],
        packIds: nextPackIds,
      });
    }
  }

  function togglePack(pack: ContentPackMeta, group: SubcategoryGroup) {
    if (!isGm) return;
    const current = latestConfigRef.current;
    const groupPackIds = new Set(group.packs.map((p) => p.id));
    const selectedIds = group.packs.filter((p) => isPackSelected(p, group)).map((p) => p.id);
    const currentlySelected = isPackSelected(pack, group);
    const nextGroupSelected = currentlySelected
      ? selectedIds.filter((id) => id !== pack.id)
      : [...selectedIds, pack.id];

    const nextSubcategories = current.subcategories.filter(
      (name) => subcategoryKey(name) !== group.key,
    );
    const basePackIds = current.packIds.filter((id) => !groupPackIds.has(id));

    if (nextGroupSelected.length === group.packs.length) {
      update({
        subcategories: [...nextSubcategories, group.name],
        packIds: basePackIds,
      });
    } else {
      update({
        subcategories: nextSubcategories,
        packIds: [...basePackIds, ...nextGroupSelected],
      });
    }
  }

  function selectAllSubcategories() {
    if (!isGm) return;
    update({
      subcategories: groups.map((group) => group.name),
      packIds: [],
    });
  }

  function selectMixThree() {
    if (!isGm) return;
    if (groups.length === 0) return;
    if (groups.length <= 3) {
      update({
        subcategories: groups.map((group) => group.name),
        packIds: [],
      });
      return;
    }
    const picks: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const group = groups[(mixCursor + i) % groups.length];
      if (group) picks.push(group.name);
    }
    setMixCursor((mixCursor + 3) % groups.length);
    update({ subcategories: picks, packIds: [] });
  }

  function clearSubcategories() {
    if (!isGm) return;
    update({ subcategories: [], packIds: [] });
  }

  const poolHint =
    selectedSubcategoryCount > 0
      ? `${selectedSubcategoryCount} ${selectedSubcategoryCount === 1 ? "category" : "categories"} · ${availableQuestions} questions in pool`
      : "Nothing selected — General Knowledge will be used as a fallback.";

  const modeLabel = config.mode === "teams" ? "Squads" : "Individuals";

  const summary = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexWrap: "wrap",
        gap: 6,
        background: WARM.card,
        border: `1px solid ${WARM.border}`,
        borderRadius: 16,
        padding: "10px 12px",
      }}
    >
      <Pill tone="sage">
        <Layers size={12} /> {config.questionCount} questions
      </Pill>
      <Pill tone="accent">
        <Timer size={12} /> {config.timePerQuestionSec}s each
      </Pill>
      <Pill tone="neutral">
        <Sparkles size={12} /> {availableQuestions} in pool
      </Pill>
      <Pill tone="neutral">
        <Users size={12} /> {modeLabel}
      </Pill>
    </div>
  );

  const steps: SetupWizardStep[] = [
    {
      id: "categories",
      shortLabel: "Topics",
      title: "Categories & Decks",
      subtitle: "Pick categories or fine-tune individual packs.",
      content: (
        <>
          {/* Subcategory selection */}
          <div style={cardStyle}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <SectionTitle
                icon={<Layers size={17} />}
                title="Trivia Categories"
                hint={poolHint}
              />
              {onOpenPackEditor ? (
                <button
                  type="button"
                  className="trivia-touch-btn"
                  disabled={!isGm}
                  onClick={() => onOpenPackEditor(TRIVIA_GAME_ID)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    minHeight: 40,
                    padding: "8px 12px",
                    borderRadius: 12,
                    border: `1px solid ${WARM.border}`,
                    background: "transparent",
                    color: WARM.stone,
                    fontWeight: 800,
                    fontSize: 12.5,
                    fontFamily: FONT_BODY,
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
                marginBottom: 12,
              }}
            >
              <button
                type="button"
                className="trivia-touch-btn"
                disabled={!isGm}
                onClick={selectAllSubcategories}
                style={quickPillStyle}
              >
                <Check size={13} /> Select All
              </button>
              <button
                type="button"
                className="trivia-touch-btn"
                disabled={!isGm}
                onClick={selectMixThree}
                style={quickPillStyle}
              >
                <Sparkles size={13} /> Mix 3
              </button>
              <button
                type="button"
                className="trivia-touch-btn"
                disabled={!isGm}
                onClick={clearSubcategories}
                style={quickPillStyle}
              >
                Clear
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 195px), 1fr))",
                gap: 10,
              }}
            >
              {groups.map((group) => {
                const state = groupSelectionState(group);
                const selected = state !== "none";
                const theme = themeForSubcategory(group.key);
                const Icon = theme.icon;
                const packLabel = `${group.packs.length} ${group.packs.length === 1 ? "pack" : "packs"}`;
                return (
                  <button
                    key={group.key}
                    type="button"
                    className="trivia-touch-btn"
                    disabled={!isGm}
                    aria-pressed={selected}
                    onClick={() => toggleSubcategory(group)}
                    style={{
                      textAlign: "left",
                      padding: 14,
                      borderRadius: 16,
                      border: `1.5px solid ${selected ? theme.color : WARM.border}`,
                      background: selected ? theme.soft : WARM.cream,
                      boxShadow: selected
                        ? `0 4px 0 ${theme.border}`
                        : "0 2px 0 rgba(31,26,23,0.05)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      minHeight: 112,
                      position: "relative",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                      <span
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 10,
                          background: selected ? theme.color : WARM.card,
                          border: `1.5px solid ${selected ? theme.color : theme.border}`,
                          color: selected ? "#FFF" : theme.color,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={17} strokeWidth={2.2} />
                      </span>
                      <span
                        style={{
                          flex: 1,
                          fontWeight: 800,
                          fontSize: 14.5,
                          color: WARM.espresso,
                          lineHeight: 1.2,
                        }}
                      >
                        {group.name}
                      </span>
                      <span
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: selected ? theme.color : WARM.card,
                          border: `1.5px solid ${selected ? theme.color : WARM.borderStrong}`,
                          color: "#FFF",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {state === "all" ? (
                          <Check size={14} strokeWidth={3} />
                        ) : state === "partial" ? (
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              background: "#FFF",
                              display: "block",
                            }}
                          />
                        ) : null}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: WARM.stone, fontWeight: 700 }}>
                      {group.totalQuestions} questions · {packLabel}
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: "auto" }}>
                      {group.allCustom ? <Pill tone="plum">Custom</Pill> : null}
                      {state === "partial" ? (
                        <Pill tone="ochre">
                          {group.packs.filter((pack) => isPackSelected(pack, group)).length} of{" "}
                          {group.packs.length} packs
                        </Pill>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fine-tune individual packs */}
          <div style={cardStyle}>
            <SectionTitle
              icon={<SlidersHorizontal size={17} />}
              title="Fine-Tune Packs"
              hint="Open to cherry-pick individual packs inside each category."
            />
            <button
              type="button"
              className="trivia-touch-btn"
              onClick={() => setFineTuneOpen((open) => !open)}
              aria-expanded={fineTuneOpen}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                minHeight: 40,
                padding: "8px 12px",
                borderRadius: 12,
                border: `1px solid ${WARM.border}`,
                background: WARM.card,
                color: WARM.espresso,
                fontFamily: FONT_BODY,
                fontWeight: 800,
                fontSize: 12.5,
              }}
            >
              {fineTuneOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              Fine-tune individual packs
            </button>

            {fineTuneOpen ? (
              <div
                style={{
                  marginTop: 10,
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 1fr)",
                  gap: 10,
                  padding: 12,
                  borderRadius: 16,
                  border: `1px solid ${WARM.border}`,
                  background: WARM.cream,
                }}
              >
                {groups.map((group) => (
                  <div key={`fine-${group.key}`} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 800,
                        letterSpacing: 0.4,
                        textTransform: "uppercase",
                        color: WARM.stone,
                        overflowWrap: "anywhere",
                        wordBreak: "break-word",
                      }}
                    >
                      {group.name}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
                      {group.packs.map((pack) => {
                        const selected = isPackSelected(pack, group);
                        return (
                          <button
                            key={pack.id}
                            type="button"
                            className="trivia-touch-btn"
                            disabled={!isGm}
                            aria-pressed={selected}
                            onClick={() => togglePack(pack, group)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              textAlign: "left",
                              padding: "9px 11px",
                              borderRadius: 12,
                              border: `1.5px solid ${selected ? WARM.terracotta : WARM.border}`,
                              background: selected ? WARM.terracottaSoft : WARM.card,
                              color: WARM.espresso,
                              fontFamily: FONT_BODY,
                            }}
                          >
                            <span
                              style={{
                                width: 20,
                                height: 20,
                                borderRadius: "50%",
                                background: selected ? WARM.terracotta : WARM.card,
                                border: `1.5px solid ${selected ? WARM.terracotta : WARM.borderStrong}`,
                                color: "#FFF",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                            >
                              {selected ? <Check size={13} strokeWidth={3} /> : null}
                            </span>
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <span style={{ display: "block", fontWeight: 800, fontSize: 13 }}>
                                {pack.title}
                              </span>
                              <span style={{ display: "block", fontSize: 11.5, color: WARM.stone }}>
                                {pack.itemCount} questions
                              </span>
                            </span>
                            {!pack.isBuiltin ? <Pill tone="plum">Custom</Pill> : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </>
      ),
    },
    {
      id: "squads",
      shortLabel: "Squads",
      title: "Play Mode & Squads",
      subtitle: "Play solo or split the room into squads.",
      content: (
        <>
          {/* Play mode */}
          <div style={cardStyle}>
            <SectionTitle
              icon={<Users size={17} />}
              title="Play Mode"
              hint="Individuals lock in for themselves; Groups share one squad lock-in per question."
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <button
                type="button"
                className="trivia-touch-btn"
                disabled={!isGm}
                aria-pressed={config.mode === "solo"}
                onClick={() => setPlayMode("solo")}
                style={{
                  textAlign: "left",
                  padding: 14,
                  minHeight: 44,
                  borderRadius: 16,
                  border: `1.5px solid ${config.mode === "solo" ? WARM.terracotta : WARM.border}`,
                  background: config.mode === "solo" ? WARM.terracottaSoft : WARM.cream,
                  boxShadow: config.mode === "solo" ? "0 4px 0 rgba(224,90,58,0.22)" : "none",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <User size={18} color={config.mode === "solo" ? WARM.terracotta : WARM.stone} />
                  <span style={{ fontWeight: 800, fontSize: 15, color: WARM.espresso }}>
                    Individuals
                  </span>
                </span>
                <span style={{ fontSize: 12, color: WARM.stone, lineHeight: 1.35 }}>
                  Every player locks in their own answer
                </span>
              </button>
              <button
                type="button"
                className="trivia-touch-btn"
                disabled={!isGm}
                aria-pressed={config.mode === "teams"}
                onClick={() => setPlayMode("teams")}
                style={{
                  textAlign: "left",
                  padding: 14,
                  minHeight: 44,
                  borderRadius: 16,
                  border: `1.5px solid ${config.mode === "teams" ? WARM.sage : WARM.border}`,
                  background: config.mode === "teams" ? WARM.sageSoft : WARM.cream,
                  boxShadow: config.mode === "teams" ? "0 4px 0 rgba(45,122,94,0.22)" : "none",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <Users size={18} color={config.mode === "teams" ? WARM.sage : WARM.stone} />
                  <span style={{ fontWeight: 800, fontSize: 15, color: WARM.espresso }}>
                    Groups / Teams
                  </span>
                </span>
                <span style={{ fontSize: 12, color: WARM.stone, lineHeight: 1.35 }}>
                  One teammate locks in for the whole squad
                </span>
              </button>
            </div>
          </div>

          {/* Teams setup */}
          {config.mode === "teams" ? (
            <div style={cardStyle}>
              <SectionTitle
                icon={<Users size={17} />}
                title="Trivia Squads"
                hint="Any teammate can lock in the shared answer for their squad."
              />
              {roomTeamsAvailable ? (
                <div style={{ marginBottom: 12 }}>
                  <TeamSourceToggle
                    usingRoomTeams={usingRoomTeams}
                    disabled={!isGm}
                    onChange={(next) => update({ useRoomTeams: next })}
                  />
                </div>
              ) : null}

              {usingRoomTeams ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div
                    style={{
                      fontSize: 12,
                      lineHeight: 1.45,
                      color: WARM.stone,
                      background: WARM.cobaltSoft,
                      border: "1px solid #C4D5EF",
                      borderRadius: 12,
                      padding: "8px 10px",
                    }}
                  >
                    Synced with Room-Wide Teams. Edit teams in the Room Lobby or switch to
                    Game-Specific Teams to customize just this game.
                  </div>
                  <RoomTeamsPreview
                    teams={roomTeams?.teams ?? []}
                    participants={participants}
                  />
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
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", flex: 1 }}>
                      {[2, 3, 4].map((count) => (
                        <button
                          key={count}
                          type="button"
                          className="trivia-touch-btn"
                          disabled={!isGm}
                          aria-pressed={configuredTeamCount === count}
                          onClick={() => update({ teamCount: count })}
                          style={{
                            flex: "1 1 70px",
                            minHeight: 44,
                            padding: "9px 10px",
                            borderRadius: 12,
                            fontFamily: FONT_BODY,
                            fontWeight: 800,
                            fontSize: 13,
                            border: `1.5px solid ${configuredTeamCount === count ? WARM.sage : WARM.borderStrong}`,
                            background: configuredTeamCount === count ? WARM.sageSoft : WARM.card,
                            color: WARM.espresso,
                          }}
                        >
                          {count} Teams
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="trivia-touch-btn"
                      disabled={!isGm}
                      onClick={autoShuffleTeams}
                      style={{
                        ...quickPillStyle,
                        minHeight: 44,
                        background: WARM.card,
                      }}
                    >
                      <Shuffle size={14} /> Auto-shuffle
                    </button>
                  </div>

                  {competing.length < 2 ? (
                    <div
                      style={{
                        fontSize: 12.5,
                        color: WARM.espresso,
                        background: WARM.ochreSoft,
                        border: "1px solid #EFDCAE",
                        borderRadius: 12,
                        padding: "8px 10px",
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
                      const members = competing.filter(
                        (p) => resolvedAssignments[p.id] === team.id,
                      );
                      const active = activeTeamIds.includes(team.id);
                      return (
                        <div
                          key={team.id}
                          style={{
                            background: WARM.cream,
                            border: `1px solid ${WARM.border}`,
                            borderTop: `4px solid ${team.hex}`,
                            borderRadius: 16,
                            padding: 12,
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                            opacity: active ? 1 : 0.5,
                          }}
                        >
                          <input
                            aria-label={`Trivia team ${index + 1} name`}
                            value={teamNameValue(index, team.preset.name)}
                            maxLength={28}
                            disabled={!isGm}
                            onChange={(e) => setTeamNameDraft(index, e.target.value)}
                            onBlur={() => commitTeamName(index)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitTeamName(index);
                                e.currentTarget.blur();
                              }
                            }}
                            style={{
                              width: "100%",
                              boxSizing: "border-box",
                              minHeight: 42,
                              padding: "8px 12px",
                              borderRadius: 12,
                              border: `1.5px solid ${WARM.border}`,
                              background: WARM.card,
                              color: WARM.espresso,
                              fontFamily: FONT_BODY,
                              fontWeight: 800,
                              fontSize: 16,
                              outline: "none",
                            }}
                          />
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {members.length === 0 ? (
                              <span style={{ fontSize: 12, color: WARM.stone }}>
                                No players yet
                              </span>
                            ) : (
                              members.map((member) => {
                                const swatch = getAvatarColor(member.avatarColor);
                                return (
                                  <button
                                    key={member.id}
                                    type="button"
                                    className="trivia-touch-btn"
                                    disabled={!isGm}
                                    onClick={() => cycleMemberTeam(member.id)}
                                    title="Tap to move to the next team"
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 6,
                                      padding: "4px 10px 4px 5px",
                                      minHeight: 42,
                                      borderRadius: 999,
                                      background: WARM.card,
                                      border: `1.5px solid ${swatch.hex}`,
                                      color: WARM.espresso,
                                      fontFamily: FONT_BODY,
                                      fontWeight: 700,
                                      fontSize: 12.5,
                                    }}
                                  >
                                    <AvatarBadge
                                      colorId={member.avatarColor}
                                      iconId={member.avatarIcon}
                                      size={24}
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
                  <div style={{ fontSize: 12, color: WARM.stone, lineHeight: 1.4 }}>
                    Tap a player pill to move them to the next squad.
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </>
      ),
    },
    {
      id: "rules",
      shortLabel: "Rules",
      title: "Questions, Timer & Scoring",
      subtitle: "Tune question count, clock, and scoring twists.",
      content: (
        <>
          {/* Count & timer */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
              gap: 14,
            }}
          >
            <div style={cardStyle}>
              <SectionTitle
                icon={<SkipForward size={17} />}
                title="Questions per Game"
                hint="How many rounds the club plays tonight"
              />
              <ChipRow
                options={QUESTION_COUNT_CHIPS}
                value={config.questionCount}
                disabled={!isGm}
                onSelect={(value) => update({ questionCount: value })}
                suffix="Q"
              />
            </div>

            <div style={cardStyle}>
              <SectionTitle
                icon={<Clock size={17} />}
                title="Time per Question"
                hint="Seconds on the clock before reveal"
              />
              <ChipRow
                options={TIMER_CHIPS}
                value={config.timePerQuestionSec}
                disabled={!isGm}
                onSelect={(value) => update({ timePerQuestionSec: value })}
                suffix="s"
              />
            </div>
          </div>

          {/* Scoring mode */}
          <div style={cardStyle}>
            <SectionTitle
              icon={<Zap size={17} />}
              title="Scoring Mode"
              hint="Speed rewards quick thumbs; flat keeps every correct answer equal"
            />
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
                gap: 10,
              }}
            >
              {(
                [
                  {
                    mode: "speed" as const,
                    title: "Speed",
                    description: "Up to 1,000 pts per correct answer — faster locks earn more.",
                  },
                  {
                    mode: "flat" as const,
                    title: "Flat",
                    description: "1,000 pts for every correct answer, no clock pressure.",
                  },
                ]
              ).map((option) => {
                const selected = config.scoringMode === option.mode;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    className="trivia-touch-btn"
                    disabled={!isGm}
                    aria-pressed={selected}
                    onClick={() => update({ scoringMode: option.mode })}
                    style={{
                      textAlign: "left",
                      padding: 14,
                      borderRadius: 16,
                      border: `1.5px solid ${selected ? WARM.terracotta : WARM.border}`,
                      background: selected ? WARM.terracottaSoft : WARM.cream,
                      boxShadow: selected ? "0 4px 0 rgba(224,90,58,0.22)" : "none",
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: 15, color: WARM.espresso }}>
                      {option.title}
                    </div>
                    <div style={{ fontSize: 12.5, color: WARM.stone, lineHeight: 1.4, marginTop: 3 }}>
                      {option.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles */}
          <div style={cardStyle}>
            <SectionTitle
              icon={<Sparkles size={17} />}
              title="House Twists"
              hint="Streak bonuses, auto-advance, and question shuffle."
            />
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
                gap: 10,
              }}
            >
              <ToggleRow
                icon={<Flame size={18} />}
                title="Streak Bonus"
                description="+100 per consecutive correct answer from a streak of 2, up to +300."
                checked={config.streakBonus}
                disabled={!isGm}
                onToggle={() => update({ streakBonus: !latestConfigRef.current.streakBonus })}
              />
              <ToggleRow
                icon={<Check size={18} />}
                title="Auto-Advance"
                description="Reveal immediately once every connected player has locked in."
                checked={config.autoAdvanceOnAllAnswered}
                disabled={!isGm}
                onToggle={() =>
                  update({
                    autoAdvanceOnAllAnswered: !latestConfigRef.current.autoAdvanceOnAllAnswered,
                  })
                }
              />
              <ToggleRow
                icon={<Shuffle size={18} />}
                title="Shuffle Questions"
                description="Deal questions in a fresh random order each game."
                checked={config.shuffleQuestions}
                disabled={!isGm}
                onToggle={() => update({ shuffleQuestions: !latestConfigRef.current.shuffleQuestions })}
              />
            </div>
          </div>
        </>
      ),
    },
  ];

  return (
    <div
      className="trivia-scope"
      style={{ display: "flex", flexDirection: "column", gap: 14, fontFamily: FONT_BODY, color: WARM.espresso }}
    >
      <Keyframes />

      {!isGm ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 14px",
            borderRadius: 14,
            background: WARM.ochreSoft,
            border: "1px solid #EFDCAE",
            color: "#8A6213",
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          <Eye size={16} /> Preview only — the game master can tweak the setlist.
        </div>
      ) : null}

      <SetupWizard
        steps={steps}
        accentColor={WARM.terracotta}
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
