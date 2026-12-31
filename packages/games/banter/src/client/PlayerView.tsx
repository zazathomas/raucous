import type { ActiveTimerPublic, LeaderboardSnapshot } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Flame,
  Lock,
  Medal,
  PartyPopper,
  PenLine,
  Send,
  ShieldCheck,
  Sparkles,
  Swords,
  ThumbsUp,
  Timer,
  Trophy,
  Users,
  Vote,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

import type {
  BanterAction,
  BanterMyPrompt,
  BanterView,
  BanterVotingView,
} from "../shared/index.js";
import {
  BANTER_VOTING_TIMER_ID,
  BANTER_WRITING_TIMER_ID,
  banterMatchupKindLabel,
  banterVotingNotice,
} from "../shared/index.js";
import {
  AvatarBadge,
  BanterStyles,
  CountdownDisplay,
  GmControlBar,
  PausedBanner,
  PodiumBoard,
  ProgressMeter,
  PromptBanner,
  RevealBoard,
  RoundRecapList,
  RoundTypeChip,
  ScoreTable,
  SectionTitle,
  StandingsBoard,
  YouPromptHint,
  useGameTimer,
} from "./primitives.js";
import type { GameTimerState } from "./primitives.js";
import { PALETTE } from "./theme.js";

type BanterDispatch = GameViewProps<BanterView, BanterAction>["dispatch"];

/* -------------------------------------------------------------------------- */
/* Shared local pieces                                                        */
/* -------------------------------------------------------------------------- */

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="banter-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 14,
        minHeight: 320,
      }}
    >
      <BanterStyles />
      {children}
    </div>
  );
}

function PlayerCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      className="banter-card"
      style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, ...style }}
    >
      {children}
    </div>
  );
}

function NoteBox({
  children,
  tone = "neutral",
  icon,
}: {
  children: ReactNode;
  tone?: "neutral" | "plum" | "sage" | "ochre";
  icon?: ReactNode;
}) {
  const styles: Record<string, { bg: string; fg: string; border: string }> = {
    neutral: { bg: PALETTE.cardAlt, fg: PALETTE.espresso, border: PALETTE.border },
    plum: { bg: PALETTE.plumSoft, fg: PALETTE.espresso, border: PALETTE.borderStrong },
    sage: { bg: PALETTE.sageSoft, fg: PALETTE.sage, border: PALETTE.sageBorder },
    ochre: { bg: PALETTE.ochreSoft, fg: "#8A6012", border: PALETTE.ochreBorder },
  };
  const s = styles[tone] ?? styles.neutral!;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        fontSize: 12.5,
        fontWeight: 700,
        lineHeight: 1.4,
        color: s.fg,
        background: s.bg,
        border: `1px solid ${s.border}`,
        borderRadius: 13,
        padding: "9px 11px",
      }}
    >
      {icon ? <span style={{ flexShrink: 0, marginTop: 1 }}>{icon}</span> : null}
      <span>{children}</span>
    </div>
  );
}

function TopProgress({
  view,
  onOpenLeaderboard,
}: {
  view: BanterView;
  onOpenLeaderboard?: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        fontSize: 12,
        fontWeight: 700,
        color: PALETTE.muted,
        padding: "0 2px",
        flexWrap: "wrap",
      }}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <Zap size={14} color={PALETTE.plum} />
        Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} ·{" "}
        {view.roundType === "final" ? "Grand Finale" : "Standard"}
      </span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0, maxWidth: "100%" }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, maxWidth: "min(52vw, 360px)" }}>
          {view.packTitles[0] ?? "Banter Battle"}
        </span>
        {onOpenLeaderboard ? (
          <button
            type="button"
            className="banter-btn banter-btn-dark"
            onClick={onOpenLeaderboard}
            style={{ padding: "6px 12px", fontSize: 12, minHeight: 40 }}
          >
            <Trophy size={12} /> Scores
          </button>
        ) : null}
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: intro                                                               */
/* -------------------------------------------------------------------------- */

