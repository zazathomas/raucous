import type { ActiveTimerPublic, ParticipantPublic } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Flame,
  Layers,
  Lock,
  Pause,
  PenLine,
  Play,
  ShieldCheck,
  Swords,
  Timer,
  Users,
  Vote,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import type { BanterAction, BanterView } from "../shared/index.js";
import {
  BANTER_VOTING_TIMER_ID,
  BANTER_WRITING_TIMER_ID,
  banterMatchupKindLabel,
} from "../shared/index.js";
import {
  AvatarBadge,
  BanterStyles,
  CountdownDisplay,
  GmControlBar,
  PausedBanner,
  PhaseTag,
  PodiumBoard,
  ProgressMeter,
  PromptBanner,
  RevealBoard,
  RoundRecapList,
  RoundTypeChip,
  ScoreTable,
  SectionTitle,
  useGameTimer,
} from "./primitives.js";
import type { GameTimerState } from "./primitives.js";
import { PALETTE } from "./theme.js";

type BanterDispatch = GameViewProps<BanterView, BanterAction>["dispatch"];

/* -------------------------------------------------------------------------- */
/* Local pieces                                                               */
/* -------------------------------------------------------------------------- */

function ModScope({ children }: { children: ReactNode }) {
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
      {children}
    </div>
  );
}

function ModCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      className="banter-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, ...style }}
    >
      {children}
    </div>
  );
}

function competingParticipants(participants: ParticipantPublic[]): ParticipantPublic[] {
  return participants.filter((p) => !(p.isGm && p.gmMode === "moderating"));
}

/* -------------------------------------------------------------------------- */
/* Intro                                                                      */
/* -------------------------------------------------------------------------- */

function ModeratorIntro({
  view,
  participants,
}: {
  view: BanterView;
  participants: ParticipantPublic[];
}) {
  const competing = competingParticipants(participants);
  const isFinal = view.roundType === "final";
  const expectedClashes =
    view.matchupMode === "duel" ? Math.max(1, Math.floor(competing.length / 2)) : 1;
  const oddDuel = view.matchupMode === "duel" && competing.length % 2 === 1;

  return (
    <>
      <ModCard>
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
          <span
            className="banter-chip banter-tabular"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            {expectedClashes} {expectedClashes === 1 ? "clash" : "clashes"}
          </span>
        </div>

        <div className="banter-display" style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.08 }}>
          {isFinal ? "Grand Finale — 2× Points" : `Round ${view.roundNumber} Setup`}
        </div>

        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.45 }}>
          {view.matchupMode === "all_in"
            ? "All-In clash: everyone gets the same prompt, writes one caption (max 140 chars), then votes for their favourite caption — never their own."
            : `Duels: ${competing.length} players pair into ${expectedClashes} clashes${
                oddDuel ? " (the last clash is a 3-way so nobody sits idle)" : ""
              }. Authors sit out their own clash while everybody else votes.`}
        </div>

        {isFinal ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12.5,
              fontWeight: 700,
              color: "#8A6012",
              background: PALETTE.ochreSoft,
              border: `1px solid ${PALETTE.ochreBorder}`,
              borderRadius: 13,
              padding: "9px 11px",
            }}
          >
            <Flame size={15} />
            Grand Finale: +200 pts per vote (2×) and +250 when all votes cast land on one punchline (2+ votes).
          </div>
        ) : null}
      </ModCard>

      <ModCard>
        <SectionTitle hint="Everyone who will be writing and voting this round.">
          Competing Players ({competing.length})
        </SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {competing.length === 0 ? (
            <span style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
              No competing players yet.
            </span>
          ) : (
            competing.map((player) => (
              <span
                key={player.id}
                className="banter-chip"
                style={{
                  background: PALETTE.cardAlt,
                  color: PALETTE.espresso,
                  border: `1px solid ${PALETTE.border}`,
                  padding: "5px 10px 5px 6px",
                }}
              >
                <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={22} />
                {player.nickname}
                {!player.connected ? (
                  <span style={{ fontSize: 10, fontWeight: 700, color: PALETTE.rust }}>
                    offline
                  </span>
                ) : null}
              </span>
            ))
          )}
        </div>
        {view.packTitles.length > 0 ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11,
              fontWeight: 700,
              color: PALETTE.muted,
              minWidth: 0,
              maxWidth: "100%",
            }}
          >
            <Layers size={13} style={{ flexShrink: 0 }} />
            <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {view.packTitles.join(" · ")}
            </span>
          </div>
        ) : null}
      </ModCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Writing                                                                    */
/* -------------------------------------------------------------------------- */

