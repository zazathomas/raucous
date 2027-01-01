import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Flame,
  Lock,
  Mic,
  Pause,
  Play,
  Shield,
  SkipForward,
  Timer,
  Trophy,
  Users,
  Vote,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import {
  NAWHO_DEFEND_TIMER_ID,
  NAWHO_VOTING_TIMER_ID,
  naWhoDefendEndedPhoneCopy,
  naWhoDefendOutcome,
} from "../shared/index.js";
import type { NaWhoAction, NaWhoView } from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CountdownDisplay,
  NaWhoStyles,
  SectionTitle,
  SpicePill,
  StandingsBoard,
  VoteTallyBars,
  useGameTimer,
} from "./primitives.js";
import { PlayerView } from "./PlayerView.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Small pieces                                                               */
/* -------------------------------------------------------------------------- */

function ModCard({ children }: { children: ReactNode }) {
  return (
    <div
      className="nawho-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
    >
      {children}
    </div>
  );
}

function ModeratorHeader({ view }: { view: NaWhoView }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span
        className="nawho-chip"
        style={{ background: PALETTE.ochre, color: PALETTE.onOchre, letterSpacing: "0.08em" }}
      >
        <Flame size={13} strokeWidth={2.5} />
        MOST LIKELY TO…
      </span>
      <span
        className="nawho-chip"
        style={{
          background: PALETTE.cobalt,
          color: "#FFFFFF",
        }}
      >
        <Shield size={13} />
        MODERATING GM
      </span>
      <span
        className="nawho-chip nawho-tabular tabular-nums"
        style={{
          background: PALETTE.card,
          color: PALETTE.espresso,
          border: `1px solid ${PALETTE.border}`,
        }}
      >
        Round {Math.min(view.roundNumber, Math.max(view.totalRounds, 1))} of {view.totalRounds}
      </span>
      {view.paused ? (
        <span
          className="nawho-chip"
          style={{
            background: PALETTE.terracottaSoft,
            color: PALETTE.rust,
            border: `1px solid ${PALETTE.terracottaBorder}`,
          }}
        >
          <Pause size={12} />
          Paused
        </span>
      ) : null}
      {view.packTitles.length > 0 ? (
        <span
          style={{
            marginLeft: "auto",
            fontSize: 11,
            fontWeight: 700,
            color: PALETTE.muted,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            maxWidth: "100%",
          }}
        >
          {view.packTitles.join(" · ")}
        </span>
      ) : null}
    </div>
  );
}

function PromptCard({ view }: { view: NaWhoView }) {
  const prompt = view.prompt;
  if (!prompt) return null;
  return (
    <ModCard>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 900,
            letterSpacing: "0.14em",
            color: PALETTE.muted,
          }}
        >
          MOST LIKELY TO…
        </span>
        <CategoryChip label={prompt.category} compact />
        <SpicePill spice={prompt.spice} compact />
      </div>
      <div
        className="nawho-display"
        style={{
          fontSize: 24,
          fontWeight: 800,
          lineHeight: 1.16,
          letterSpacing: "-0.01em",
          color: PALETTE.ink,
          maxWidth: "100%",
          minWidth: 0,
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        {prompt.prompt}
      </div>
    </ModCard>
  );
}

function ActionButton({
  children,
  onClick,
  variant = "ochre",
  style,
}: {
  children: ReactNode;
  onClick: () => void;
  variant?: "ochre" | "ghost" | "primary" | "danger";
  style?: CSSProperties;
}) {
  const cls =
    variant === "ochre"
      ? "nawho-btn nawho-btn-ochre"
      : variant === "primary"
        ? "nawho-btn nawho-btn-primary"
        : variant === "danger"
          ? "nawho-btn nawho-btn-danger"
          : "nawho-btn nawho-btn-ghost";
  return (
    <button
      type="button"
      className={cls}
      onClick={onClick}
      style={{
        padding: "10px 14px",
        fontSize: 13,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        ...style,
      }}
    >
      {children}
    </button>
  );
}