function IntroPhase({
  view,
  leaderboard,
  dispatch,
}: {
  view: BanterView;
  leaderboard: LeaderboardSnapshot | null;
  dispatch: BanterDispatch;
}) {
  const isFinal = view.roundType === "final";
  const hasScores = leaderboard?.entries.some((entry) => entry.score > 0) ?? false;

  return (
    <>
      <PlayerCard>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <RoundTypeChip roundType={view.roundType} />
          <span
            className="banter-chip"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            {view.matchupMode === "all_in" ? <Users size={13} /> : <Swords size={13} />}
            {banterMatchupKindLabel(view.matchupMode)}
          </span>
          {isFinal ? (
            <span
              className="banter-chip"
              style={{
                background: PALETTE.ochre,
                color: PALETTE.ink,
                border: `1px solid color-mix(in srgb, ${PALETTE.ochre} 65%, #000)`,
              }}
            >
              <Flame size={13} /> 2× Points
            </span>
          ) : null}
        </div>

        <div
          className="banter-display"
          style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.06, color: PALETTE.espresso }}
        >
          {isFinal ? "Grand Finale Showdown" : `Round ${view.roundNumber}: Banter Time`}
        </div>

        <div style={{ fontSize: 14, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.45 }}>
          {view.matchupMode === "all_in"
            ? "One prompt for the whole table. Everyone writes one punchline, then the room votes for the funniest — you can never vote for your own!"
            : "Quiplash-style duels! You and a rival get your own prompt, then the rest of the room votes on each clash one by one. Authors sit out their own clash."}
        </div>

        {isFinal ? (
          <NoteBox tone="ochre" icon={<Flame size={15} />}>
            Grand Finale rules: every vote is worth 200 points (2×), and a Clean Sweep (all votes
            cast on one punchline, 2+ votes) pays a 250-point Banter Knockout bonus. Every clash
            is All-In — no hiding!
          </NoteBox>
        ) : null}

        {view.isCompeting ? (
          <NoteBox tone="sage" icon={<PenLine size={15} />}>
            You're in! Clear your head and get your sharpest punchline ready.
          </NoteBox>
        ) : view.isModerating ? (
          <NoteBox tone="plum" icon={<ShieldCheck size={15} />}>
            You're moderating this round. Start writing once the table is ready — only you can see
            every prompt and live tally.
          </NoteBox>
        ) : (
          <NoteBox tone="neutral" icon={<Eye size={15} />}>
            You're watching this round from the sidelines.
          </NoteBox>
        )}

        {view.packTitles.length > 0 ? (
          <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
            Packs in play: {view.packTitles.join(" · ")}
          </div>
        ) : null}
      </PlayerCard>

      {hasScores && leaderboard ? (
        <PlayerCard>
          <StandingsBoard leaderboard={leaderboard} />
        </PlayerCard>
      ) : null}

      <GmControlBar view={view} dispatch={dispatch} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: writing                                                             */
/* -------------------------------------------------------------------------- */