function ModeratorWritingBoard({ view }: { view: BanterView }) {
  const matchups = view.moderatorMatchups ?? [];
  if (matchups.length === 0) {
    return (
      <ModCard>
        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
          Waiting for the writing phase to start…
        </div>
      </ModCard>
    );
  }
  return (
    <ModCard>
      <SectionTitle hint="Moderator-only: every prompt, every author, every caption as it arrives.">
        Live Writing Board
      </SectionTitle>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {matchups.map((matchup) => (
          <div
            key={matchup.matchupId}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              padding: "12px 12px",
              borderRadius: 15,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.plum }}>
                Clash {matchup.matchupIndex + 1} · {banterMatchupKindLabel(matchup.kind, matchup.authors.length)}
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
                {matchup.prompt.category}
              </span>
            </div>
            <div className="banter-display" style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.28 }}>
              {matchup.prompt.prompt}
            </div>
            {matchup.authors.map((author) => (
              <div
                key={author.participantId}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 9,
                  padding: "8px 9px",
                  borderRadius: 12,
                  background: PALETTE.card,
                  border: `1px solid ${author.isBlank ? PALETTE.border : PALETTE.sageBorder}`,
                }}
              >
                <AvatarBadge color={author.avatarColor} icon={author.avatarIcon} size={26} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span style={{ fontSize: 12.5, fontWeight: 800 }}>{author.nickname}</span>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 10.5,
                        fontWeight: 800,
                        color: author.isBlank ? PALETTE.muted : PALETTE.sage,
                      }}
                    >
                      {author.isBlank ? <Clock size={11} /> : <CheckCircle2 size={11} />}
                      {author.isBlank ? "Writing…" : "Locked in"}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: author.isBlank ? PALETTE.muted : PALETTE.espresso,
                      fontStyle: author.isBlank ? "italic" : "normal",
                      lineHeight: 1.35,
                      wordBreak: "break-word",
                    }}
                  >
                    {author.isBlank ? "(No caption submitted yet)" : author.caption}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </ModCard>
  );
}

