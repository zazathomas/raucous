import type { ParticipantPublic } from "@raucous/shared";
import type { GameSetupProps } from "@raucous/game-sdk";
import { SetupWizard, type SetupWizardStep } from "@raucous/game-sdk/client";
import {
  Check,
  Clock,
  Eye,
  EyeOff,
  Layers,
  Shield,
  Sparkles,
  Timer,
  Users,
  VenetianMask,
  Vote,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useRef } from "react";

import {
  IMPOSTER_BUILTIN_PACK_IDS,
  IMPOSTER_DISCUSSION_OPTIONS,
  IMPOSTER_GAME_ID,
  IMPOSTER_ROUND_COUNT_OPTIONS,
  IMPOSTER_VOTE_DURATION_OPTIONS,
} from "../shared/index.js";
import type { ImposterConfig } from "../shared/index.js";
import { ImposterStyles, SectionTitle } from "./primitives.js";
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
    id: IMPOSTER_BUILTIN_PACK_IDS[0],
    title: "Naija Table",
    category: "Nigerian / Naija Edition",
    itemCount: 55,
    isBuiltin: true,
  },
  {
    id: IMPOSTER_BUILTIN_PACK_IDS[1],
    title: "Everyday & Pop Culture",
    category: "Everyday & Pop Culture",
    itemCount: 55,
    isBuiltin: true,
  },
  {
    id: IMPOSTER_BUILTIN_PACK_IDS[2],
    title: "Jobs, Sports & Hobbies",
    category: "Occupations & Sports",
    itemCount: 55,
    isBuiltin: true,
  },
  {
    id: IMPOSTER_BUILTIN_PACK_IDS[3],
    title: "Tricky Club Curveballs",
    category: "Tricky Club Curveballs",
    itemCount: 55,
    isBuiltin: true,
  },
];

function clampImposterCount(configured: number, competingCount: number): number {
  const cap = Math.floor((competingCount - 1) / 2);
  return Math.max(1, Math.min(configured, cap));
}

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="imposter-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14, ...style }}
    >
      {children}
    </div>
  );
}