function CaptionComposer({
  prompt,
  paused,
  dispatch,
}: {
  prompt: BanterMyPrompt;
  paused: boolean;
  dispatch: BanterDispatch;
}) {
  const [draft, setDraft] = useState(prompt.caption);
  const lastServerRef = useRef(prompt.caption);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const submitUnlockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (prompt.caption !== lastServerRef.current) {
      lastServerRef.current = prompt.caption;
      setDraft(prompt.caption);
    }
  }, [prompt.caption]);

  useEffect(() => {
    return () => {
      if (submitUnlockTimerRef.current !== null) {
        window.clearTimeout(submitUnlockTimerRef.current);
      }
    };
  }, []);

  const trimmed = draft.replace(/\s+/g, " ").trim();
  const unchanged = trimmed === prompt.caption.trim();
  const overLimit = draft.length > prompt.maxLength;
  const canSubmit =
    !paused && !submitting && trimmed.length > 0 && !overLimit && !(prompt.submitted && unchanged);
  const nearLimit = draft.length >= prompt.maxLength - 10;

  const submit = () => {
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    if (submitUnlockTimerRef.current !== null) {
      window.clearTimeout(submitUnlockTimerRef.current);
    }
    submitUnlockTimerRef.current = window.setTimeout(() => {
      submittingRef.current = false;
      setSubmitting(false);
      submitUnlockTimerRef.current = null;
    }, 350);
    dispatch({ type: "submit_caption", text: trimmed });
  };

  return (
    <PlayerCard style={{ padding: 14, gap: 10 }}>
      <PromptBanner prompt={prompt.prompt} label="Your prompt" compact />

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <YouPromptHint />
        {prompt.submitted ? (
          <span
            className="banter-chip"
            style={{
              background: PALETTE.sageSoft,
              color: PALETTE.sage,
              border: `1px solid ${PALETTE.sageBorder}`,
            }}
          >
            <CheckCircle2 size={12} /> Locked in
          </span>
        ) : (
          <span
            className="banter-chip"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <PenLine size={12} /> Waiting for your punchline
          </span>
        )}
      </div>

      <textarea
        className="banter-input"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            submit();
          }
        }}
        maxLength={prompt.maxLength}
        rows={3}
        placeholder="Type your funniest punchline…"
        disabled={paused}
        aria-label="Your punchline"
        style={{
          resize: "vertical",
          minHeight: 72,
          fontSize: 17,
          fontWeight: 700,
          lineHeight: 1.35,
          fontFamily: "var(--g-font-body, var(--g-font-sans))",
        }}
      />

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <span
          className="banter-tabular"
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: nearLimit ? PALETTE.terracotta : PALETTE.muted,
          }}
        >
          {draft.length}/{prompt.maxLength} characters
        </span>
        <button
          type="button"
          className={`banter-btn ${
            prompt.submitted && unchanged ? "banter-btn-ghost" : "banter-btn-primary"
          }`}
          onClick={submit}
          disabled={!canSubmit}
          style={{ padding: "10px 16px", fontSize: 14 }}
        >
          {prompt.submitted ? (
            unchanged ? (
              <>
                <Check size={15} /> Locked in
              </>
            ) : (
              <>
                <Send size={15} /> Update punchline
              </>
            )
          ) : (
            <>
              <Send size={15} /> Lock in punchline
            </>
          )}
        </button>
      </div>

      <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
        You can tweak your caption until writing closes. Tip: press Ctrl/Cmd + Enter to lock it in.
      </div>
    </PlayerCard>
  );
}

function ModeratorWritingOverview({ view }: { view: BanterView }) {
  if (!view.moderatorMatchups || view.moderatorMatchups.length === 0) return null;
  return (
    <PlayerCard>
      <SectionTitle hint="Moderator-only preview — players never see other prompts or captions.">
        Live Writing Board
      </SectionTitle>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {view.moderatorMatchups.map((matchup) => (
          <div
            key={matchup.matchupId}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              padding: "12px 12px",
              borderRadius: 14,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.plum }}>
                Clash {matchup.matchupIndex + 1} · {banterMatchupKindLabel(matchup.kind, matchup.authors.length)}
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
                {matchup.prompt.category}
              </span>
            </div>
            <div className="banter-display" style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.3, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {matchup.prompt.prompt}
            </div>
            {matchup.authors.map((author) => (
              <div
                key={author.participantId}
                style={{ display: "flex", alignItems: "flex-start", gap: 8 }}
              >
                <AvatarBadge color={author.avatarColor} icon={author.avatarIcon} size={24} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 800 }}>
                    {author.nickname}
                    {author.isBlank ? (
                      <span style={{ fontWeight: 600, color: PALETTE.muted }}> · writing…</span>
                    ) : null}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: author.isBlank ? PALETTE.muted : PALETTE.espresso,
                      fontStyle: author.isBlank ? "italic" : "normal",
                      lineHeight: 1.35,
                      wordBreak: "break-word",
                    }}
                  >
                    {author.isBlank ? "(No caption yet)" : author.caption}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </PlayerCard>
  );
}

