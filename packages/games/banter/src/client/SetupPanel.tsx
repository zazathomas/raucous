import type { ContentPackMeta, ParticipantPublic } from "@raucous/shared";
import type { GameSetupProps } from "@raucous/game-sdk";
import {
  Check,
  Clock,
  Flame,
  Layers,
  MessageSquareText,
  Settings2,
  Shuffle,
  Sparkles,
  Swords,
  Timer,
  Users,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useState } from "react";

import {
  BANTER_DEFAULT_PACK_IDS,
  BANTER_GAME_ID,
  BANTER_MAX_ANSWER_LENGTH,
  BANTER_ROUND_COUNT_OPTIONS,
  BANTER_VOTE_SECONDS_OPTIONS,
  BANTER_WRITE_SECONDS_OPTIONS,
  banterMatchupModeLabel,
  banterResolveMatchupKind,
} from "../shared/index.js";
import type { BanterConfig, BanterRoundType } from "../shared/index.js";
import { BanterStyles, SectionTitle } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

interface PackOption {
  id: string;
  title: string;
  description?: string;
  category: string;
  itemCount: number;
  isBuiltin: boolean;
  roundType: BanterRoundType;
}

const BUILTIN_PACK_FALLBACK: PackOption[] = [
  {
    id: BANTER_DEFAULT_PACK_IDS[0],
    title: "Lagos & Everyday Madness",
    description:
      "Danfo conductors, NEPA surprises, Third Mainland Bridge traffic and the glorious chaos of everyday Lagos.",
    category: "Naija Banter",
    itemCount: 30,
    isBuiltin: true,
    roundType: "standard",
  },
  {
    id: BANTER_DEFAULT_PACK_IDS[1],
    title: "Nigerian Parents & Aunties",
    description:
      "Mummy's freezer, Daddy's 2am questions, Aunty's silent judgment and family WhatsApp drama.",
    category: "Naija Banter",
    itemCount: 30,
    isBuiltin: true,
    roundType: "standard",
  },
  {
    id: BANTER_DEFAULT_PACK_IDS[2],
    title: "Love, Talking Stages & Soft Life",
    description:
      "Talking stages, first dates, Detty December romances and the soft life you can almost afford.",
    category: "Naija Banter",
    itemCount: 30,
    isBuiltin: true,
    roundType: "standard",
  },
  {
    id: BANTER_DEFAULT_PACK_IDS[3],
    title: "Grand Finale Showdowns",
    description: "Twenty iconic all-in prompts for the double-points Grand Finale. No hiding, no mercy.",
    category: "Naija Banter",
    itemCount: 20,
    isBuiltin: true,
    roundType: "final",
  },
  {
    id: "builtin-banter-global",
    title: "Global Party Captions",
    description:
      "Universal fill-in-the-blank and POV prompts for any room on earth: awkward meetings, group chat chaos, dating apps, airports, roommates and family dinners.",
    category: "Global Banter",
    itemCount: 30,
    isBuiltin: true,
    roundType: "standard",
  },
  {
    id: "builtin-banter-global-final",
    title: "Global Grand Finale",
    description:
      "Fifteen punchy universal prompts for the double-points All-In finale. Last chance to steal the crown.",
    category: "Global Banter",
    itemCount: 15,
    isBuiltin: true,
    roundType: "final",
  },
];

function inferPackRoundType(pack: Pick<PackOption, "id" | "title" | "category">): BanterRoundType {
  const haystack = `${pack.id} ${pack.title} ${pack.category}`.toLowerCase();
  return haystack.includes("finale") || haystack.includes("final") || haystack.includes("grand")
    ? "final"
    : "standard";
}

const ALL_EDITIONS = "__all__";

/** Ordered list of distinct pack categories (editions) present in the room's packs. */
function editionFilterOptions(packs: readonly PackOption[]): string[] {
  const seen: string[] = [];
  for (const pack of packs) {
    const category = pack.category.trim();
    if (!category || seen.includes(category)) continue;
    seen.push(category);
  }
  return seen;
}

