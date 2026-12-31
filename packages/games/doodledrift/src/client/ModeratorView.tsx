import type { GameViewProps } from "@raucous/game-sdk";
import {
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FastForward,
  Hourglass,
  Layers,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Type,
  UsersRound,
} from "lucide-react";
import type { ReactNode } from "react";

import {
  EMPTY_DOODLE_DRAWING,
  type DoodleDriftAction,
  type DoodleDriftChainEntryView,
  type DoodleDriftModEntryPreview,
  type DoodleDriftPremiereChain,
  type DoodleDriftView,
} from "../shared/index.js";
import { DoodleSvg } from "./DoodleSvg.js";
import {
  ConfirmEndMatch,
  DoodleAvatar,
  PodiumPanel,
  formatDoodleSeconds,
  useDoodleDriftTimer,
} from "./PlayerView.js";
import { useDoodleDriftTheme } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const MOD_KIND_LABEL: Record<DoodleDriftModEntryPreview["kind"], string> = {
  draw: "Sketch",
  interpret: "Caption",
  redraw: "Redraw",
  identify: "Guess",
};

function modStepTitle(kind: string | null): string {
  if (kind === "draw") return "Sketch it!";
  if (kind === "interpret") return "Caption it!";
  if (kind === "redraw") return "Redraw it!";
  if (kind === "identify") return "Spot the prompt!";
  return "Relay";
}

function modEntryCaption(entry: DoodleDriftChainEntryView): string {
  if (entry.hiddenByMod) return "Hidden by host";
  if (entry.timedOut) return "Ran out of time...";
  const text = (entry.caption ?? "").trim();
  return text.length > 0 ? text : "Ran out of time...";
}

function modEntryGuess(entry: DoodleDriftChainEntryView): string {
  if (entry.hiddenByMod) return "Hidden by host";
  if (entry.timedOut || !entry.guessText) return "No guess locked in";
  return entry.guessText;
}

/* -------------------------------------------------------------------------- */
/* Moderation preview grid                                                    */
/* -------------------------------------------------------------------------- */