function WritingPhase({
  view,
  timer,
  dispatch,
}: {
  view: BanterView;
  timer: GameTimerState;
  dispatch: BanterDispatch;
}) {
  const progress = view.writingProgress;
  const myPrompt = view.myPrompts[0] ?? null;

  return (
    <>
      <PlayerCard style={{ gap: 8, padding: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <RoundTypeChip roundType={view.roundType} />
          <span
            className="banter-chip"
            style={{
              background: PALETTE.plumSoft,
              color: PALETTE.plum,
              border: `1px solid ${PALETTE.borderStrong}`,
            }}
          >
            <PenLine size={13} /> Writing Phase
          </span>
        </div>

        <CountdownDisplay
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          paused={timer.paused || view.paused}
          accent={PALETTE.plum}
          size={40}
        />

        {progress ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12,
                fontWeight: 800,
                color: PALETTE.muted,
              }}
            >
              <span>Punchlines locked in</span>
              <span className="banter-tabular">
                {progress.submittedCount} / {progress.assignedCount}
              </span>
            </div>
            <ProgressMeter
              value={progress.submittedCount}
              total={progress.assignedCount}
              accent={PALETTE.plum}
            />
          </div>
        ) : null}

        {view.paused ? <PausedBanner /> : null}
      </PlayerCard>

      {view.isCompeting && myPrompt ? (
        view.myPrompts.map((prompt) => (
          <CaptionComposer
            key={prompt.matchupId}
            prompt={prompt}
            paused={view.paused}
            dispatch={dispatch}
          />
        ))
      ) : view.isCompeting ? (
        <PlayerCard>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 13,
                background: PALETTE.plumSoft,
                color: PALETTE.plum,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Clock size={19} />
            </span>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>You joined mid-round</div>
              <div style={{ fontSize: 13, color: PALETTE.muted, fontWeight: 600, lineHeight: 1.45 }}>
                Sit tight: you'll vote on this round's anonymous punchlines, then jump into the
                writing in the next round.
              </div>
            </div>
          </div>
        </PlayerCard>
      ) : (
        <PlayerCard>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
              textAlign: "center",
              padding: "8px 4px",
            }}
          >
            <span
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: PALETTE.plumSoft,
                color: PALETTE.plum,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PenLine size={22} />
            </span>
            <div className="banter-display" style={{ fontSize: 20, fontWeight: 800 }}>
              The room is writing punchlines…
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
              {progress
                ? `${progress.submittedCount} of ${progress.assignedCount} players have locked in.`
                : "Get ready to vote on the captions."}
            </div>
          </div>
        </PlayerCard>
      )}

      {view.moderatorMatchups ? <ModeratorWritingOverview view={view} /> : null}
      <GmControlBar view={view} dispatch={dispatch} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: voting                                                              */
/* -------------------------------------------------------------------------- */