function ModeratorControls({
  view,
  dispatch,
}: {
  view: NaWhoView;
  dispatch: (action: NaWhoAction) => void;
}) {
  if (view.phase === "final_podium") return null;

  const canPause =
    view.phase === "voting" ||
    (view.phase === "reveal" && view.defend !== null && view.defend.active);
  const canSkip = view.phase === "intro" || view.phase === "voting";
  const isLastRound = view.roundNumber >= view.totalRounds;
  const defending = view.phase === "reveal" && view.defend?.active === true;

  const advanceLabel =
    view.phase === "intro"
      ? "Start Voting"
      : view.phase === "voting"
        ? "Reveal Votes"
        : isLastRound
          ? "See Final Podium"
          : "Next Prompt";

  return (
    <ModCard>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: 10,
            background: PALETTE.ochreSoft,
            color: "#8A6012",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Timer size={16} />
        </span>
        <SectionTitle hint="Moderating GM controls — push the room forward when ready.">
          Host Console
        </SectionTitle>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {defending ? (
          <ActionButton
            variant="ochre"
            onClick={() => dispatch({ type: "gm_end_defend" })}
            style={{ flex: "1 1 170px" }}
          >
            <Mic size={15} /> End Defence
          </ActionButton>
        ) : (
          <ActionButton
            variant="ochre"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{ flex: "1 1 170px" }}
          >
            {view.phase === "intro" ? <Play size={15} /> : null}
            {view.phase === "voting" ? <Eye size={15} /> : null}
            {view.phase === "reveal" && isLastRound ? <Trophy size={15} /> : null}
            {advanceLabel}
            {view.phase !== "intro" && !(view.phase === "reveal" && isLastRound) ? (
              <ArrowRight size={15} />
            ) : null}
          </ActionButton>
        )}

        {canPause ? (
          <ActionButton
            variant="ghost"
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{ flex: "0 1 auto" }}
          >
            {view.paused ? <Play size={14} /> : <Pause size={14} />}
            {view.paused ? "Resume Timer" : "Pause Timer"}
          </ActionButton>
        ) : null}

        {canSkip ? (
          <ActionButton
            variant="ghost"
            onClick={() =>
              dispatch({
                type: "gm_skip_prompt",
                expectedPhase: view.phase,
                expectedPromptId: view.prompt?.id,
              })
            }
            style={{ flex: "0 1 auto" }}
          >
            <SkipForward size={14} />
            Skip Prompt
          </ActionButton>
        ) : null}
      </div>

      {defending ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            paddingTop: 10,
            borderTop: `1px dashed ${PALETTE.border}`,
          }}
        >
          <span style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted }}>
            Or move on without waiting:
          </span>
          <ActionButton
            variant="ghost"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{ flex: "0 1 auto", padding: "8px 12px", fontSize: 12.5 }}
          >
            <SkipForward size={14} />
            {advanceLabel === "Next Prompt" ? "Skip to Next Prompt" : advanceLabel}
          </ActionButton>
        </div>
      ) : null}
    </ModCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Voting panels                                                              */
/* -------------------------------------------------------------------------- */