function ModPreviewCard({
  preview,
  dispatch,
}: {
  preview: DoodleDriftModEntryPreview;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const isDrawing = preview.kind === "draw" || preview.kind === "redraw";
  const label = MOD_KIND_LABEL[preview.kind];
  return (
    <div
      className="dd-card"
      style={{
        padding: 8,
        gap: 6,
        boxShadow: "none",
        ...(preview.hiddenByMod
          ? { borderColor: "var(--dd-accent)", background: "var(--dd-accent-soft)" }
          : {}),
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 4,
          minWidth: 0,
          maxWidth: "100%",
        }}
      >
        <span className="dd-eyebrow" style={{ fontSize: 9.5 }}>
          {label}
        </span>
        <span
          className="dd-eyebrow dd-wrap"
          style={{
            fontSize: 9.5,
            fontWeight: 700,
            textTransform: "none",
            letterSpacing: 0,
            color: "var(--dd-muted)",
            flex: "1 1 auto",
            minWidth: 0,
            textAlign: "right",
          }}
        >
          {preview.authorName}
        </span>
      </div>

      {isDrawing ? (
        <DoodleSvg
          drawing={preview.drawing ?? EMPTY_DOODLE_DRAWING}
          hiddenByMod={preview.hiddenByMod}
          ariaLabel={preview.authorName + "'s " + label.toLowerCase()}
        />
      ) : (
        <div
          className={
            "dd-speech-bubble" + (preview.hiddenByMod ? " dd-speech-bubble--muted" : "")
          }
          style={{ fontSize: 12, padding: "8px 9px", boxShadow: "none" }}
        >
          {preview.hiddenByMod
            ? "Hidden by host"
            : (preview.caption ?? "").trim().length > 0
              ? preview.caption
              : "No caption"}
        </div>
      )}

      <button
        type="button"
        className={"dd-btn " + (preview.hiddenByMod ? "dd-btn-primary" : "dd-btn-ghost")}
        aria-pressed={preview.hiddenByMod}
        onClick={() =>
          dispatch({
            type: "gm_hide_entry",
            chainId: preview.chainId,
            entryIndex: preview.entryIndex,
            hidden: !preview.hiddenByMod,
          })
        }
        style={{
          width: "100%",
          minHeight: 40,
          padding: "6px 8px",
          fontSize: 12,
          borderRadius: 10,
          flexShrink: 0,
        }}
      >
        {preview.hiddenByMod ? (
          <Eye size={13} aria-hidden="true" />
        ) : (
          <EyeOff size={13} aria-hidden="true" />
        )}
        {preview.hiddenByMod ? "Unhide" : "Hide"}
      </button>
    </div>
  );
}

function ModPreviewGrid({
  previews,
  dispatch,
  title,
  emptyText,
}: {
  previews: readonly DoodleDriftModEntryPreview[];
  dispatch: (action: DoodleDriftAction) => void;
  title: string;
  emptyText: string;
}) {
  return (
    <section className="dd-stack" style={{ gap: 8 }}>
      <div className="dd-spread">
        <div className="dd-row" style={{ gap: 6 }}>
          <Eye size={15} aria-hidden="true" />
          <h3 className="dd-card-title" style={{ fontSize: 15 }}>
            {title}
          </h3>
        </div>
        <span className="dd-eyebrow dd-tabular">
          {previews.length} {previews.length === 1 ? "entry" : "entries"}
        </span>
      </div>
      {previews.length === 0 ? (
        <div className="dd-card" style={{ padding: 12 }}>
          <span className="dd-card-sub">{emptyText}</span>
        </div>
      ) : (
        <div className="dd-envelope-grid">
          {previews.map((preview) => (
            <ModPreviewCard
              key={preview.chainId + ":" + String(preview.entryIndex) + ":" + preview.kind}
              preview={preview}
              dispatch={dispatch}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Briefing                                                                   */
/* -------------------------------------------------------------------------- */

function BriefingModPanel({
  view,
  canModerate,
  dispatch,
}: {
  view: DoodleDriftView;
  canModerate: boolean;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const connectedCount = view.players.filter((p) => p.connected).length;
  const canStart = connectedCount >= 2;
  const relayArrows = view.relaySteps.map((kind) => modStepTitle(kind));

  return (
    <div className="dd-stack" style={{ gap: 10 }}>
      {canModerate ? (
        <button
          type="button"
          className="dd-btn dd-btn-primary dd-pop"
          disabled={!canStart}
          onClick={() => dispatch({ type: "gm_start" })}
          style={{ width: "100%", minHeight: 52, fontSize: 16 }}
        >
          <Sparkles size={18} aria-hidden="true" /> Start Sketching
        </button>
      ) : (
        <div className="dd-card" role="status" style={{ padding: "10px 12px" }}>
          <span className="dd-card-sub">
            Read-only view. Only a moderating host can start this relay.
          </span>
        </div>
      )}

      {canModerate && !canStart ? (
        <div className="dd-card-sub" role="status" style={{ textAlign: "center" }}>
          Need at least 2 connected players to start.
        </div>
      ) : null}

      <section className="dd-card" style={{ gap: 8, padding: 12 }}>
        <div className="dd-spread">
          <span className="dd-eyebrow">Relay plan</span>
          <span className="dd-eyebrow dd-tabular">
            {view.totalSteps} {view.totalSteps === 1 ? "beat" : "beats"}
          </span>
        </div>
        <div className="dd-row" style={{ gap: 6, flexWrap: "wrap" }}>
          {relayArrows.length === 0 ? (
            <span className="dd-card-sub">Relay beats build once players are in.</span>
          ) : (
            relayArrows.map((label, index) => (
              <span
                key={String(index) + label}
                className="dd-hud-chip dd-wrap"
                style={{ whiteSpace: "normal" }}
              >
                {index + 1}. {label}
              </span>
            ))
          )}
        </div>
        <div className="dd-row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="dd-hud-chip">
            {view.mode === "teams" ? (
              <UsersRound size={12} aria-hidden="true" />
            ) : (
              <Sparkles size={12} aria-hidden="true" />
            )}
            {view.mode === "teams" ? "Squad Relay" : "Solo Sketch Relay"}
          </span>
          <span className="dd-hud-chip dd-tabular">
            <Check size={12} aria-hidden="true" /> {connectedCount}/{view.players.length} online
          </span>
          <span className="dd-hud-chip dd-tabular">Draw {view.config.drawSeconds}s</span>
          <span className="dd-hud-chip dd-tabular">Preview {view.config.premiereBeatSeconds}s</span>
        </div>
      </section>

      <section className="dd-card" style={{ gap: 8, padding: 12 }}>
        <div className="dd-spread">
          <span className="dd-eyebrow">Roster</span>
          <span className="dd-eyebrow dd-tabular">
            {connectedCount}/{view.players.length} online
          </span>
        </div>
        {view.players.length === 0 ? (
          <span className="dd-card-sub">Waiting for doodlers to join...</span>
        ) : (
          <div className="dd-stack" style={{ gap: 6 }}>
            {view.players.map((player) => {
              const team =
                player.teamIndex !== null
                  ? view.teams.find((t) => t.teamIndex === player.teamIndex)
                  : undefined;
              return (
                <div
                  key={player.id}
                  className="dd-card"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    padding: "7px 9px",
                    boxShadow: "none",
                  }}
                >
                  <DoodleAvatar
                    colorId={player.avatarColor}
                    iconId={player.avatarIcon}
                    size={24}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="dd-wrap" style={{ fontWeight: 800, fontSize: 13 }}>
                      {player.nickname}
                    </div>
                    {team ? (
                      <div className="dd-eyebrow dd-wrap" style={{ fontSize: 9.5 }}>
                        {team.name}
                      </div>
                    ) : null}
                  </div>
                  <span className="dd-hud-chip">
                    {player.connected ? (
                      <>
                        <Check size={12} aria-hidden="true" /> Online
                      </>
                    ) : (
                      <>
                        <Clock size={12} aria-hidden="true" /> Offline
                      </>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Active relay step                                                          */
/* -------------------------------------------------------------------------- */

function ActiveStepModPanel({
  view,
  stepKind,
  canModerate,
  dispatch,
}: {
  view: DoodleDriftView;
  stepKind: string | null;
  canModerate: boolean;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const previews = view.modPreviews ?? [];
  const pct =
    view.expectedCount > 0
      ? Math.round((view.submittedCount / view.expectedCount) * 100)
      : 0;

  return (
    <div className="dd-stack" style={{ gap: 10 }}>
      <section className="dd-card" style={{ gap: 8, padding: 12 }}>
        <div className="dd-spread" style={{ flexWrap: "wrap", rowGap: 6 }}>
          <span className="dd-eyebrow dd-wrap">
            {modStepTitle(stepKind)} · Step {view.currentStepIndex + 1}/
            {Math.max(1, view.totalSteps)}
          </span>
          <span className="dd-hud-chip dd-hud-chip--accent dd-tabular">
            <CheckCircle2 size={12} aria-hidden="true" /> {view.submittedCount}/
            {view.expectedCount} sealed
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={view.expectedCount}
          aria-valuenow={view.submittedCount}
          aria-label="Envelopes sealed"
          style={{
            height: 8,
            borderRadius: 999,
            background: "var(--dd-card-alt)",
            border: "1px solid var(--dd-border)",
            overflow: "hidden",
            width: "100%",
          }}
        >
          <div
            style={{
              height: "100%",
              width: pct + "%",
              background: "var(--dd-accent)",
              borderRadius: 999,
              transition: "width 0.12s linear",
            }}
          />
        </div>
        <div className="dd-row" style={{ gap: 6, flexWrap: "wrap" }}>
          {view.players.map((player) => (
            <span
              key={player.id}
              className={
                "dd-hud-chip" + (player.submittedCurrentStep ? " dd-hud-chip--accent" : "")
              }
              style={{ padding: "3px 9px 3px 4px", fontSize: 11.5, maxWidth: "100%" }}
            >
              <DoodleAvatar
                colorId={player.avatarColor}
                iconId={player.avatarIcon}
                size={18}
              />
              <span className="dd-wrap">{player.nickname}</span>
              {player.submittedCurrentStep ? (
                <Check size={12} aria-hidden="true" />
              ) : (
                <Clock size={12} aria-hidden="true" />
              )}
              {!player.connected ? <span style={{ opacity: 0.7 }}>offline</span> : null}
            </span>
          ))}
        </div>
      </section>

      {canModerate ? (
        <div className="dd-stack" style={{ gap: 6 }}>
          <div
            role="group"
            aria-label="Host step controls"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 6,
            }}
          >
            <button
              type="button"
              className="dd-btn dd-btn-primary"
              disabled={view.paused || view.currentStepIndex < 0}
              onClick={() =>
                dispatch({
                  type: "gm_advance_step",
                  expectedStepIndex: view.currentStepIndex,
                })
              }
              style={{ minHeight: 46, fontSize: 13, padding: "8px 10px" }}
            >
              <FastForward size={15} aria-hidden="true" /> Advance Step
            </button>
            <button
              type="button"
              className="dd-btn dd-btn-ghost"
              onClick={() => dispatch({ type: "gm_toggle_pause" })}
              style={{ minHeight: 46, fontSize: 13, padding: "8px 10px" }}
            >
              {view.paused ? (
                <Play size={15} aria-hidden="true" />
              ) : (
                <Pause size={15} aria-hidden="true" />
              )}
              {view.paused ? "Resume" : "Pause"}
            </button>
          </div>
          <div className="dd-row" style={{ justifyContent: "flex-end" }}>
            <ConfirmEndMatch dispatch={dispatch} />
          </div>
        </div>
      ) : null}

      <ModPreviewGrid
        previews={previews}
        dispatch={dispatch}
        title="Moderation Preview"
        emptyText="Live sketches and captions appear here the moment doodlers seal them."
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Premiere                                                                   */
/* -------------------------------------------------------------------------- */

function ChainEntryPreviewRow({ entry }: { entry: DoodleDriftChainEntryView }) {
  const isDrawing = entry.kind === "draw" || entry.kind === "redraw";
  const label = MOD_KIND_LABEL[entry.kind];
  return (
    <div
      className="dd-card"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        padding: "7px 9px",
        boxShadow: "none",
      }}
    >
      {isDrawing ? (
        <div style={{ width: 46, flexShrink: 0, minWidth: 0 }}>
          <DoodleSvg
            drawing={entry.drawing ?? EMPTY_DOODLE_DRAWING}
            hiddenByMod={entry.hiddenByMod}
            timedOutBlank={entry.timedOut}
            ariaLabel={entry.authorName + "'s " + label.toLowerCase()}
          />
        </div>
      ) : (
        <span
          aria-hidden="true"
          style={{
            width: 28,
            height: 28,
            borderRadius: 999,
            background: "var(--dd-card-alt)",
            border: "1px solid var(--dd-border)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            color: "var(--dd-muted)",
          }}
        >
          {entry.kind === "interpret" ? <Type size={13} /> : <Target size={13} />}
        </span>
      )}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="dd-eyebrow dd-wrap" style={{ fontSize: 9.5 }}>
          {label} · {entry.authorName}
        </div>
        {entry.kind === "interpret" ? (
          <div className="dd-wrap" style={{ fontSize: 12.5, fontWeight: 700 }}>
            {modEntryCaption(entry)}
          </div>
        ) : entry.kind === "identify" ? (
          <div className="dd-wrap" style={{ fontSize: 12.5, fontWeight: 700 }}>
            {modEntryGuess(entry)}
          </div>
        ) : (
          <div
            className="dd-wrap"
            style={{ fontSize: 11.5, fontWeight: 600, color: "var(--dd-muted)" }}
          >
            {entry.hiddenByMod
              ? "Hidden by host"
              : entry.timedOut
                ? "Ran out of ink"
                : "Revealed on stage"}
          </div>
        )}
      </div>
      {entry.hiddenByMod ? (
        <span className="dd-stamp dd-stamp--muted" style={{ fontSize: 9, padding: "2px 6px" }}>
          Hidden
        </span>
      ) : null}
    </div>
  );
}

function PremiereModPanel({
  view,
  premiere,
  canModerate,
  dispatch,
}: {
  view: DoodleDriftView;
  premiere: DoodleDriftPremiereChain;
  canModerate: boolean;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const entries = premiere.entries;
  const latestEntry = entries.length > 0 ? (entries[entries.length - 1] ?? null) : null;
  const totalEntries = Math.max(0, premiere.totalBeats - 1);
  const finalBeat = totalEntries > 0 && premiere.revealedBeat >= totalEntries;
  const previews = view.modPreviews ?? [];
  const pauseAvailable = view.config.autoAdvancePremiere;
  const hideLabel = latestEntry?.hiddenByMod
    ? "Unhide Current Entry"
    : "Hide Current Entry";

  return (
    <div className="dd-stack" style={{ gap: 10 }}>
      <div className="dd-spread" style={{ flexWrap: "wrap", rowGap: 6 }}>
        <div className="dd-row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="dd-hud-chip dd-hud-chip--accent dd-tabular">
            <Layers size={12} aria-hidden="true" /> Chain {premiere.chainNumber}/
            {premiere.totalChains}
          </span>
          {premiere.teamName ? (
            <span className="dd-hud-chip">
              <UsersRound size={12} aria-hidden="true" /> {premiere.teamName}
            </span>
          ) : null}
          <span className="dd-hud-chip dd-tabular">
            Beat {Math.min(premiere.revealedBeat + 1, premiere.totalBeats)}/
            {premiere.totalBeats}
          </span>
        </div>
        {finalBeat ? (
          <span className={"dd-stamp" + (premiere.survived ? " dd-stamp--jade" : "")}>
            {premiere.survived ? "ORIGINAL SURVIVED!" : "TOTAL DRIFT!"}
          </span>
        ) : null}
      </div>

      <section className="dd-card" style={{ gap: 5, padding: "9px 11px" }}>
        <span className="dd-eyebrow dd-wrap">Original prompt · {premiere.ownerName}</span>
        <div
          className="dd-display dd-wrap"
          style={{ fontSize: 17, fontWeight: 900, lineHeight: 1.15 }}
        >
          {premiere.originalPrompt}
        </div>
      </section>

      {canModerate ? (
        <div className="dd-stack" style={{ gap: 6 }}>
          <div
            role="group"
            aria-label="Host premiere controls"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 6,
            }}
          >
            <button
              type="button"
              className="dd-btn dd-btn-primary"
              disabled={view.paused}
              onClick={() =>
                dispatch({
                  type: "gm_next_beat",
                  expectedChainIndex: premiere.chainNumber - 1,
                  expectedBeat: premiere.revealedBeat,
                })
              }
              style={{ minHeight: 46, fontSize: 13, padding: "8px 10px" }}
            >
              <Play size={15} aria-hidden="true" /> Next Beat
            </button>
            <button
              type="button"
              className="dd-btn dd-btn-ghost"
              disabled={view.paused}
              onClick={() =>
                dispatch({
                  type: "gm_next_chain",
                  expectedChainIndex: premiere.chainNumber - 1,
                })
              }
              style={{ minHeight: 46, fontSize: 13, padding: "8px 10px" }}
            >
              <FastForward size={15} aria-hidden="true" /> Next Chain
            </button>
            <button
              type="button"
              className="dd-btn dd-btn-ghost"
              disabled={latestEntry === null}
              onClick={() => {
                const target = latestEntry;
                if (!target) return;
                dispatch({
                  type: "gm_hide_entry",
                  chainId: premiere.chainId,
                  entryIndex: target.entryIndex,
                  hidden: !target.hiddenByMod,
                });
              }}
              style={{ minHeight: 46, fontSize: 13, padding: "8px 10px" }}
            >
              {latestEntry?.hiddenByMod ? (
                <Eye size={15} aria-hidden="true" />
              ) : (
                <EyeOff size={15} aria-hidden="true" />
              )}
              {hideLabel}
            </button>
            <button
              type="button"
              className="dd-btn dd-btn-ghost"
              onClick={() => dispatch({ type: "gm_skip_to_podium" })}
              style={{ minHeight: 46, fontSize: 13, padding: "8px 10px" }}
            >
              <Trophy size={15} aria-hidden="true" /> Skip to Podium
            </button>
            <button
              type="button"
              className="dd-btn dd-btn-ghost"
              disabled={!pauseAvailable}
              onClick={() => dispatch({ type: "gm_toggle_pause" })}
              style={{
                minHeight: 46,
                fontSize: 13,
                padding: "8px 10px",
                gridColumn: "1 / -1",
              }}
            >
              {view.paused ? (
                <Play size={15} aria-hidden="true" />
              ) : (
                <Pause size={15} aria-hidden="true" />
              )}
              {view.paused ? "Resume" : "Pause"}
            </button>
          </div>
          {!pauseAvailable ? (
            <div className="dd-card-sub" role="status" style={{ textAlign: "center" }}>
              Host-paced premiere — beats advance when you tap Next Beat.
            </div>
          ) : null}
          <div className="dd-row" style={{ justifyContent: "flex-end" }}>
            <ConfirmEndMatch dispatch={dispatch} />
          </div>
        </div>
      ) : null}

      <section className="dd-card" style={{ gap: 8, padding: 12 }}>
        <div className="dd-spread">
          <span className="dd-eyebrow">Current chain preview</span>
          <span className="dd-eyebrow dd-tabular">
            {entries.length}/{totalEntries} revealed
          </span>
        </div>
        {entries.length === 0 ? (
          <span className="dd-card-sub">
            The original prompt is live on the Big Screen. Tap Next Beat to reveal the first
            sketch.
          </span>
        ) : (
          <div className="dd-stack" style={{ gap: 6 }}>
            {entries.map((entry) => (
              <ChainEntryPreviewRow key={entry.entryIndex} entry={entry} />
            ))}
          </div>
        )}
        {finalBeat && premiere.finalGuessText ? (
          <div className="dd-card-sub">
            {premiere.identifierName ? premiere.identifierName + " guessed " : "Final guess: "}
            <strong>{premiere.finalGuessText}</strong>
          </div>
        ) : null}
      </section>

      <ModPreviewGrid
        previews={previews}
        dispatch={dispatch}
        title="Premiere Moderation"
        emptyText="Revealed beats appear here so you can tuck any entry away with one tap."
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ModeratorView                                                              */
/* -------------------------------------------------------------------------- */

export function ModeratorView({
  view,
  self,
  timers,
  dispatch,
  serverNow,
  onOpenLeaderboard,
}: GameViewProps<DoodleDriftView, DoodleDriftAction>) {
  useDoodleDriftTheme();

  const canModerate =
    self.kind === "participant" && self.isGm && self.gmMode === "moderating";

  const activeStepPhase =
    view.phase === "draw" ||
    view.phase === "interpret" ||
    view.phase === "redraw" ||
    view.phase === "identify";

  const stepKind =
    view.currentStepIndex >= 0
      ? (view.relaySteps[view.currentStepIndex] ?? null)
      : null;

  const fallbackSec =
    view.phase === "premiere"
      ? view.config.premiereBeatSeconds
      : stepKind === "interpret"
        ? view.config.interpretSeconds
        : stepKind === "identify"
          ? view.config.identifySeconds
          : view.config.drawSeconds;

  const timerPhaseActive = activeStepPhase || view.phase === "premiere";
  const timer = useDoodleDriftTimer(
    timers,
    serverNow,
    view.activeTimerId,
    fallbackSec,
    timerPhaseActive,
    view.paused,
  );
  const showTimer =
    activeStepPhase || (view.phase === "premiere" && view.config.autoAdvancePremiere);
  const urgent =
    timer.active &&
    !timer.paused &&
    (timer.remainingMs <= 3000 ||
      (timer.totalMs > 0 && timer.remainingMs / timer.totalMs <= 0.25));

  const phaseChip =
    view.phase === "briefing"
      ? "Briefing"
      : view.phase === "premiere"
        ? "Premiere"
        : view.phase === "podium"
          ? "Final Podium"
          : "Step " +
            String(view.currentStepIndex + 1) +
            "/" +
            String(Math.max(1, view.totalSteps)) +
            " · " +
            modStepTitle(stepKind);

  let body: ReactNode;
  if (view.phase === "briefing") {
    body = (
      <BriefingModPanel view={view} canModerate={canModerate} dispatch={dispatch} />
    );
  } else if (view.phase === "podium") {
    body = (
      <div className="dd-stack" style={{ gap: 12 }}>
        <PodiumPanel
          view={view}
          isGm={canModerate}
          myPlayerId={null}
          dispatch={dispatch}
        />
        {view.modPreviews && view.modPreviews.length > 0 ? (
          <ModPreviewGrid
            previews={view.modPreviews}
            dispatch={dispatch}
            title="Featured Chain Moderation"
            emptyText="No entries to moderate."
          />
        ) : null}
      </div>
    );
  } else if (view.phase === "premiere") {
    body = view.premiere ? (
      <PremiereModPanel
        view={view}
        premiere={view.premiere}
        canModerate={canModerate}
        dispatch={dispatch}
      />
    ) : (
      <div className="dd-card" role="status">
        <span className="dd-card-sub">Warming up the premiere...</span>
      </div>
    );
  } else {
    body = (
      <ActiveStepModPanel
        view={view}
        stepKind={stepKind}
        canModerate={canModerate}
        dispatch={dispatch}
      />
    );
  }

  return (
    <div className="dd-shell" style={{ gap: 10 }}>
      <header className="dd-hud">
        <div className="dd-row" style={{ gap: 6, flexWrap: "wrap", minWidth: 0 }}>
          <span className="dd-hud-chip dd-hud-chip--accent">
            <ShieldCheck size={12} aria-hidden="true" /> Host Console
          </span>
          <span className="dd-hud-chip dd-tabular">{phaseChip}</span>
          {view.paused ? (
            <span className="dd-hud-chip">
              <Pause size={12} aria-hidden="true" /> Paused
            </span>
          ) : null}
        </div>
        <div className="dd-row" style={{ gap: 6, flexShrink: 0 }}>
          {showTimer ? (
            <span
              role="timer"
              aria-label={
                String(Math.max(0, Math.ceil(timer.remainingMs / 1000))) +
                " seconds remaining"
              }
              className="dd-hud-chip"
              style={
                urgent
                  ? {
                      background: "var(--dd-accent-soft)",
                      borderColor: "var(--dd-accent-border)",
                      color: "var(--dd-accent-strong)",
                    }
                  : undefined
              }
            >
              <Clock size={13} aria-hidden="true" />
              <span
                className={
                  "dd-tabular dd-hud-timer" + (urgent ? " dd-hud-timer--urgent" : "")
                }
                style={{ fontSize: 14 }}
              >
                {formatDoodleSeconds(timer.remainingMs)}
              </span>
            </span>
          ) : view.phase === "premiere" ? (
            <span className="dd-hud-chip">
              <Hourglass size={12} aria-hidden="true" /> Host-paced
            </span>
          ) : null}
          {onOpenLeaderboard ? (
            <button
              type="button"
              className="dd-btn dd-btn-ghost"
              onClick={onOpenLeaderboard}
              aria-label="Open leaderboard"
              title="Leaderboard"
              style={{
                width: 40,
                height: 40,
                minHeight: 40,
                padding: 0,
                flexShrink: 0,
              }}
            >
              <Trophy size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </header>

      {body}
    </div>
  );
}

export default ModeratorView;