function VoteCaptionCard({
  caption,
  index,
  voting,
  paused,
  dispatch,
}: {
  caption: BanterVotingView["captions"][number];
  index: number;
  voting: BanterVotingView;
  paused: boolean;
  dispatch: BanterDispatch;
}) {
  const letter = String.fromCharCode(65 + index);
  const isSelected = voting.myVoteCaptionId === caption.captionId;
  const canPick = voting.canVote && !caption.isBlank && !caption.isOwn && !paused;

  const background = isSelected
    ? PALETTE.sageSoft
    : caption.isOwn
      ? PALETTE.plumSoft
      : caption.isBlank
        ? PALETTE.cardAlt
        : PALETTE.card;
  const borderColor = isSelected
    ? PALETTE.sage
    : caption.isOwn
      ? PALETTE.plum
      : PALETTE.border;

  return (
    <button
      type="button"
      className="banter-card"
      onClick={() => {
        if (!canPick) return;
        dispatch({ type: "vote_caption", captionId: caption.captionId });
      }}
      disabled={!canPick}
      aria-pressed={isSelected}
      aria-label={`Vote for caption ${letter}`}
      style={{
        padding: "14px 14px",
        display: "flex",
        alignItems: "flex-start",
        gap: 11,
        textAlign: "left",
        width: "100%",
        background,
        borderColor,
        borderWidth: isSelected || caption.isOwn ? "2px" : undefined,
        cursor: canPick ? "pointer" : "default",
        opacity: canPick || isSelected || caption.isOwn ? 1 : 0.82,
        transition: "transform 0.08s ease, border-color 0.15s ease, background 0.15s ease",
      }}
    >
      <span
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          flexShrink: 0,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 15,
          fontWeight: 900,
          background: isSelected
            ? PALETTE.sage
            : caption.isOwn
              ? PALETTE.plum
              : PALETTE.cardAlt,
          color: isSelected || caption.isOwn ? "#FFFFFF" : PALETTE.espresso,
          border: `1px solid ${isSelected ? PALETTE.sage : caption.isOwn ? PALETTE.plum : PALETTE.border}`,
        }}
      >
        {letter}
      </span>

      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 7 }}>
        <div
          className={caption.isBlank ? undefined : "banter-display"}
          style={{
            fontSize: 17,
            fontWeight: caption.isBlank ? 600 : 700,
            lineHeight: 1.32,
            fontStyle: caption.isBlank ? "italic" : "normal",
            color: caption.isBlank ? PALETTE.muted : PALETTE.espresso,
            wordBreak: "break-word",
          }}
        >
          {caption.text}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {isSelected ? (
            <span
              className="banter-chip"
              style={{
                background: PALETTE.sage,
                color: "#FFFFFF",
                border: "none",
                fontSize: 11,
              }}
            >
              <CheckCircle2 size={13} /> Your vote
            </span>
          ) : caption.isOwn ? (
            <span
              className="banter-chip"
              style={{
                background: PALETTE.plumSoft,
                color: PALETTE.plum,
                border: `1px solid ${PALETTE.plum}`,
                fontSize: 11,
              }}
            >
              <PenLine size={12} /> Your punchline
            </span>
          ) : caption.isBlank ? (
            <span
              className="banter-chip"
              style={{
                background: PALETTE.card,
                color: PALETTE.muted,
                border: `1px solid ${PALETTE.border}`,
                fontSize: 11,
              }}
            >
              <Lock size={12} /> Blank
            </span>
          ) : canPick ? (
            <span
              className="banter-chip"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.plum,
                border: `1px solid ${PALETTE.border}`,
                fontSize: 11,
              }}
            >
              <ThumbsUp size={12} /> Tap to vote
            </span>
          ) : null}

          {isSelected ? (
            <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.sage }}>
              Vote locked — waiting for the room
            </span>
          ) : null}
        </div>
      </div>

      <span
        aria-hidden="true"
        style={{
          width: 32,
          height: 32,
          borderRadius: 999,
          flexShrink: 0,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: isSelected ? PALETTE.sage : PALETTE.cardAlt,
          color: isSelected ? "#FFFFFF" : canPick ? PALETTE.plum : PALETTE.borderStrong,
          border: `1.5px solid ${isSelected ? PALETTE.sage : PALETTE.border}`,
        }}
      >
        {isSelected ? <Check size={17} strokeWidth={3} /> : <Vote size={16} />}
      </span>
    </button>
  );
}