function OptionChip({
  active,
  onClick,
  children,
  accent = PALETTE.plum,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  accent?: string;
}) {
  return (
    <button
      type="button"
      className="imposter-btn"
      aria-pressed={active}
      onClick={onClick}
      style={{
        flex: "1 1 70px",
        padding: "9px 10px",
        minHeight: 40,
        fontSize: 13,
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
  icon,
  accent = PALETTE.plum,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  icon: ReactNode;
  accent?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="imposter-btn"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        width: "100%",
        textAlign: "left",
        padding: "11px 12px",
        background: PALETTE.cardAlt,
        color: PALETTE.espresso,
        border: `1px solid ${checked ? accent : PALETTE.border}`,
        boxShadow: "0 2px 0 rgba(31, 26, 23, 0.06)",
      }}
    >
      <span
        style={{
          width: 34,
          height: 34,
          borderRadius: 12,
          background: checked ? `${accent}1F` : PALETTE.card,
          color: checked ? accent : PALETTE.muted,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {icon}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 800 }}>{title}</span>
        <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
          {description}
        </span>
      </span>
      <span
        aria-hidden="true"
        style={{
          width: 44,
          height: 26,
          borderRadius: 999,
          background: checked ? accent : PALETTE.borderStrong,
          padding: 3,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: checked ? "flex-end" : "flex-start",
          flexShrink: 0,
          transition: "background 0.15s ease",
        }}
      >
        <span
          style={{
            width: 20,
            height: 20,
            borderRadius: "50%",
            background: "#FFFFFF",
            boxShadow: "0 1px 3px rgba(31,26,23,0.28)",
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
  onOpenPackEditor,
  onBackToLobby,
  onStartGame,
  canStart,
  startHint,
  startLabel,
}: GameSetupProps<ImposterConfig>) {
  const competing: ParticipantPublic[] = participants.filter(
    (p) => !(p.isGm && p.gmMode === "moderating"),
  );

  const imposterPacks = packs.filter((p) => p.gameId === IMPOSTER_GAME_ID);
  const deckOptions =
    imposterPacks.length > 0
      ? imposterPacks.map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          itemCount: p.itemCount,
          isBuiltin: p.isBuiltin,
        }))
      : BUILTIN_DECK_FALLBACK;

  const effectiveImposters = clampImposterCount(config.imposterCount, competing.length);
  const roundOptions: number[] = [...IMPOSTER_ROUND_COUNT_OPTIONS];
  if (!roundOptions.includes(config.roundCount)) {
    roundOptions.push(config.roundCount);
    roundOptions.sort((a, b) => a - b);
  }
  const discussionOptions: number[] = [...IMPOSTER_DISCUSSION_OPTIONS];
  if (!discussionOptions.includes(config.discussionDurationSec)) {
    discussionOptions.push(config.discussionDurationSec);
    discussionOptions.sort((a, b) => a - b);
  }
  const voteOptions: number[] = [...IMPOSTER_VOTE_DURATION_OPTIONS];
  if (!voteOptions.includes(config.voteDurationSec)) {
    voteOptions.push(config.voteDurationSec);
    voteOptions.sort((a, b) => a - b);
  }

  // Track the newest config so two clicks in the same tick merge both patches.
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  const update = (patch: Partial<ImposterConfig>) => {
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

  const perRoundMinutes = Math.round(
    (Math.max(0, config.voteDurationSec) + Math.max(0, config.discussionDurationSec) + 30) / 60,
  );
  const estimatedMinutes = Math.max(1, Math.round((config.roundCount * Math.max(45, perRoundMinutes * 60)) / 60));

  const decksStep: SetupWizardStep = {
    id: "decks",
    shortLabel: "Decks",
    title: "Word Decks & Editions",
    subtitle: "Pick secret-word decks for the room.",
    content: (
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
            <Layers size={18} color={PALETTE.plum} style={{ flexShrink: 0 }} />
            <SectionTitle hint="Tap decks to include or drop them from the shuffle.">
              Secret-Word Decks
            </SectionTitle>
          </div>
          {onOpenPackEditor ? (
            <button
              type="button"
              className="imposter-btn imposter-btn-ghost"
              onClick={() => onOpenPackEditor(IMPOSTER_GAME_ID)}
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
                className="imposter-btn"
                style={{
                  textAlign: "left",
                  padding: "12px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  background: selected ? PALETTE.plumSoft : PALETTE.card,
                  color: PALETTE.espresso,
                  border: `1.5px solid ${selected ? PALETTE.plum : PALETTE.border}`,
                  boxShadow: selected
                    ? "0 3px 0 rgba(138, 59, 107, 0.32)"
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
                      border: `2px solid ${selected ? PALETTE.plum : PALETTE.borderStrong}`,
                      background: selected ? PALETTE.plum : "transparent",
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
                  {deck.category} · {deck.itemCount} words
                </span>
                {!deck.isBuiltin ? (
                  <span
                    className="imposter-chip"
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
    ),
  };

  const rolesStep: SetupWizardStep = {
    id: "roles",
    shortLabel: "Roles",
    title: "Rounds & Imposter Rules",
    subtitle: "Set round count, imposters, difficulty, and hints.",
    content: (
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <VenetianMask size={18} color={PALETTE.plum} />
          <SectionTitle hint="Crewmates always keep a voting majority.">
            Rounds & Imposters
          </SectionTitle>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Rounds</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {roundOptions.map((count) => (
                <OptionChip
                  key={count}
                  active={config.roundCount === count}
                  onClick={() => update({ roundCount: count })}
                >
                  {count} {count === 1 ? "round" : "rounds"}
                </OptionChip>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
              Imposters Per Round
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {[1, 2, 3].map((count) => (
                <OptionChip
                  key={count}
                  active={config.imposterCount === count}
                  onClick={() => update({ imposterCount: count })}
                  accent={count > 1 ? PALETTE.terracotta : PALETTE.plum}
                >
                  {count} {count === 1 ? "imposter" : "imposters"}
                </OptionChip>
              ))}
            </div>
            <div
              style={{
                marginTop: 8,
                fontSize: 12,
                fontWeight: 600,
                color: PALETTE.muted,
                background: PALETTE.ochreSoft,
                border: "1px solid #EBD39A",
                borderRadius: 12,
                padding: "8px 10px",
                display: "flex",
                alignItems: "center",
                gap: 7,
              }}
            >
              <Users size={14} color="#8A6012" />
              {competing.length === 0
                ? "Waiting for competing players to join the room."
                : `With ${competing.length} competing ${
                    competing.length === 1 ? "player" : "players"
                  }, this round plays with ${effectiveImposters} ${
                    effectiveImposters === 1 ? "imposter" : "imposters"
                  } (capped so crewmates keep a majority).`}
            </div>
          </div>

          <ToggleRow
            title="Category Hint for the Imposter"
            description="Show the secret word's category (e.g. “Nigerian Food”) to the Imposter."
            checked={config.showImposterCategoryHint}
            onChange={(next) => update({ showImposterCategoryHint: next })}
            icon={config.showImposterCategoryHint ? <Eye size={17} /> : <EyeOff size={17} />}
          />

          {config.imposterCount > 1 || effectiveImposters > 1 ? (
            <ToggleRow
              title="Imposters Know Each Other"
              description="With 2+ imposters, show each other's names so they can bluff together."
              checked={config.impostersKnowEachOther}
              onChange={(next) => update({ impostersKnowEachOther: next })}
              icon={<Shield size={17} />}
              accent={PALETTE.terracotta}
            />
          ) : null}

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
                <OptionChip
                  key={option.value}
                  active={config.difficultyFilter === option.value}
                  onClick={() => update({ difficultyFilter: option.value })}
                  accent={option.value === "hard" ? PALETTE.terracotta : PALETTE.plum}
                >
                  {option.label}
                </OptionChip>
              ))}
            </div>
          </div>
        </div>
      </Card>
    ),
  };

  const timersStep: SetupWizardStep = {
    id: "timers",
    shortLabel: "Timers",
    title: "Timers & Pacing",
    subtitle: "Set discussion clock, vote timer, and auto-reveal.",
    content: (
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Timer size={18} color={PALETTE.plum} />
          <SectionTitle hint="Set discussion to Off for relaxed, GM-paced rounds.">
            Clue Circle & Voting Timers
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
              <Clock size={14} color={PALETTE.plum} /> Discussion Timer
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {discussionOptions.map((seconds) => (
                <OptionChip
                  key={seconds}
                  active={config.discussionDurationSec === seconds}
                  onClick={() => update({ discussionDurationSec: seconds })}
                >
                  {seconds === 0 ? "Off" : `${seconds}s`}
                </OptionChip>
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
              <Vote size={14} color={PALETTE.plum} /> Voting Timer
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {voteOptions.map((seconds) => (
                <OptionChip
                  key={seconds}
                  active={config.voteDurationSec === seconds}
                  onClick={() => update({ voteDurationSec: seconds })}
                >
                  {seconds}s
                </OptionChip>
              ))}
            </div>
          </div>

          <ToggleRow
            title="Auto-Reveal When Everyone Votes"
            description="Jump straight to the unmasking as soon as all connected players lock a vote."
            checked={config.autoRevealOnAllVoted}
            onChange={(next) => update({ autoRevealOnAllVoted: next })}
            icon={<Sparkles size={17} />}
          />
        </div>
      </Card>
    ),
  };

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
      <Clock size={16} color={PALETTE.plum} />
      <span>
        {config.roundCount} {config.roundCount === 1 ? "round" : "rounds"} · about{" "}
        {estimatedMinutes} {estimatedMinutes === 1 ? "minute" : "minutes"} of bluffing
      </span>
      <span
        className="imposter-chip"
        style={{
          marginLeft: "auto",
          background: PALETTE.plumSoft,
          color: PALETTE.plum,
          border: "1px solid #DFC2D3",
          fontSize: 11,
        }}
      >
        {effectiveImposters} {effectiveImposters === 1 ? "imposter" : "imposters"}
      </span>
    </div>
  );

  return (
    <div
      className="imposter-scope"
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <ImposterStyles />
      <SetupWizard
        steps={[decksStep, rolesStep, timersStep]}
        accentColor={PALETTE.plum}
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