function packOptionFromMeta(meta: ContentPackMeta): PackOption {
  const roundType = inferPackRoundType({
    id: meta.id,
    title: meta.title,
    category: meta.category,
  });
  return {
    id: meta.id,
    title: meta.title,
    description: meta.description,
    category: meta.category,
    itemCount: meta.itemCount,
    isBuiltin: meta.isBuiltin,
    roundType,
  };
}

function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="banter-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14, ...style }}
    >
      {children}
    </div>
  );
}

function SegmentedButton({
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
      className="banter-btn"
      onClick={onClick}
      aria-pressed={active}
      style={{
        flex: 1,
        padding: "10px 12px",
        fontSize: 14,
        background: active ? accent : PALETTE.card,
        color: active ? "#FFFFFF" : PALETTE.espresso,
        border: `1px solid ${active ? accent : PALETTE.borderStrong}`,
        boxShadow: active
          ? `0 4px 0 color-mix(in srgb, ${accent} 68%, #000)`
          : "var(--g-btn-shadow, 0 3px 0 rgba(31, 26, 23, 0.1))",
      }}
    >
      {children}
    </button>
  );
}

function ModeCard({
  active,
  onClick,
  icon,
  title,
  description,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  description: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      className="banter-btn"
      onClick={onClick}
      aria-pressed={active}
      style={{
        flex: "1 1 170px",
        padding: "13px 13px",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 5,
        textAlign: "left",
        background: active ? PALETTE.plum : PALETTE.card,
        color: active ? "#FFFFFF" : PALETTE.espresso,
        border: `1.5px solid ${active ? PALETTE.plum : PALETTE.borderStrong}`,
        boxShadow: active
          ? `0 4px 0 ${PALETTE.plumDeep}`
          : "var(--g-btn-shadow, 0 3px 0 rgba(31, 26, 23, 0.1))",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 7, width: "100%" }}>
        {icon}
        <span style={{ fontSize: 14, fontWeight: 800 }}>{title}</span>
        {badge ? (
          <span
            className="banter-chip"
            style={{
              marginLeft: "auto",
              background: active ? "rgba(255,255,255,0.22)" : PALETTE.ochreSoft,
              color: active ? "#FFFFFF" : "#8A6012",
              border: "none",
              fontSize: 10,
              padding: "2px 7px",
            }}
          >
            {badge}
          </span>
        ) : null}
      </span>
      <span style={{ fontSize: 11, fontWeight: 600, opacity: active ? 0.92 : 0.78, lineHeight: 1.35 }}>
        {description}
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
  onOpenPackEditor,
}: GameSetupProps<BanterConfig>) {
  const competing: ParticipantPublic[] = participants.filter(
    (p) => !(p.isGm && p.gmMode === "moderating"),
  );
  const competingCount = competing.length;

  const banterPacks = packs.filter((p) => p.gameId === BANTER_GAME_ID);
  const packOptions: PackOption[] =
    banterPacks.length > 0 ? banterPacks.map(packOptionFromMeta) : BUILTIN_PACK_FALLBACK;
  const [editionFilter, setEditionFilter] = useState<string>(ALL_EDITIONS);
  const editions = editionFilterOptions(packOptions);
  const activeEdition = editions.includes(editionFilter) ? editionFilter : ALL_EDITIONS;
  const visiblePackOptions =
    activeEdition === ALL_EDITIONS
      ? packOptions
      : packOptions.filter((pack) => pack.category === activeEdition);
  const editionPackIds = visiblePackOptions.map((pack) => pack.id);

  const roundOptions: number[] = [...BANTER_ROUND_COUNT_OPTIONS];
  if (!roundOptions.includes(config.roundCount)) {
    roundOptions.push(config.roundCount);
    roundOptions.sort((a, b) => a - b);
  }
  const writeOptions: number[] = [...BANTER_WRITE_SECONDS_OPTIONS];
  if (!writeOptions.includes(config.writeSeconds)) {
    writeOptions.push(config.writeSeconds);
    writeOptions.sort((a, b) => a - b);
  }
  const voteOptions: number[] = [...BANTER_VOTE_SECONDS_OPTIONS];
  if (!voteOptions.includes(config.voteSeconds)) {
    voteOptions.push(config.voteSeconds);
    voteOptions.sort((a, b) => a - b);
  }

  const update = (patch: Partial<BanterConfig>) => {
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

  const useEdition = (category: string) => {
    const ids = packOptions.filter((pack) => pack.category === category).map((pack) => pack.id);
    if (ids.length === 0) return;
    update({ packIds: ids });
  };

  const resolvedKind = banterResolveMatchupKind(config.matchupMode, competingCount, "standard");
  const standardRounds = Math.max(0, config.roundCount - 1);
  const duelsPerRound =
    resolvedKind === "duel" ? Math.max(1, Math.floor(competingCount / 2)) : 1;
  const totalClashes = standardRounds * duelsPerRound + 1;
  const totalSeconds =
    config.roundCount * (config.writeSeconds + 10) +
    totalClashes * (config.voteSeconds + 12);
  const estimatedMinutes = Math.max(1, Math.round(totalSeconds / 60));

  const playerCountLabel = Math.max(1, competingCount);
  const formatHint =
    resolvedKind === "duel"
      ? `With ${competingCount} players, ${banterMatchupModeLabel(config.matchupMode)} resolves to 1v1 duels${competingCount % 2 === 1 ? " (last clash is a 3-way so nobody sits out!)" : ""}.`
      : config.matchupMode === "duels" && competingCount < 4
        ? `1v1 Duels needs at least 4 players — with ${playerCountLabel} players, every standard round runs as one All-In clash.`
        : `With ${playerCountLabel} players, every standard round runs as one All-In clash.`;

  return (
    <div
      className="banter-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <BanterStyles />

      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 4px" }}>
        <span
          style={{
            width: 36,
            height: 36,
            borderRadius: 12,
            background: PALETTE.plumSoft,
            color: PALETTE.plum,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Zap size={19} />
        </span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Banter Battle Setup</div>
          <div style={{ fontSize: 12, color: PALETTE.muted }}>
            {isGm
              ? "Pick your packs, match format, and punchline timers."
              : "Only the GM can change game settings."}
          </div>
        </div>
        <Settings2 size={18} color={PALETTE.muted} />
      </div>

      {/* Match format */}
      <Card>
        <SectionTitle hint="Auto runs All-In for 3–4 players and 1v1 duels for 5+, or force 1v1 Duels at 4+. The Finale is always All-In.">
          Clash Format
        </SectionTitle>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <ModeCard
            active={config.matchupMode === "auto"}
            onClick={() => update({ matchupMode: "auto" })}
            icon={<Shuffle size={16} />}
            title="Auto Pairing"
            badge="Recommended"
            description="All-In for up to 4 players, 1v1 duels for 5+ players. The Finale goes All-In for everyone."
          />
          <ModeCard
            active={config.matchupMode === "duels"}
            onClick={() => update({ matchupMode: "duels" })}
            icon={<Swords size={16} />}
            title="1v1 Duels"
            description="Quiplash-style: pair off, write on your own prompt, and the rest of the room votes on each clash one by one. Needs 4+ players."
          />
          <ModeCard
            active={config.matchupMode === "all_in"}
            onClick={() => update({ matchupMode: "all_in" })}
            icon={<Users size={16} />}
            title="All-In Table"
            description="Everyone gets the same prompt, writes one punchline, and votes for their favourite caption (never their own)."
          />
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 12,
            fontWeight: 600,
            color: PALETTE.muted,
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 12,
            padding: "9px 11px",
          }}
        >
          <MessageSquareText size={14} color={PALETTE.plum} />
          <span>{formatHint}</span>
        </div>
      </Card>

      {/* Packs */}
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
            <Layers size={18} color={PALETTE.plum} />
            <SectionTitle hint="Tap packs to include or drop them from the prompt shuffle.">
              Prompt Packs
            </SectionTitle>
          </div>
          {onOpenPackEditor ? (
            <button
              type="button"
              className="banter-btn banter-btn-ghost"
              onClick={() => onOpenPackEditor(BANTER_GAME_ID)}
              style={{ padding: "8px 12px", fontSize: 12, minHeight: 40 }}
            >
              Pack Workshop
            </button>
          ) : null}
        </div>

        {editions.length > 1 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  color: PALETTE.muted,
                }}
              >
                Edition
              </span>
              {[ALL_EDITIONS, ...editions].map((edition) => {
                const active = activeEdition === edition;
                const label = edition === ALL_EDITIONS ? "All" : edition;
                return (
                  <button
                    key={edition}
                    type="button"
                    className="banter-btn"
                    onClick={() => setEditionFilter(edition)}
                    aria-pressed={active}
                    style={{
                      padding: "6px 11px",
                      fontSize: 12,
                      fontWeight: 800,
                      minHeight: 40,
                      minWidth: 44,
                      borderRadius: 999,
                      background: active ? PALETTE.plum : PALETTE.card,
                      color: active ? "#FFFFFF" : PALETTE.espresso,
                      border: `1px solid ${active ? PALETTE.plum : PALETTE.borderStrong}`,
                      boxShadow: active
                        ? `0 2px 0 ${PALETTE.plumDeep}`
                        : "0 2px 0 rgba(31, 26, 23, 0.08)",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
              {activeEdition !== ALL_EDITIONS ? (
                <button
                  type="button"
                  className="banter-btn banter-btn-ghost"
                  onClick={() => useEdition(activeEdition)}
                  aria-label={`Use this edition: ${activeEdition}`}
                  style={{
                    padding: "6px 11px",
                    fontSize: 12,
                    minHeight: 40,
                    minWidth: 44,
                    borderRadius: 999,
                    marginLeft: "auto",
                  }}
                >
                  <Sparkles size={12} /> Use this edition
                </button>
              ) : null}
            </div>
            {activeEdition !== ALL_EDITIONS ? (
              <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: PALETTE.muted, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
                {visiblePackOptions.length}{" "}
                {visiblePackOptions.length === 1 ? "pack" : "packs"} in {activeEdition}
                {editionPackIds.length > 0 &&
                editionPackIds.length === config.packIds.length &&
                editionPackIds.every((id) => config.packIds.includes(id))
                  ? " · in play"
                  : ""}
              </span>
            ) : null}
          </div>
        ) : null}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 190px), 1fr))",
            gap: 10,
          }}
        >
          {visiblePackOptions.map((pack) => {
            const selected = config.packIds.includes(pack.id);
            const lockLast = selected && config.packIds.length <= 1;
            const isFinalPack = pack.roundType === "final";
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => togglePack(pack.id)}
                aria-pressed={selected}
                disabled={lockLast}
                className="banter-btn"
                style={{
                  textAlign: "left",
                  padding: "12px 12px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "stretch",
                  gap: 5,
                  background: selected ? PALETTE.plumSoft : PALETTE.card,
                  color: PALETTE.espresso,
                  border: `1.5px solid ${selected ? PALETTE.plum : PALETTE.border}`,
                  boxShadow: selected
                    ? `0 3px 0 color-mix(in srgb, ${PALETTE.plum} 40%, transparent)`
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
                  <span style={{ fontSize: 13, fontWeight: 800, lineHeight: 1.25 }}>
                    {pack.title}
                  </span>
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 7,
                      flexShrink: 0,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: selected ? PALETTE.plum : PALETTE.cardAlt,
                      color: selected ? "#FFFFFF" : "transparent",
                      border: `1px solid ${selected ? PALETTE.plum : PALETTE.borderStrong}`,
                    }}
                    aria-hidden="true"
                  >
                    <Check size={13} strokeWidth={3} />
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span
                    className="banter-chip"
                    style={{
                      background: selected ? PALETTE.card : PALETTE.cardAlt,
                      color: PALETTE.muted,
                      border: `1px solid ${PALETTE.border}`,
                      fontSize: 10,
                      padding: "2px 7px",
                    }}
                  >
                    {pack.category}
                  </span>
                  <span
                    className="banter-chip"
                    style={{
                      background: isFinalPack ? PALETTE.ochreSoft : PALETTE.card,
                      color: isFinalPack ? "#8A6012" : PALETTE.plum,
                      border: `1px solid ${isFinalPack ? PALETTE.ochreBorder : PALETTE.border}`,
                      fontSize: 10,
                      padding: "2px 7px",
                    }}
                  >
                    {isFinalPack ? <Flame size={10} /> : null}
                    {isFinalPack ? "Finale" : "Standard"}
                  </span>
                  <span
                    className="banter-tabular"
                    style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted, marginLeft: "auto" }}
                  >
                    {pack.itemCount} prompts
                  </span>
                </div>
                {pack.description ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: selected ? PALETTE.espresso : PALETTE.muted,
                      lineHeight: 1.35,
                      opacity: 0.85,
                    }}
                  >
                    {pack.description}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Rounds & timers */}
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Timer size={18} color={PALETTE.plum} />
          <SectionTitle hint="Every match ends with one double-points Grand Finale round.">
            Rounds & Timers
          </SectionTitle>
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
            <Users size={15} color={PALETTE.plum} />
            Total Rounds
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {roundOptions.map((count) => (
              <SegmentedButton
                key={count}
                active={config.roundCount === count}
                onClick={() => update({ roundCount: count })}
              >
                <span style={{ display: "flex", flexDirection: "column", gap: 1, alignItems: "center" }}>
                  <span>{count} rounds</span>
                  <span style={{ fontSize: 10, fontWeight: 600, opacity: 0.8 }}>
                    {count - 1} standard + Finale
                  </span>
                </span>
              </SegmentedButton>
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
            <Clock size={15} color={PALETTE.plum} />
            Writing Timer
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {writeOptions.map((seconds) => (
              <SegmentedButton
                key={seconds}
                active={config.writeSeconds === seconds}
                onClick={() => update({ writeSeconds: seconds })}
                accent={PALETTE.plum}
              >
                {seconds}s
              </SegmentedButton>
            ))}
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted, marginTop: 6 }}>
            Max {BANTER_MAX_ANSWER_LENGTH} characters per punchline.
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
            <Swords size={15} color={PALETTE.plum} />
            Voting Timer (per clash)
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {voteOptions.map((seconds) => (
              <SegmentedButton
                key={seconds}
                active={config.voteSeconds === seconds}
                onClick={() => update({ voteSeconds: seconds })}
                accent={PALETTE.sage}
              >
                {seconds}s
              </SegmentedButton>
            ))}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 12,
            fontWeight: 600,
            color: PALETTE.espresso,
            background: PALETTE.ochreSoft,
            border: `1px solid ${PALETTE.ochreBorder}`,
            borderRadius: 12,
            padding: "9px 11px",
          }}
        >
          <Flame size={14} color="#8A6012" />
          <span>
            Grand Finale: +200 pts per vote (2×) and +250 when all votes cast land on one punchline (2+ votes).
          </span>
        </div>
      </Card>

      {/* Estimate */}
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
          {config.roundCount} {config.roundCount === 1 ? "round" : "rounds"} · {totalClashes}{" "}
          {totalClashes === 1 ? "clash" : "clashes"} · about {estimatedMinutes}{" "}
          {estimatedMinutes === 1 ? "minute" : "minutes"} of party banter
        </span>
      </div>
    </div>
  );
}