function ModeratorVotingPanel({ view }: { view: BanterView }) {
  const tally = view.moderatorVoting;
  if (!tally) return null;
  return (
    <PlayerCard>
      <SectionTitle hint="Moderator-only: authors and live votes are hidden from players & stage until the reveal.">
        Live Vote Tally
      </SectionTitle>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {tally.captions.map((caption) => (
          <div
            key={caption.captionId}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              padding: "10px 11px",
              borderRadius: 13,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.plum }}>
                {caption.isBlank ? "No caption" : caption.authorName}
              </span>
              <span className="banter-tabular" style={{ fontSize: 12, fontWeight: 800 }}>
                {caption.voteCount} {caption.voteCount === 1 ? "vote" : "votes"}
              </span>
            </div>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: caption.isBlank ? PALETTE.muted : PALETTE.espresso,
                fontStyle: caption.isBlank ? "italic" : "normal",
                lineHeight: 1.35,
              }}
            >
              {caption.text}
            </div>
            {caption.voters.length > 0 ? (
              <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
                Voted by: {caption.voters.map((voter) => voter.voterNickname).join(", ")}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </PlayerCard>
  );
}

function VotingPhase({
  view,
  timer,
  dispatch,
}: {
  view: BanterView;
  timer: GameTimerState;
  dispatch: BanterDispatch;
}) {
  const voting = view.voting;

  if (!voting) {
    return (
      <PlayerCard>
        <div style={{ textAlign: "center", fontWeight: 700, color: PALETTE.muted }}>
          Loading the next clash…
        </div>
      </PlayerCard>
    );
  }

  const votingNotice = banterVotingNotice(view, voting);

  return (
    <>
      <PlayerCard style={{ gap: 12 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <RoundTypeChip roundType={view.roundType} />
            <span
              className="banter-chip"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.muted,
                border: `1px solid ${PALETTE.border}`,
              }}
            >
              <Swords size={13} /> Clash {voting.matchupIndex + 1} of {voting.matchupCount}
            </span>
            <span
              className="banter-chip"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.muted,
                border: `1px solid ${PALETTE.border}`,
              }}
            >
              {banterMatchupKindLabel(voting.kind, voting.captions.length)}
            </span>
          </div>
          {voting.multiplier > 1 ? (
            <span
              className="banter-chip"
              style={{
                background: PALETTE.ochre,
                color: PALETTE.ink,
                border: `1px solid color-mix(in srgb, ${PALETTE.ochre} 65%, #000)`,
              }}
            >
              <Flame size={13} /> 2× · {voting.perVotePoints} pts/vote
            </span>
          ) : null}
        </div>

        <PromptBanner prompt={voting.prompt} label="Vote for the funniest" compact />

        <CountdownDisplay
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          paused={timer.paused || view.paused}
          accent={PALETTE.sage}
          size={44}
        />

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 12,
              fontWeight: 800,
              color: PALETTE.muted,
            }}
          >
            <span>Room votes in</span>
            <span className="banter-tabular">
              {voting.votedCount} / {voting.eligibleVoterCount}
            </span>
          </div>
          <ProgressMeter
            value={voting.votedCount}
            total={voting.eligibleVoterCount}
            accent={PALETTE.sage}
          />
        </div>

        {view.paused ? <PausedBanner /> : null}

        {votingNotice === "can_vote" ? (
          <NoteBox tone="sage" icon={<ThumbsUp size={15} />}>
            {voting.kind === "all_in"
              ? "Pick the punchline that made you laugh — you can't vote for your own caption."
              : "Read both captions and lock in the funniest one for your vote."}
          </NoteBox>
        ) : votingNotice === "vote_locked" ? (
          <NoteBox tone="neutral" icon={<CheckCircle2 size={15} />}>
            Vote locked in! Waiting for the rest of the room before the reveal.
          </NoteBox>
        ) : votingNotice === "author_waiting" ? (
          <NoteBox tone="plum" icon={<Eye size={15} />}>
            {voting.kind === "duel"
              ? "You wrote in this clash — sit tight and watch live while the rest of the room votes!"
              : "Your punchline is the only one on the board — sit tight while the room votes!"}
          </NoteBox>
        ) : votingNotice === "sitting_out" ? (
          <NoteBox tone="neutral" icon={<Eye size={15} />}>
            You&apos;re sitting out this clash — you&apos;ll jump back in next round!
          </NoteBox>
        ) : votingNotice === "spectator" ? (
          <NoteBox tone="neutral" icon={<Eye size={15} />}>
            Spectating this clash. Only competing players can vote.
          </NoteBox>
        ) : null}
      </PlayerCard>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {voting.captions.map((caption, index) => (
          <VoteCaptionCard
            key={caption.captionId}
            caption={caption}
            index={index}
            voting={voting}
            paused={view.paused}
            dispatch={dispatch}
          />
        ))}
      </div>

      {view.moderatorVoting ? <ModeratorVotingPanel view={view} /> : null}
      <GmControlBar view={view} dispatch={dispatch} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: matchup reveal                                                      */
/* -------------------------------------------------------------------------- */