function VotingStatusPanel({ view }: { view: NaWhoView }) {
  const votedSet = new Set(view.votedIds);
  const eligibleSet = new Set(view.eligibleVoterIds);
  const eligiblePlayers = view.players.filter((player) => eligibleSet.has(player.id));
  const votedPlayers = view.players.filter((player) => votedSet.has(player.id));
  const waitingPlayers = eligiblePlayers.filter((player) => !votedSet.has(player.id));

  return (
    <ModCard>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <SectionTitle hint="Only moderating GMs see the live secret tally below.">
          Table Lock-In
        </SectionTitle>
        <span
          className="nawho-chip nawho-tabular tabular-nums"
          style={{
            background: PALETTE.ochreSoft,
            color: "#8A6012",
            border: `1px solid ${PALETTE.ochreBorder}`,
          }}
        >
          <Vote size={13} />
          {view.votedCount}/{view.eligibleVoterCount} locked in
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
        <div
          style={{
            background: PALETTE.sageSoft,
            border: `1px solid ${PALETTE.sageBorder}`,
            borderRadius: 14,
            padding: 10,
            display: "flex",
            flexDirection: "column",
            gap: 7,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 900, color: PALETTE.sage, letterSpacing: "0.06em" }}>
            LOCKED IN ({votedPlayers.length})
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {votedPlayers.length === 0 ? (
              <span style={{ fontSize: 12, color: PALETTE.muted }}>No votes yet…</span>
            ) : (
              votedPlayers.map((player) => (
                <span
                  key={player.id}
                  className="nawho-chip"
                  style={{
                    background: PALETTE.card,
                    color: PALETTE.espresso,
                    border: `1px solid ${PALETTE.sageBorder}`,
                    padding: "2px 8px 2px 3px",
                    fontSize: 11,
                  }}
                >
                  <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={18} />
                  {player.nickname}
                  <Check size={11} strokeWidth={3} color={PALETTE.sage} />
                </span>
              ))
            )}
          </div>
        </div>

        <div
          style={{
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 14,
            padding: 10,
            display: "flex",
            flexDirection: "column",
            gap: 7,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 900, color: PALETTE.muted, letterSpacing: "0.06em" }}>
            WAITING ON ({waitingPlayers.length})
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {waitingPlayers.length === 0 ? (
              <span style={{ fontSize: 12, color: PALETTE.muted }}>
                Everyone connected has voted.
              </span>
            ) : (
              waitingPlayers.map((player) => (
                <span
                  key={player.id}
                  className="nawho-chip"
                  style={{
                    background: PALETTE.card,
                    color: PALETTE.espresso,
                    border: `1px solid ${PALETTE.border}`,
                    padding: "2px 8px 2px 3px",
                    fontSize: 11,
                  }}
                >
                  <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={18} />
                  {player.nickname}
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </ModCard>
  );
}

function SecretTallyPanel({ view }: { view: NaWhoView }) {
  const tally = view.moderatorTally;
  if (!tally) return null;

  return (
    <ModCard>
      <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: 10,
            background: PALETTE.cobaltSoft,
            color: PALETTE.cobalt,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Eye size={16} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: PALETTE.espresso }}>
            Live Table Peek
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
            Secret — players and the big screen never receive this until reveal.
          </div>
        </div>
        <span
          className="nawho-chip nawho-tabular tabular-nums"
          style={{
            background: PALETTE.cobaltSoft,
            color: PALETTE.cobalt,
            border: `1px solid ${PALETTE.cobaltBorder}`,
          }}
        >
          {tally.totalVotes} {tally.totalVotes === 1 ? "vote" : "votes"}
        </span>
      </div>

      {tally.votes.length === 0 ? (
        <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
          Votes will appear here the instant players lock them in.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {tally.counts.map((row) => {
              const maxCount = tally.counts[0]?.count ?? 1;
              const width = maxCount > 0 ? Math.round((row.count / maxCount) * 100) : 0;
              return (
                <div key={row.targetId} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      fontSize: 12,
                      fontWeight: 800,
                      color: PALETTE.espresso,
                    }}
                  >
                    <span>{row.targetNickname}</span>
                    <span className="nawho-tabular tabular-nums" style={{ color: PALETTE.cobalt }}>
                      {row.count}
                    </span>
                  </div>
                  <div
                    style={{
                      width: "100%",
                      height: 8,
                      borderRadius: 999,
                      background: PALETTE.cardAlt,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${width}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: PALETTE.cobalt,
                        transition: "width 0.25s ease",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {tally.votes.map((vote) => (
              <span
                key={vote.voterId}
                className="nawho-chip"
                style={{
                  background: PALETTE.cardAlt,
                  color: PALETTE.espresso,
                  border: `1px solid ${PALETTE.border}`,
                  padding: "3px 9px",
                  fontSize: 11,
                  gap: 5,
                }}
              >
                <span style={{ fontWeight: 800 }}>{vote.voterNickname}</span>
                <ArrowRight size={11} color={PALETTE.muted} />
                <span style={{ fontWeight: 800, color: PALETTE.cobalt }}>
                  {vote.targetNickname}
                </span>
              </span>
            ))}
          </div>
        </>
      )}
    </ModCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Reveal panels                                                              */
/* -------------------------------------------------------------------------- */

function ModeratorRevealSummary({ view }: { view: NaWhoView }) {
  const reveal = view.reveal;
  if (!reveal) return null;

  const scorers = reveal.tallies
    .flatMap((tally) =>
      tally.voters
        .filter((voter) => voter.pointsAwarded > 0)
        .map((voter) => ({
          voterId: voter.voterId,
          nickname: voter.nickname,
          avatarColor: voter.avatarColor,
          avatarIcon: voter.avatarIcon,
          points: voter.pointsAwarded,
          target: tally.nickname,
        })),
    )
    .sort((a, b) => b.points - a.points || a.nickname.localeCompare(b.nickname));

  return (
    <ModCard>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span
          className="nawho-chip"
          style={{
            background: PALETTE.ochre,
            color: PALETTE.onOchre,
            letterSpacing: "0.08em",
          }}
        >
          <Crown size={13} strokeWidth={2.6} />
          CROWNED
        </span>
        {reveal.landslide ? (
          <span
            className="nawho-chip nawho-stamp"
            style={{
              background: PALETTE.terracottaSoft,
              color: "#A63A1F",
              border: `1px solid ${PALETTE.terracottaBorder}`,
            }}
          >
            <Zap size={12} />
            LANDSLIDE (+50)
          </span>
        ) : null}
        <span
          className="nawho-chip nawho-tabular tabular-nums"
          style={{
            marginLeft: "auto",
            background: PALETTE.cardAlt,
            color: PALETTE.muted,
            border: `1px solid ${PALETTE.border}`,
          }}
        >
          {reveal.totalVotes} {reveal.totalVotes === 1 ? "vote" : "votes"} ·{" "}
          {reveal.pointsPerMatchingVoter} pts per match
        </span>
      </div>

      {reveal.winners.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {reveal.winners.map((winner) => (
            <span
              key={winner.id}
              className="nawho-chip"
              style={{
                background: PALETTE.ochreSoft,
                color: PALETTE.espresso,
                border: `1.5px solid ${PALETTE.ochreBorder}`,
                padding: "5px 12px 5px 5px",
                fontSize: 13,
                gap: 8,
              }}
            >
              <AvatarBadge color={winner.avatarColor} icon={winner.avatarIcon} size={28} />
              <span style={{ fontWeight: 800 }}>{winner.nickname}</span>
              <span className="nawho-tabular tabular-nums" style={{ fontWeight: 700, color: "#8A6012" }}>
                {winner.voteCount} · {winner.percent}%
              </span>
            </span>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: 13, fontWeight: 700, color: PALETTE.muted }}>
          No votes were cast this round.
        </div>
      )}

      {view.defend ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            background: view.defend.active ? PALETTE.ochreSoft : PALETTE.cardAlt,
            border: `1px solid ${view.defend.active ? PALETTE.ochreBorder : PALETTE.border}`,
            borderRadius: 14,
            padding: "8px 11px",
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.espresso,
          }}
        >
          <Mic size={15} color={view.defend.active ? PALETTE.ochre : PALETTE.muted} />
          {view.defend.active ? (
            <>
              {view.defend.winnerNames.join(" & ")} {view.defend.winnerNames.length === 1 ? "is" : "are"}{" "}
              defending themselves for {view.defend.seconds}s!
            </>
          ) : naWhoDefendOutcome(view.defend) === "timer" ? (
            <>Defence countdown finished — advance whenever the laughter dies down.</>
          ) : (
            <>{naWhoDefendEndedPhoneCopy(view.defend)}</>
          )}
        </div>
      ) : null}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <SectionTitle hint="Players who matched the #1 pick this round.">
          Points Awarded
        </SectionTitle>
        {scorers.length === 0 ? (
          <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
            Nobody matched the winning pick — no points handed out.
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {scorers.map((scorer) => (
              <span
                key={scorer.voterId}
                className="nawho-chip nawho-tabular tabular-nums"
                style={{
                  background: PALETTE.sageSoft,
                  color: PALETTE.sage,
                  border: `1px solid ${PALETTE.sageBorder}`,
                  padding: "3px 9px 3px 4px",
                  fontSize: 11,
                  gap: 5,
                }}
              >
                <AvatarBadge
                  color={scorer.avatarColor}
                  icon={scorer.avatarIcon}
                  size={18}
                  ringColor="transparent"
                />
                <span style={{ fontWeight: 800 }}>{scorer.nickname}</span>
                <span style={{ color: PALETTE.muted }}>picked {scorer.target}</span>
                <span style={{ fontWeight: 900 }}>+{scorer.points}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </ModCard>
  );
}

function RosterPanel({ view }: { view: NaWhoView }) {
  const votedSet = new Set(view.votedIds);
  return (
    <ModCard>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Users size={16} color={PALETTE.ochre} />
        <SectionTitle hint="Scores, crowns and connection status at a glance.">
          Table Roster
        </SectionTitle>
      </div>
      {view.players.length === 0 ? (
        <div style={{ fontSize: 12, color: PALETTE.muted }}>
          No competing players at the table right now.
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
            gap: 8,
          }}
        >
          {view.players.map((player) => (
            <div
              key={player.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                borderRadius: 13,
                padding: "7px 9px",
              }}
            >
              <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={30} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 800,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {player.nickname}
                  {!player.connected ? (
                    <span style={{ fontSize: 10, color: PALETTE.rust }}>offline</span>
                  ) : null}
                </div>
                <div
                  className="nawho-tabular tabular-nums"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 10,
                    fontWeight: 700,
                    color: PALETTE.muted,
                  }}
                >
                  <span>{player.score} pts</span>
                  {player.timesCrowned > 0 ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "#8A6012" }}>
                      <Crown size={10} strokeWidth={2.6} />
                      {player.timesCrowned}
                    </span>
                  ) : null}
                  {view.phase === "voting" && votedSet.has(player.id) ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: PALETTE.sage }}>
                      <Lock size={10} />
                      voted
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </ModCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Main ModeratorView                                                         */
/* -------------------------------------------------------------------------- */

export function ModeratorView(props: GameViewProps<NaWhoView, NaWhoAction>) {
  const { view, timers, leaderboard, dispatch, serverNow } = props;

  if (!view.isModerating) {
    return <PlayerView {...props} />;
  }

  const votingTimer = useGameTimer(
    timers,
    serverNow,
    NAWHO_VOTING_TIMER_ID,
    view.config.voteSeconds,
    view.paused,
  );
  const defendTimer = useGameTimer(
    timers,
    serverNow,
    NAWHO_DEFEND_TIMER_ID,
    view.config.defendSeconds,
    view.paused,
  );

  return (
    <div
      className="nawho-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        minHeight: 320,
      }}
    >
      <NaWhoStyles />
      <ModeratorHeader view={view} />

      {view.phase === "intro" ? (
        <>
          <PromptCard view={view} />
          <ModeratorControls view={view} dispatch={dispatch} />
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              background: PALETTE.cobaltSoft,
              border: `1px solid ${PALETTE.cobaltBorder}`,
              borderRadius: 14,
              padding: "9px 11px",
              fontSize: 12,
              fontWeight: 600,
              color: PALETTE.cobalt,
              lineHeight: 1.4,
            }}
          >
            <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Read the prompt aloud if you like, then hit <strong>Start Voting</strong>. Players
              get {view.config.voteSeconds}s to point secretly; voting auto-reveals once everyone
              connected has locked in.
            </span>
          </div>
          <RosterPanel view={view} />
        </>
      ) : null}

      {view.phase === "voting" ? (
        <>
          <PromptCard view={view} />
          <ModCard>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <SectionTitle hint="Reveal early whenever the room is warmed up.">
                Voting Clock
              </SectionTitle>
              <span
                className="nawho-chip nawho-tabular tabular-nums"
                style={{
                  background: PALETTE.ochreSoft,
                  color: "#8A6012",
                  border: `1px solid ${PALETTE.ochreBorder}`,
                }}
              >
                <Clock size={13} />
                <span>{Math.ceil(votingTimer.remainingMs / 1000)}s left</span>
              </span>
            </div>
            <CountdownDisplay
              remainingMs={votingTimer.remainingMs}
              totalMs={votingTimer.totalMs}
              paused={view.paused}
              size={52}
              accent={PALETTE.ochre}
            />
          </ModCard>
          <ModeratorControls view={view} dispatch={dispatch} />
          <VotingStatusPanel view={view} />
          <SecretTallyPanel view={view} />
          <RosterPanel view={view} />
        </>
      ) : null}

      {view.phase === "reveal" ? (
        <>
          <PromptCard view={view} />
          <ModeratorControls view={view} dispatch={dispatch} />
          {view.defend ? (
            <ModCard>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                }}
              >
                <span
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 10,
                    background: PALETTE.ochre,
                    color: PALETTE.onOchre,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Mic size={16} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>
                    {view.defend.active ? "Defend Yourself!" : "Defence finished"}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
                    {view.defend.winnerNames.join(" & ")} — {view.defend.seconds}s spotlight
                  </div>
                </div>
                {view.defend.active ? (
                  <span
                    className="nawho-tabular tabular-nums"
                    style={{
                      fontSize: 28,
                      fontWeight: 900,
                      color: "#8A6012",
                    }}
                  >
                    {Math.max(0, Math.ceil(defendTimer.remainingMs / 1000))}s
                  </span>
                ) : null}
              </div>
              {view.defend.active ? (
                <CountdownDisplay
                  remainingMs={defendTimer.remainingMs}
                  totalMs={defendTimer.totalMs}
                  paused={view.paused}
                  size={40}
                  accent={PALETTE.ochre}
                />
              ) : null}
            </ModCard>
          ) : null}
          <ModeratorRevealSummary view={view} />
          {view.reveal ? (
            <ModCard>
              <SectionTitle hint="Full breakdown — every voter and every pick is public now.">
                Full Vote Breakdown
              </SectionTitle>
              <VoteTallyBars reveal={view.reveal} />
            </ModCard>
          ) : null}
          <RosterPanel view={view} />
        </>
      ) : null}

      {view.phase === "final_podium" ? (
        <>
          <ModCard>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  background: PALETTE.ochre,
                  color: PALETTE.onOchre,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Trophy size={17} />
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: PALETTE.muted }}>
                  FINAL PODIUM
                </div>
                <div className="nawho-display" style={{ fontSize: 24, fontWeight: 900, maxWidth: "100%", minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  {view.podium?.winnerLabel ?? "Table Shaker"}
                </div>
              </div>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#8A6012", minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {view.podium?.summary ?? "The table has spoken!"}
            </div>
            {view.podium?.mainCharacter ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  background: PALETTE.ochreSoft,
                  border: `1px solid ${PALETTE.ochreBorder}`,
                  borderRadius: 14,
                  padding: "9px 11px",
                }}
              >
                <Crown size={16} color="#8A6012" strokeWidth={2.6} />
                <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.1em", color: PALETTE.muted }}>
                  MAIN CHARACTER OF THE NIGHT
                </span>
                <span style={{ fontSize: 14, fontWeight: 800, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  {view.podium.mainCharacter.names.join(" & ")}
                </span>
                <span
                  className="nawho-chip nawho-tabular tabular-nums"
                  style={{ background: PALETTE.ochre, color: PALETTE.onOchre, fontSize: 11 }}
                >
                  {view.podium.mainCharacter.timesCrowned}x crowned
                </span>
              </div>
            ) : null}
            {view.podium && view.podium.highlights.length > 0 ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 130px), 1fr))",
                  gap: 8,
                }}
              >
                {view.podium.highlights.map((highlight) => (
                  <div
                    key={highlight.label}
                    style={{
                      background: PALETTE.cardAlt,
                      border: `1px solid ${PALETTE.border}`,
                      borderRadius: 12,
                      padding: "8px 10px",
                    }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 900, color: PALETTE.muted, textTransform: "uppercase", letterSpacing: "0.07em" }}>
                      {highlight.label}
                    </div>
                    <div className="nawho-tabular tabular-nums" style={{ fontSize: 13, fontWeight: 800, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
                      {highlight.value}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </ModCard>
          <StandingsBoard leaderboard={leaderboard} emptyMessage="No scores recorded." />
        </>
      ) : null}
    </div>
  );
}