function ModeratorWriting({
  view,
  timer,
  dispatch,
}: {
  view: BanterView;
  timer: GameTimerState;
  dispatch: BanterDispatch;
}) {
  const progress = view.writingProgress;
  return (
    <>
      <ModCard style={{ gap: 12 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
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
          size={52}
        />

        {progress ? (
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
              <span>Punchlines locked in</span>
              <span className="banter-tabular">
                {progress.submittedCount} / {progress.assignedCount} ({progress.connectedCount}{" "}
                online)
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

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="banter-btn banter-btn-ghost"
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{ padding: "9px 13px", fontSize: 13 }}
          >
            {view.paused ? <Play size={14} /> : <Pause size={14} />}
            {view.paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className="banter-btn banter-btn-sage"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{ padding: "9px 15px", fontSize: 13 }}
          >
            <Lock size={14} /> Close Writing
          </button>
        </div>
      </ModCard>

      <ModeratorWritingBoard view={view} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Voting                                                                     */
/* -------------------------------------------------------------------------- */

function ModeratorVoting({
  view,
  timer,
  dispatch,
}: {
  view: BanterView;
  timer: GameTimerState;
  dispatch: BanterDispatch;
}) {
  const voting = view.voting;
  const tally = view.moderatorVoting;

  if (!voting) {
    return (
      <ModCard>
        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
          Loading the next clash…
        </div>
      </ModCard>
    );
  }

  return (
    <>
      <ModCard style={{ gap: 12 }}>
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
              <Swords size={13} /> Clash {voting.matchupIndex + 1} of {voting.matchupCount} ·{" "}
              {banterMatchupKindLabel(voting.kind, voting.captions.length)}
            </span>
            {voting.multiplier > 1 ? (
              <span
                className="banter-chip"
                style={{
                  background: PALETTE.ochre,
                  color: PALETTE.onOchre,
                  border: `1px solid color-mix(in srgb, ${PALETTE.ochre} 65%, #000)`,
                }}
              >
                <Flame size={13} /> 2× · {voting.perVotePoints} pts/vote
              </span>
            ) : null}
          </div>
        </div>

        <PromptBanner prompt={voting.prompt} label="Voting now" compact />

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
            <span>Eligible voters locked in</span>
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

        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.espresso,
            background: PALETTE.plumSoft,
            border: `1px solid ${PALETTE.borderStrong}`,
            borderRadius: 13,
            padding: "9px 11px",
          }}
        >
          <Eye size={15} color={PALETTE.plum} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            Players and the stage see these captions <strong>anonymously</strong>. Authors and live
            votes below are visible to you only until you reveal.
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="banter-btn banter-btn-ghost"
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{ padding: "9px 13px", fontSize: 13 }}
          >
            {view.paused ? <Play size={14} /> : <Pause size={14} />}
            {view.paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className="banter-btn banter-btn-danger"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{ padding: "9px 15px", fontSize: 13 }}
          >
            <Crown size={14} /> Reveal Votes
          </button>
        </div>
      </ModCard>

      <ModCard>
        <SectionTitle hint="Live moderator tally — vote totals and who voted for which caption.">
          Live Vote Tally
        </SectionTitle>
        {tally ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {tally.captions.map((caption) => {
              const pct =
                tally.totalVotes > 0
                  ? Math.round((caption.voteCount / tally.totalVotes) * 100)
                  : 0;
              return (
                <div
                  key={caption.captionId}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 7,
                    padding: "11px 12px",
                    borderRadius: 14,
                    background: PALETTE.cardAlt,
                    border: `1px solid ${PALETTE.border}`,
                  }}
                >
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
                        gap: 7,
                        fontSize: 13,
                        fontWeight: 800,
                      }}
                    >
                      <AvatarBadge
                        color={caption.avatarColor}
                        icon={caption.avatarIcon}
                        size={24}
                      />
                      {caption.isBlank ? "No caption" : caption.authorName}
                    </span>
                    <span className="banter-tabular" style={{ fontSize: 13, fontWeight: 900 }}>
                      {caption.voteCount} {caption.voteCount === 1 ? "vote" : "votes"} · {pct}%
                    </span>
                  </div>
                  <div
                    className={caption.isBlank ? undefined : "banter-display"}
                    style={{
                      fontSize: 14.5,
                      fontWeight: caption.isBlank ? 600 : 700,
                      fontStyle: caption.isBlank ? "italic" : "normal",
                      color: caption.isBlank ? PALETTE.muted : PALETTE.espresso,
                      lineHeight: 1.33,
                      wordBreak: "break-word",
                    }}
                  >
                    {caption.text}
                  </div>
                  <ProgressMeter
                    value={pct}
                    total={100}
                    accent={caption.isBlank ? PALETTE.borderStrong : PALETTE.plum}
                    height={7}
                  />
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted }}>
                    {caption.voters.length > 0
                      ? `Voted by: ${caption.voters.map((voter) => voter.voterNickname).join(", ")}`
                      : "No votes yet"}
                  </div>
                </div>
              );
            })}
            {voting.eligibleVoterIds.length > 0 ? (
              <div style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted }}>
                Still to vote:{" "}
                {voting.eligibleVoterIds.filter(
                  (id) => !voting.votedParticipantIds.includes(id),
                ).length > 0
                  ? `${voting.eligibleVoterIds.filter((id) => !voting.votedParticipantIds.includes(id)).length} player(s)`
                  : "everyone has voted"}
              </div>
            ) : null}
          </div>
        ) : (
          <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            No live tally available.
          </div>
        )}
      </ModCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Reveal                                                                     */
/* -------------------------------------------------------------------------- */