function RevealPhase({ view, dispatch }: { view: BanterView; dispatch: BanterDispatch }) {
  const reveal = view.matchupReveal;

  if (!reveal) {
    return (
      <PlayerCard>
        <div style={{ textAlign: "center", fontWeight: 700, color: PALETTE.muted }}>
          Tallying the votes…
        </div>
      </PlayerCard>
    );
  }

  const sweepEntry = reveal.entries.find((entry) => entry.isCleanSweep) ?? null;

  return (
    <>
      <PlayerCard style={{ gap: 12 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <RoundTypeChip roundType={view.roundType} />
            <span
              className="banter-chip"
              style={{
                background: PALETTE.plumSoft,
                color: PALETTE.plum,
                border: `1px solid ${PALETTE.borderStrong}`,
              }}
            >
              <Sparkles size={13} /> Reveal · Clash {reveal.matchupIndex + 1}
            </span>
          </div>
          <span
            className="banter-chip banter-tabular"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <Vote size={13} /> {reveal.totalVotes} {reveal.totalVotes === 1 ? "vote" : "votes"}
          </span>
        </div>

        <PromptBanner prompt={reveal.prompt} label="The prompt" compact />

        {reveal.cleanSweep && sweepEntry ? (
          <div
            className="banter-stamp"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "11px 13px",
              borderRadius: 15,
              background: PALETTE.ochreSoft,
              border: `2px solid ${PALETTE.ochre}`,
            }}
          >
            <span
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: PALETTE.ochre,
                color: PALETTE.ink,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Zap size={20} strokeWidth={2.6} />
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <span
                className="banter-display"
                style={{ fontSize: 18, fontWeight: 900, color: PALETTE.espresso }}
              >
                BANTER KNOCKOUT! {sweepEntry.authorName} swept it.
              </span>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#8A6012" }}>
                100% of the votes cast ({reveal.totalVotes}) — clean sweep bonus +{sweepEntry.knockoutBonus} pts!
              </span>
            </div>
          </div>
        ) : null}

        {reveal.multiplier > 1 ? (
          <NoteBox tone="ochre" icon={<Flame size={15} />}>
            Grand Finale multiplier: every vote is worth {reveal.perVotePoints} points (2×).
          </NoteBox>
        ) : null}
      </PlayerCard>

      <PlayerCard style={{ gap: 12 }}>
        <SectionTitle hint="Authors revealed — here's how the room voted.">
          The Clash, Unmasked
        </SectionTitle>
        <RevealBoard reveal={reveal} />
      </PlayerCard>

      <GmControlBar view={view} dispatch={dispatch} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: round scores                                                        */
/* -------------------------------------------------------------------------- */

function RoundScoresPhase({
  view,
  dispatch,
}: {
  view: BanterView;
  dispatch: BanterDispatch;
}) {
  const summary = view.roundSummary;
  if (!summary) {
    return (
      <PlayerCard>
        <div style={{ textAlign: "center", fontWeight: 700, color: PALETTE.muted }}>
          Adding up the punchlines…
        </div>
      </PlayerCard>
    );
  }

  const topRows = summary.standings.filter((row) => summary.roundTopIds.includes(row.participantId));
  const isFinalRound = summary.roundType === "final";

  return (
    <>
      <PlayerCard style={{ gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <RoundTypeChip roundType={summary.roundType} />
          <span
            className="banter-chip"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <Medal size={13} /> Round {summary.roundNumber} complete
          </span>
        </div>

        {topRows.length > 0 ? (
          <div
            className="banter-pop"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 11,
              padding: "12px 13px",
              borderRadius: 16,
              background: PALETTE.ochreSoft,
              border: `1.5px solid ${PALETTE.ochreBorder}`,
            }}
          >
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 13,
                background: PALETTE.ochre,
                color: PALETTE.ink,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Crown size={20} />
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "#8A6012",
                }}
              >
                {topRows.length > 1 ? "Round co-MVPs" : "Round MVP"}
              </span>
              <span className="banter-display" style={{ fontSize: 18, fontWeight: 900 }}>
                {topRows.map((row) => row.nickname).join(" & ")}
              </span>
              <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
                +{summary.roundTopPoints} {summary.roundTopPoints === 1 ? "point" : "points"} this round
              </span>
            </div>
          </div>
        ) : (
          <NoteBox tone="neutral" icon={<Sparkles size={15} />}>
            No points scored this round — everybody's saving their best banter for next time.
          </NoteBox>
        )}

        {isFinalRound ? (
          <NoteBox tone="ochre" icon={<Flame size={15} />}>
            Grand Finale complete — all vote points were doubled for this round.
          </NoteBox>
        ) : null}
      </PlayerCard>

      <PlayerCard style={{ gap: 12 }}>
        <SectionTitle hint="Points earned this round, plus total Banter Battle score.">
          Round {summary.roundNumber} Standings
        </SectionTitle>
        <ScoreTable rows={summary.standings} roundTopPoints={summary.roundTopPoints} />
      </PlayerCard>

      {summary.matchups.length > 0 ? (
        <PlayerCard style={{ gap: 12 }}>
          <SectionTitle hint="Every clash from this round at a glance.">Round Recap</SectionTitle>
          <RoundRecapList summary={summary} />
        </PlayerCard>
      ) : null}

      {!view.canActAsGm ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.muted,
          }}
        >
          <Timer size={14} />
          {view.roundNumber < view.totalRounds
            ? "Waiting for the GM to kick off the next round…"
            : "Waiting for the GM to crown the champion…"}
        </div>
      ) : null}

      <GmControlBar view={view} dispatch={dispatch} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: final podium                                                        */
