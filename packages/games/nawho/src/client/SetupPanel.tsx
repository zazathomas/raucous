import type { ParticipantPublic } from "@raucous/shared";
import type { GameSetupProps } from "@raucous/game-sdk";
import {
  AlertTriangle,
  Check,
  Clock,
  Flame,
  Layers,
  Mic,
  Play,
  RotateCcw,
  Settings2,
  Shield,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import {
  NAWHO_BUILTIN_PACK_ID_CHILL,
  NAWHO_BUILTIN_PACK_ID_GLOBAL,
  NAWHO_BUILTIN_PACK_ID_NAIJA,
  NAWHO_BUILTIN_PACK_ID_SPICY,
  NAWHO_DEFAULT_PACK_IDS,
  NAWHO_DEFEND_SECONDS_OPTIONS,
  NAWHO_GAME_ID,
  NAWHO_LANDSLIDE_BONUS_POINTS,
  NAWHO_MATCH_POINTS,
  NAWHO_ROUND_COUNT_OPTIONS,
  NAWHO_VOTE_SECONDS_OPTIONS,
  naWhoSpiceForPackId,
} from "../shared/index.js";
import type { NaWhoConfig } from "../shared/index.js";
import { AvatarBadge, NaWhoStyles, SectionTitle, SpicePill } from "./primitives.js";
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
    id: NAWHO_BUILTIN_PACK_ID_CHILL,
    title: "Chill & Relatable",
    category: "Na Who? (Naija)",
    itemCount: 35,
    isBuiltin: true,
  },
  {
    id: NAWHO_BUILTIN_PACK_ID_NAIJA,
    title: "Lagos & Naija Chaos",
    category: "Na Who? (Naija)",
    itemCount: 35,
    isBuiltin: true,
  },
  {
    id: NAWHO_BUILTIN_PACK_ID_SPICY,
    title: "Spicy Table Shakers",
    category: "Na Who? (Naija)",
    itemCount: 35,
    isBuiltin: true,
  },
  {
    id: NAWHO_BUILTIN_PACK_ID_GLOBAL,
    title: "Global Party Mix",
    category: "Global Party",
    itemCount: 35,
    isBuiltin: true,
  },
];

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="nawho-card"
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
      className="nawho-btn"
      onClick={onClick}
      aria-pressed={active}
      disabled={disabled}
      style={{
        flex: 1,
        width: "100%",
        minWidth: 40,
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
  accent = PALETTE.ochre,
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
      className="nawho-btn"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        width: "100%",
        textAlign: "left",
        padding: "10px 12px",
        background: checked ? PALETTE.ochreSoft : PALETTE.cardAlt,
        color: PALETTE.espresso,
        border: `1.5px solid ${checked ? PALETTE.ochre : PALETTE.border}`,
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
}: GameSetupProps<NaWhoConfig>) {
  const competing: ParticipantPublic[] = participants.filter(
    (p) => !(p.isGm && p.gmMode === "moderating"),
  );

  const nawhoPacks = packs.filter((p) => p.gameId === NAWHO_GAME_ID);
  const packOptions =
    nawhoPacks.length > 0
      ? nawhoPacks.map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          itemCount: p.itemCount,
          isBuiltin: p.isBuiltin,
        }))
      : BUILTIN_PACK_FALLBACK;

  const [activeEdition, setActiveEdition] = useState<string>("All");
  const [activeSpice, setActiveSpice] = useState<"all" | "chill" | "chaos" | "spicy">("all");
  const editionCategories = Array.from(
    new Set(
      packOptions
        .map((pack) => pack.category.trim())
        .filter((category) => category.length > 0),
    ),
  );
  const effectiveEdition =
    activeEdition !== "All" && editionCategories.includes(activeEdition) ? activeEdition : "All";
  const visiblePacks = packOptions.filter(
    (pack) =>
      (effectiveEdition === "All" || pack.category === effectiveEdition) &&
      (activeSpice === "all" || naWhoSpiceForPackId(pack.id) === activeSpice),
  );
  const editionPackIds = packOptions
    .filter((pack) => pack.category === effectiveEdition)
    .map((pack) => pack.id);

  const roundOptions = includeCurrent(NAWHO_ROUND_COUNT_OPTIONS, config.roundCount, 5, 15);
  const voteOptions = includeCurrent(NAWHO_VOTE_SECONDS_OPTIONS, config.voteSeconds, 15, 45);
  const defendOptions = includeCurrent(NAWHO_DEFEND_SECONDS_OPTIONS, config.defendSeconds, 0, 20);

  const update = (patch: Partial<NaWhoConfig>) => {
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
    setActiveEdition("All");
    setActiveSpice("all");
    onChange({
      ...config,
      packIds: [...NAWHO_DEFAULT_PACK_IDS],
      roundCount: 8,
      voteSeconds: 25,
      defendSeconds: 15,
      allowSelfVote: true,
    });
  };

  const clearFilters = () => {
    setActiveEdition("All");
    setActiveSpice("all");
  };

  const hiddenSelectedPackCount = packOptions.filter(
    (pack) =>
      config.packIds.includes(pack.id) &&
      !visiblePacks.some((visible) => visible.id === pack.id),
  ).length;

  const selectedPromptCount = packOptions
    .filter((pack) => config.packIds.includes(pack.id))
    .reduce((sum, pack) => sum + pack.itemCount, 0);

  const estimatedMinutes = Math.max(
    1,
    Math.round(
      (config.roundCount * (config.voteSeconds + 10 + config.defendSeconds + 8)) / 60,
    ),
  );

  return (
    <div
      className="nawho-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <NaWhoStyles />

      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 4px" }}>
        <span
          style={{
            width: 36,
            height: 36,
            borderRadius: 12,
            background: PALETTE.ochreSoft,
            color: "#8A6012",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Flame size={19} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Most Likely To… Setup</div>
          <div style={{ fontSize: 12, color: PALETTE.muted }}>
            {isGm
              ? "Pick your prompt packs, round pace, and defend-yourself rules."
              : "Only the GM can change game settings."}
          </div>
        </div>
        <button
          type="button"
          className="nawho-btn nawho-btn-ghost"
          onClick={resetDefaults}
          title="Reset to default settings"
          style={{
            padding: "8px 10px",
            fontSize: 12,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <RotateCcw size={13} />
          Reset
        </button>
        <Settings2 size={18} color={PALETTE.muted} />
      </div>

      {/* Prompt packs */}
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
            <Layers size={18} color={PALETTE.ochre} />
            <SectionTitle hint="Tap packs to mix Chill, Chaos and Spicy prompts. At least one stays on.">
              Prompt Packs
            </SectionTitle>
          </div>
          {onOpenPackEditor ? (
            <button
              type="button"
              className="nawho-btn nawho-btn-ghost"
              onClick={() => onOpenPackEditor(NAWHO_GAME_ID)}
              style={{ padding: "8px 12px", fontSize: 12, minHeight: 40 }}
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
                className="nawho-btn"
                onClick={() => setActiveEdition(category)}
                aria-pressed={active}
                style={{
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 800,
                  minHeight: 40,
                  minWidth: 44,
                  background: active ? PALETTE.ochre : PALETTE.card,
                  color: active ? PALETTE.onOchre : PALETTE.espresso,
                  border: `1px solid ${active ? PALETTE.ochre : PALETTE.borderStrong}`,
                }}
              >
                {category}
              </button>
            );
          })}
          {effectiveEdition !== "All" && editionPackIds.length > 0 ? (
            <button
              type="button"
              className="nawho-btn nawho-btn-ghost"
              onClick={useEdition}
              style={{ padding: "6px 10px", fontSize: 11 }}
            >
              Use this edition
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
            SPICE
          </span>
          {(
            [
              { key: "all", label: "All" },
              { key: "chill", label: "Chill" },
              { key: "chaos", label: "Chaos" },
              { key: "spicy", label: "Spicy" },
            ] as const
          ).map((option) => {
            const active = activeSpice === option.key;
            return (
              <button
                key={option.key}
                type="button"
                className="nawho-btn"
                onClick={() => setActiveSpice(option.key)}
                aria-pressed={active}
                style={{
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 800,
                  background: active ? PALETTE.terracotta : PALETTE.card,
                  color: active ? "#FFFFFF" : PALETTE.espresso,
                  border: `1px solid ${active ? PALETTE.terracotta : PALETTE.borderStrong}`,
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {visiblePacks.length === 0 ? (
          <div
            className="nawho-card"
            style={{
              padding: "18px 16px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 10,
              textAlign: "center",
              background: PALETTE.cardAlt,
              border: `1px dashed ${PALETTE.borderStrong}`,
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 800, color: PALETTE.espresso }}>
              No packs match this Edition + Spice filter.
            </span>
            <button
              type="button"
              className="nawho-btn nawho-btn-ghost"
              onClick={clearFilters}
              style={{
                minHeight: 40,
                padding: "8px 14px",
                fontSize: 13,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <RotateCcw size={14} />
              Clear Filters
            </button>
          </div>
        ) : (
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
            const spice = naWhoSpiceForPackId(pack.id);
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => togglePack(pack.id)}
                aria-pressed={selected}
                disabled={lockLast}
                className="nawho-btn"
                style={{
                  textAlign: "left",
                  padding: "12px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  background: selected ? PALETTE.ochreSoft : PALETTE.card,
                  color: PALETTE.espresso,
                  border: `1.5px solid ${selected ? PALETTE.ochre : PALETTE.border}`,
                  boxShadow: selected
                    ? "0 3px 0 rgba(215, 154, 25, 0.4)"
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
                      border: `2px solid ${selected ? PALETTE.ochre : PALETTE.borderStrong}`,
                      background: selected ? PALETTE.ochre : "transparent",
                      color: selected ? PALETTE.onOchre : PALETTE.ink,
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
                  {pack.category} · {pack.itemCount} prompts
                </span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                  {spice ? (
                    <SpicePill spice={spice} compact />
                  ) : (
                    <span
                      className="nawho-chip"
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
                  {!pack.isBuiltin ? (
                    <span
                      className="nawho-chip"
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
        )}

        <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
          {selectedPromptCount} {selectedPromptCount === 1 ? "prompt" : "prompts"} in the shuffle
          {config.packIds.length > 0
            ? ` · ${config.packIds.length} ${config.packIds.length === 1 ? "pack" : "packs"} selected`
            : ""}
          {hiddenSelectedPackCount > 0
            ? ` · ${hiddenSelectedPackCount} hidden by filters`
            : ""}
        </div>
      </Card>

      {/* Pacing & rounds */}
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Timer size={18} color={PALETTE.ochre} />
          <SectionTitle hint="Every round is one prompt: read it, point secretly, then reveal the damage.">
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
            <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
              ROUNDS
            </span>
            <span className="nawho-tabular tabular-nums" style={{ fontSize: 12, fontWeight: 700 }}>
              {config.roundCount} prompts
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {roundOptions.map((count) => (
              <div key={count} style={{ flex: "1 1 56px", minWidth: 56 }}>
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
              VOTE TIMER
            </span>
            <span className="nawho-tabular tabular-nums" style={{ fontSize: 12, fontWeight: 700 }}>
              <Clock size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
              {config.voteSeconds}s to point
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {voteOptions.map((seconds) => (
              <div key={seconds} style={{ flex: "1 1 56px", minWidth: 56 }}>
                <SegmentedButton
                  active={config.voteSeconds === seconds}
                  onClick={() => update({ voteSeconds: seconds })}
                  accent={PALETTE.cobalt}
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
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
              DEFEND YOURSELF!
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
              <Mic size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
              {config.defendSeconds > 0
                ? `${config.defendSeconds}s spotlight for the crowned player`
                : "No defence countdown"}
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {defendOptions.map((seconds) => (
              <div key={seconds} style={{ flex: "1 1 80px", minWidth: 80 }}>
                <SegmentedButton
                  active={config.defendSeconds === seconds}
                  onClick={() =>
                    update({ defendSeconds: seconds as NaWhoConfig["defendSeconds"] })
                  }
                  accent={PALETTE.terracotta}
                >
                  {seconds === 0 ? "No defence" : `${seconds}s`}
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
          Majority match pays <strong>{NAWHO_MATCH_POINTS} pts</strong>, and a{" "}
          <strong>{NAWHO_LANDSLIDE_BONUS_POINTS}-pt Landslide Bonus</strong> kicks in when a sole #1
          pick takes at least half the votes.
        </div>
      </Card>

      {/* Self-vote + table preview */}
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Sparkles size={18} color={PALETTE.ochre} />
          <SectionTitle hint="Self-votes are chaotic — sometimes you really are the most likely.">
            Table Rules
          </SectionTitle>
        </div>
        <ToggleRow
          title="Allow self-votes"
          description="Let players point the finger at themselves (and earn points if the table agrees)."
          checked={config.allowSelfVote}
          onChange={(next) => update({ allowSelfVote: next })}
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
            <Users size={18} color={PALETTE.ochre} />
            <SectionTitle hint="Everyone except a moderating GM gets a seat at the table.">
              At The Table
            </SectionTitle>
          </div>
          <span
            className="nawho-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: "#8A6012",
              border: `1px solid ${PALETTE.ochreBorder}`,
            }}
          >
            <Users size={13} />
            <span className="nawho-tabular tabular-nums">{competing.length} players</span>
          </span>
        </div>

        {competing.length < 3 ? (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              fontSize: 12,
              fontWeight: 600,
              color: "#8A6012",
              background: PALETTE.ochreSoft,
              border: `1px solid ${PALETTE.ochreBorder}`,
              borderRadius: 12,
              padding: "9px 11px",
              lineHeight: 1.4,
            }}
          >
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Most Likely To… works best with at least 3 players at the table. Invite more people so
              the pointing gets spicy.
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
                className="nawho-chip"
                style={{
                  background: PALETTE.cardAlt,
                  color: PALETTE.espresso,
                  border: `1px solid ${PALETTE.border}`,
                  padding: "4px 10px 4px 4px",
                  fontSize: 12,
                  gap: 7,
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

      {/* How it plays */}
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Play size={18} color={PALETTE.ochre} />
          <SectionTitle
            hint={`About ${estimatedMinutes} min · ${config.roundCount} rounds · ${selectedPromptCount} prompts loaded`}
          >
            How It Plays
          </SectionTitle>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[
            {
              step: "1",
              title: "Read the prompt",
              text: "\"Most likely to…?\" appears on the big screen and every phone.",
            },
            {
              step: "2",
              title: "Point in secret",
              text: `Tap one tablemate before the ${config.voteSeconds}s clock runs out. Nobody sees who you chose.`,
            },
            {
              step: "3",
              title: "Reveal the room",
              text: `Match the #1 voted player for ${NAWHO_MATCH_POINTS} pts — plus ${NAWHO_LANDSLIDE_BONUS_POINTS} bonus if a sole #1 pick takes at least half the votes.`,
            },
            {
              step: "4",
              title: "Defend yourself!",
              text:
                config.defendSeconds > 0
                  ? `The crowned player gets ${config.defendSeconds}s of live spotlight to plead their case.`
                  : "Crowned players get roasted with no defence time — brutal!",
            },
          ].map((item) => (
            <div
              key={item.step}
              style={{
                display: "flex",
                gap: 10,
                alignItems: "flex-start",
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                borderRadius: 14,
                padding: "9px 11px",
              }}
            >
              <span
                className="nawho-tabular tabular-nums"
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 8,
                  background: PALETTE.ochre,
                  color: PALETTE.onOchre,
                  fontWeight: 800,
                  fontSize: 12,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {item.step}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800 }}>{item.title}</div>
                <div style={{ fontSize: 12, color: PALETTE.muted, fontWeight: 600 }}>
                  {item.text}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