function ModeratorReveal({
  view,
  dispatch,
}: {
  view: BanterView;
  dispatch: BanterDispatch;
}) {
  const reveal = view.matchupReveal;
  if (!reveal) {
    return (
      <ModCard>
        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
          Tallying the votes…
        </div>
      </ModCard>
    );
  }
  const sweep = reveal.entries.find((entry) => entry.isCleanSweep) ?? null;
  const nextIndex = view.currentMatchupIndex + 1;
  const nextLabel = nextIndex < view.matchupCount ? "Next Clash" : "Round Scores";

  return (
    <>
      <ModCard style={{ gap: 12 }}>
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
            <Zap size={13} /> Reveal · Clash {reveal.matchupIndex + 1} of {view.matchupCount}
          </span>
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

        {reveal.cleanSweep && sweep ? (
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
                width: 36,
                height: 36,
                borderRadius: 12,
                background: PALETTE.ochre,
                color: PALETTE.onOchre,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Zap size={19} strokeWidth={2.6} />
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <span className="banter-display" style={{ fontSize: 17, fontWeight: 900 }}>
                BANTER KNOCKOUT! {sweep.authorName} swept it.
              </span>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#8A6012" }}>
                100% of the votes cast — clean sweep bonus +{sweep.knockoutBonus} pts.
              </span>
            </div>
          </div>
        ) : null}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="banter-btn banter-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{ padding: "9px 15px", fontSize: 13 }}
          >
            <ArrowRight size={14} /> {nextLabel}
          </button>
        </div>
      </ModCard>

      <ModCard>
        <SectionTitle hint="Vote counts, percentage bars, and points awarded.">
          Clash Results
        </SectionTitle>
        <RevealBoard reveal={reveal} />
      </ModCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Round scores & podium                                                      */
/* -------------------------------------------------------------------------- */

function ModeratorRoundScores({
  view,
  dispatch,
}: {
  view: BanterView;
  dispatch: BanterDispatch;
}) {
  const summary = view.roundSummary;
  if (!summary) {
    return (
      <ModCard>
        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
          Adding up the punchlines…
        </div>
      </ModCard>
    );
  }
  const isFinalRound = summary.roundType === "final";
  const nextLabel =
    view.roundNumber < view.totalRounds ? "Next Round" : "See Final Podium";

  return (
    <>
      <ModCard style={{ gap: 12 }}>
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
            <Timer size={13} /> Round {summary.roundNumber} complete
          </span>
          {isFinalRound ? (
            <span
              className="banter-chip"
              style={{
                background: PALETTE.ochre,
                color: PALETTE.onOchre,
                border: `1px solid color-mix(in srgb, ${PALETTE.ochre} 65%, #000)`,
              }}
            >
              <Flame size={13} /> 2× Finale scored
            </span>
          ) : null}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="banter-btn banter-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{ padding: "9px 15px", fontSize: 13 }}
          >
            <ArrowRight size={14} /> {nextLabel}
          </button>
        </div>
        {summary.roundTopPoints === 0 ? (
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: PALETTE.muted,
              padding: "9px 11px",
              borderRadius: 12,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            No points scored this round.
          </div>
        ) : null}
      </ModCard>

      <ModCard>
        <SectionTitle hint="Points earned this round plus running totals.">
          Round {summary.roundNumber} Standings
        </SectionTitle>
        <ScoreTable rows={summary.standings} roundTopPoints={summary.roundTopPoints} />
      </ModCard>

      {summary.matchups.length > 0 ? (
        <ModCard>
          <SectionTitle hint="Every clash from this round at a glance.">Round Recap</SectionTitle>
          <RoundRecapList summary={summary} />
        </ModCard>
      ) : null}
    </>
  );
}

function ModeratorPodium({ view }: { view: BanterView }) {
  const podium = view.podium;
  if (!podium) {
    return (
      <ModCard>
        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
          Crowning the champion…
        </div>
      </ModCard>
    );
  }
  return (
    <ModCard style={{ gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span
          className="banter-chip"
          style={{
            background: PALETTE.ochre,
            color: PALETTE.onOchre,
            border: `1px solid color-mix(in srgb, ${PALETTE.ochre} 65%, #000)`,
            letterSpacing: "0.08em",
          }}
        >
          <Crown size={13} /> FINAL RESULTS
        </span>
        <span
          className="banter-chip"
          style={{
            background: PALETTE.cardAlt,
            color: PALETTE.muted,
            border: `1px solid ${PALETTE.border}`,
          }}
        >
          Game complete — session points committed
        </span>
      </div>
      <PodiumBoard podium={podium} />
    </ModCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Root component                                                             */
/* -------------------------------------------------------------------------- */

export function ModeratorView({
  view,
  timers,
  participants,
  dispatch,
  serverNow,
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
      body = <ModeratorIntro view={view} participants={participants} />;
      break;
    case "writing":
      body = <ModeratorWriting view={view} timer={writingTimer} dispatch={dispatch} />;
      break;
    case "voting":
      body = <ModeratorVoting view={view} timer={votingTimer} dispatch={dispatch} />;
      break;
    case "matchup_reveal":
      body = <ModeratorReveal view={view} dispatch={dispatch} />;
      break;
    case "round_scores":
      body = <ModeratorRoundScores view={view} dispatch={dispatch} />;
      break;
    case "final_podium":
      body = <ModeratorPodium view={view} />;
      break;
    default:
      body = null;
  }

  return (
    <ModScope>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          padding: "0 2px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 11,
              background: PALETTE.plumSoft,
              color: PALETTE.plum,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ShieldCheck size={18} />
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: 14, fontWeight: 800 }}>Banter Battle · Moderator</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
              Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} ·{" "}
              {view.packTitles[0] ?? "Banter Battle"}
            </span>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <PhaseTag phase={view.phase} />
        </div>
      </div>

      {body}

      {view.phase === "intro" ? <GmControlBar view={view} dispatch={dispatch} /> : null}
    </ModScope>
  );
}