/* -------------------------------------------------------------------------- */

function PodiumPhase({ view }: { view: BanterView }) {
  const podium = view.podium;
  if (!podium) {
    return (
      <PlayerCard>
        <div style={{ textAlign: "center", fontWeight: 700, color: PALETTE.muted }}>
          Crowning the champion…
        </div>
      </PlayerCard>
    );
  }

  return (
    <>
      <PlayerCard style={{ gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            className="banter-chip"
            style={{
              background: PALETTE.ochre,
              color: PALETTE.ink,
              border: `1px solid color-mix(in srgb, ${PALETTE.ochre} 65%, #000)`,
              letterSpacing: "0.08em",
            }}
          >
            <PartyPopper size={13} /> That's a wrap!
          </span>
          <span
            className="banter-chip"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <BadgeCheck size={13} /> Session points awarded
          </span>
        </div>
        <PodiumBoard podium={podium} />
      </PlayerCard>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 7,
          fontSize: 12,
          fontWeight: 700,
          color: PALETTE.muted,
          paddingBottom: 4,
        }}
      >
        <ArrowRight size={14} />
        Next up: tallies are in. Rematch for the crown whenever you're ready!
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Root component                                                             */
/* -------------------------------------------------------------------------- */

export function PlayerView({
  view,
  timers,
  leaderboard,
  dispatch,
  serverNow,
  onOpenLeaderboard,
}: GameViewProps<BanterView, BanterAction>) {
  const writingTimer = useGameTimer(
    timers as ActiveTimerPublic[],
    serverNow,
    BANTER_WRITING_TIMER_ID,
    view.config.writeSeconds,
    view.paused,
  );
  const votingTimer = useGameTimer(
    timers as ActiveTimerPublic[],
    serverNow,
    BANTER_VOTING_TIMER_ID,
    view.config.voteSeconds,
    view.paused,
  );

  let body: ReactNode;
  switch (view.phase) {
    case "intro":
      body = <IntroPhase view={view} leaderboard={leaderboard} dispatch={dispatch} />;
      break;
    case "writing":
      body = <WritingPhase view={view} timer={writingTimer} dispatch={dispatch} />;
      break;
    case "voting":
      body = <VotingPhase view={view} timer={votingTimer} dispatch={dispatch} />;
      break;
    case "matchup_reveal":
      body = <RevealPhase view={view} dispatch={dispatch} />;
      break;
    case "round_scores":
      body = <RoundScoresPhase view={view} dispatch={dispatch} />;
      break;
    case "final_podium":
      body = <PodiumPhase view={view} />;
      break;
    default:
      body = null;
  }

  return (
    <Scope>
      <TopProgress view={view} onOpenLeaderboard={onOpenLeaderboard} />
      {body}
    </Scope>
  );
}
