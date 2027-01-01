import type { GameStageProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import { getAvatarColor, getAvatarIcon } from "@raucous/shared";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Award, Check, CheckCircle2, Clock, Eye, Flame, Layers, Lightbulb, MessageSquare, Paintbrush, Pause, Pencil, Play, Quote, Repeat, Star, Target, ThumbsUp, Trophy, User, UsersRound, X, Zap } from "lucide-react";
import { Fragment } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  DOODLEDRIFT_PREMIERE_TIMER_ID, DOODLEDRIFT_STEP_TIMER_ID, type DoodleDriftAward, type DoodleDriftChainEntryView,
  type DoodleDriftPlayerSummary, type DoodleDriftPremiereChain, type DoodleDriftStepKind, type DoodleDriftTeamStanding,
  type DoodleDriftView, type DoodleDrawing,
} from "../shared/index.js";
import { DoodleSvg } from "./DoodleSvg.js";
import { formatDoodleSeconds, useDoodleDriftTimer, type DoodleTimerState } from "./PlayerView.js";
import { DISPLAY_FONT_STACK, FONT_STACK, useDoodleDriftTheme } from "./theme.js";

const STAGE = { card: "var(--g-felt-card, #26201C)", cardAlt: "var(--g-felt-card-alt, #302822)", border: "var(--g-felt-border, #3D332B)", text: "var(--g-felt-text, #F7F1E8)", muted: "var(--g-felt-muted, #B8AEA3)", terracotta: "var(--g-stage-terracotta, #E05A3A)", sage: "var(--g-stage-sage, #57AE8E)", ochre: "var(--g-stage-ochre, #E7B44E)" } as const;
const CORAL = "#FFC4B3", SAGE = "#A9EDD3", COBALT = "#BFD4FF", OCHRE = "#F6D992", GOLD = "#FFE08A";
const PAPER_INK = "#1E1814", PAPER_MUTED = "#4B3F36", PAPER_ACCENT = "#A9391D", EMERALD = "#1B7A4B", EMBER = "#C94124";
const FD = DISPLAY_FONT_STACK, FB = FONT_STACK;
const TAB: CSSProperties = { fontVariantNumeric: "tabular-nums" };
const EMPTY: DoodleDrawing = { strokes: [] };
const ROW: CSSProperties = { display: "flex", alignItems: "center", minWidth: 0 };
const COL: CSSProperties = { display: "flex", flexDirection: "column", minWidth: 0 };
const ELL: CSSProperties = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const FILL: CSSProperties = { flex: 1, minHeight: 0, minWidth: 0 };
const BTW: CSSProperties = { ...ROW, justifyContent: "space-between" };
const MID: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", minHeight: 0, minWidth: 0 };

type Tone = "neutral" | "sage" | "coral" | "ochre" | "cobalt";
const TONES: Record<Tone, { bg: string; border: string; text: string }> = {
  neutral: { bg: "rgba(247,241,232,.07)", border: "rgba(247,241,232,.22)", text: STAGE.muted },
  sage: { bg: "rgba(87,174,142,.16)", border: "rgba(87,174,142,.54)", text: SAGE },
  coral: { bg: "rgba(224,90,58,.18)", border: "rgba(224,90,58,.55)", text: CORAL },
  ochre: { bg: "rgba(231,180,78,.16)", border: "rgba(231,180,78,.52)", text: OCHRE },
  cobalt: { bg: "rgba(123,159,224,.16)", border: "rgba(123,159,224,.5)", text: COBALT },
};
interface StepMeta { route: string; label: string; blurb: string; icon: LucideIcon; tone: Tone; }
const STEPS: Record<DoodleDriftStepKind, StepMeta> = {
  draw: { route: "Draw", label: "SKETCH IT!", blurb: "Sketch a secret prompt", icon: Pencil, tone: "coral" },
  interpret: { route: "Caption", label: "CAPTION IT!", blurb: "Describe a mystery doodle", icon: MessageSquare, tone: "ochre" },
  redraw: { route: "Redraw", label: "REDRAW IT!", blurb: "Re-sketch from the caption", icon: Repeat, tone: "cobalt" },
  identify: { route: "Guess", label: "SPOT THE ORIGINAL!", blurb: "Spot the original prompt", icon: Target, tone: "sage" },
};
const AWARDS: Record<DoodleDriftAward["key"], LucideIcon> = { mind_reader: Eye, chaos_agent: Flame, speed_sketcher: Zap, crowd_favorite: ThumbsUp };

const STAGE_CSS = `
@keyframes ddTvPop{0%{transform:scale(.94) translateY(5px);opacity:0}100%{transform:scale(1) translateY(0);opacity:1}}
@keyframes ddTvPulse{0%,100%{opacity:1}50%{opacity:.45}}
@keyframes ddTvUrgent{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
.dd-tv-pop{animation:ddTvPop .28s cubic-bezier(.2,.9,.3,1.1) both}
.dd-tv-pulse{animation:ddTvPulse 1.15s ease-in-out infinite}
.dd-tv-urgent{animation:ddTvUrgent .65s ease-in-out infinite}
.dd-tv-pill{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;font-size:15px;font-weight:800;line-height:1.2;letter-spacing:.03em;white-space:nowrap;max-width:100%;min-width:0}
.dd-tv-hit{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.dd-tv-meta{font-size:12px;font-weight:900;letter-spacing:.14em;text-transform:uppercase;line-height:1.2}
.dd-tv-name{font-family:${FD};font-weight:900;line-height:1.12;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dd-tv-status{display:inline-flex;align-items:center;gap:5px;padding:4px 11px;border-radius:999px;font-size:13px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}
.dd-tv-slab{background:#FFFDF7 radial-gradient(circle,rgba(160,136,108,.24) 1px,transparent 1.2px) 0 0/22px 22px;border:2px solid #1E1814;border-radius:22px;box-shadow:0 16px 36px rgba(0,0,0,.4);color:#1E1814}
.dd-tv-polaroid{display:flex;flex-direction:column;align-items:center;overflow:hidden;background:#FFFDF7;border:2px solid #1E1814;border-radius:20px;box-shadow:0 18px 38px rgba(0,0,0,.42)}
.dd-tv-bubble{background:#FFFDF7;border:2px solid #1E1814;border-radius:24px;box-shadow:0 14px 30px rgba(0,0,0,.36);color:#1E1814}
.dd-tv-bubble.dd-speech-bubble::after{left:34px;bottom:-12px;width:22px;height:22px}
.dd-tv-polaroid .dd-svg-frame,.dd-tv-mini .dd-svg-frame{border:1.5px solid rgba(30,24,20,.16);box-shadow:none}
.dd-tv-polaroid .dd-svg-frame{border-radius:14px}.dd-tv-mini .dd-svg-frame{border-radius:8px}
html[data-theme="riso"] .dd-tv-slab,html[data-theme="riso"] .dd-tv-polaroid,html[data-theme="riso"] .dd-tv-bubble{border:3px solid #111;border-radius:12px;box-shadow:7px 7px 0 #FF5C2B}
html[data-theme="riso"] .dd-tv-bubble.dd-speech-bubble::after{border-right:3px solid #111;border-bottom:3px solid #111}
html[data-theme="riso"] .dd-tv-polaroid .dd-svg-frame,html[data-theme="riso"] .dd-tv-mini .dd-svg-frame{border:2px solid #111;box-shadow:none}
html[data-theme="riso"] .dd-tv-mini .dd-svg-frame{border-radius:6px}
@media (prefers-reduced-motion:reduce){.dd-tv-pop,.dd-tv-pulse,.dd-tv-urgent{animation:none!important}}
`;

const relayKindOf = (phase: DoodleDriftView["phase"]): DoodleDriftStepKind | null => phase === "draw" || phase === "interpret" || phase === "redraw" || phase === "identify" ? phase : null;
const fallbackSeconds = (kind: DoodleDriftStepKind, c: DoodleDriftView["config"]): number => kind === "interpret" ? c.interpretSeconds : kind === "identify" ? c.identifySeconds : c.drawSeconds;
const teamFor = (teamIndex: number | null, teams: readonly DoodleDriftTeamStanding[]): DoodleDriftTeamStanding | null => teamIndex === null ? null : (teams.find((t) => t.teamIndex === teamIndex) ?? null);
const clampLines = (n: number): CSSProperties => ({ display: "-webkit-box", WebkitLineClamp: n, WebkitBoxOrient: "vertical", overflow: "hidden" });
const latestEntryOf = (chain: DoodleDriftPremiereChain): DoodleDriftChainEntryView | null => chain.revealedBeat > 0 && chain.entries.length > 0 ? (chain.entries[chain.entries.length - 1] ?? null) : null;
const earlierEntry = (chain: DoodleDriftPremiereChain, kinds: readonly DoodleDriftChainEntryView["kind"][]): DoodleDriftChainEntryView | null => chain.entries.slice(0, -1).reverse().find((e) => kinds.includes(e.kind)) ?? null;
const captionOf = (e: DoodleDriftChainEntryView | null): string => !e ? "No caption — ran out of time" : e.hiddenByMod ? "Hidden by host" : ((e.timedOut ? "" : (e.caption ?? "").trim()) || "Ran out of time — blank caption");
const guessOf = (e: DoodleDriftChainEntryView | null): string => !e ? "No guess locked in" : e.hiddenByMod ? "Hidden by host" : ((e.timedOut ? "" : (e.guessText ?? "").trim()) || "No guess locked in");

function Avatar({ color, icon, size, ring }: { color: string; icon: string; size: number; ring?: string }) {
  const s = getAvatarColor(color), g = getAvatarIcon(icon);
  return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: "50%", background: s.hex, border: `${ring ? 3 : 2}px solid ${ring ?? s.softHex}`, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, overflow: "hidden", lineHeight: 1 }}><span style={{ width: "100%", height: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}><OperativeAvatarSvg id={g.id} /></span></span>;
}
function Pill({ icon: Icon, tone = "neutral", children, style }: { icon?: LucideIcon; tone?: Tone; children: ReactNode; style?: CSSProperties }) {
  const t = TONES[tone];
  return <span className="dd-tv-pill" style={{ background: t.bg, border: `1px solid ${t.border}`, color: t.text, ...style }}>{Icon ? <Icon size={16} aria-hidden="true" style={{ flexShrink: 0 }} /> : null}{children}</span>;
}
function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div className="dd-stage-card" style={{ padding: "12px 16px", gap: 9, minHeight: 0, ...style }}>{children}</div>;
}
function CardHead({ icon: Icon, title, right }: { icon: LucideIcon; title: string; right?: ReactNode }) {
  return (
    <div style={{ ...BTW, gap: 8, flexShrink: 0 }}><div style={{ ...ROW, gap: 7 }}><Icon size={18} color={STAGE.ochre} aria-hidden="true" style={{ flexShrink: 0 }} /><span style={{ ...ELL, fontSize: 14, fontWeight: 900, letterSpacing: "0.14em", textTransform: "uppercase", color: STAGE.text }}>{title}</span></div>{right}</div>
  );
}
function SquadBadge({ team, light }: { team: DoodleDriftTeamStanding; light?: boolean }) {
  return <span style={{ ...ROW, gap: 6, padding: "3px 10px", borderRadius: 999, border: `1.5px solid ${team.colorHex}`, background: "rgba(247,241,232,.06)", color: light ? PAPER_INK : STAGE.text, fontSize: 13, fontWeight: 800, whiteSpace: "nowrap", maxWidth: "100%" }}><span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 999, background: team.colorHex, flexShrink: 0 }} /><span style={ELL}>{team.name}</span></span>;
}
function StandingRow({ rank, name, score, detail, colorHex, avatar, large, scoreless }: { rank: number; name: string; score: number; detail?: string; colorHex?: string; avatar?: { color: string; icon: string }; large?: boolean; scoreless?: boolean }) {
  const first = !scoreless && rank === 1;
  return (
    <div style={{ ...ROW, gap: large ? 10 : 8, padding: large ? "4px 10px" : "3px 8px", borderRadius: large ? 12 : 10, background: first ? "rgba(231,180,78,.14)" : STAGE.cardAlt, border: `1px solid ${first ? TONES.ochre.border : STAGE.border}`, flexShrink: 0 }}>
      <span style={{ ...TAB, width: large ? 26 : 22, height: large ? 26 : 22, borderRadius: 7, background: first ? STAGE.ochre : "rgba(247,241,232,.1)", color: first ? "#231A0A" : STAGE.muted, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: large ? 14 : 12, fontWeight: 900, flexShrink: 0 }}>{rank}</span>
      {avatar ? <Avatar color={avatar.color} icon={avatar.icon} size={large ? 26 : 24} /> : null}
      {colorHex ? <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 999, background: colorHex, flexShrink: 0 }} /> : null}
      <div style={{ ...ROW, flex: 1, alignItems: "baseline", gap: 7 }}><span style={{ ...ELL, fontSize: large ? 17 : 16, fontWeight: 900, color: STAGE.text }}>{name}</span>{detail ? <span style={{ ...ELL, fontSize: large ? 13 : 12, fontWeight: 700, color: STAGE.muted }}>{detail}</span> : null}</div>
      <span style={{ fontFamily: FD, fontSize: large ? 20 : 19, fontWeight: 900, color: STAGE.text, flexShrink: 0, ...TAB }}>{score}<span style={{ fontSize: 11, fontWeight: 800, color: STAGE.muted, marginLeft: 2 }}>pts</span></span>
    </div>
  );
}
function TrailRow({ icon: Icon, tone, title, author, text, current }: { icon: LucideIcon; tone: Tone; title: string; author: string; text: string; current: boolean }) {
  const t = TONES[tone];
  return (
    <div className={current ? "dd-tv-pop" : undefined} style={{ ...ROW, gap: 7, padding: "4px 8px", borderRadius: 10, lineHeight: 1.2, background: current ? t.bg : STAGE.cardAlt, border: `1.5px solid ${current ? t.border : STAGE.border}`, flexShrink: 0 }}>
      <span aria-hidden="true" className="dd-tv-hit" style={{ width: 24, height: 24, borderRadius: 7, background: t.bg, border: `1px solid ${t.border}`, color: t.text }}><Icon size={13} /></span>
      <div style={{ ...COL, flex: 1, gap: 1, minWidth: 0 }}><div style={{ ...ROW, gap: 5, lineHeight: 1.2 }}><span className="dd-tv-meta" style={{ fontSize: 11, lineHeight: 1.2, letterSpacing: "0.08em", color: t.text }}>{title}</span><span style={{ ...ELL, fontSize: 11, lineHeight: 1.2, fontWeight: 800, color: STAGE.muted }}>{author}</span></div><span style={{ ...ELL, fontSize: 13, lineHeight: 1.2, fontWeight: 700, color: current ? STAGE.text : STAGE.muted }}>{text}</span></div>
    </div>
  );
}

/* Briefing */
function RosterCard({ player, teamHex, compact, size }: { player: DoodleDriftPlayerSummary; teamHex?: string | null; compact?: boolean; size: number }) {
  const ok = player.connected;
  if (compact) return <div style={{ ...ROW, gap: 8, padding: "5px 9px", borderRadius: 12, background: STAGE.cardAlt, border: `1px solid ${STAGE.border}`, borderLeft: teamHex ? `4px solid ${teamHex}` : undefined, opacity: ok ? 1 : 0.55 }}><Avatar color={player.avatarColor} icon={player.avatarIcon} size={size} ring={ok ? undefined : STAGE.muted} /><span style={{ ...ELL, flex: 1, fontSize: 16, fontWeight: 800, color: STAGE.text }}>{player.nickname}</span>{ok ? <CheckCircle2 size={16} color={STAGE.sage} aria-hidden="true" /> : <X size={16} color={STAGE.muted} aria-hidden="true" />}</div>;
  return (
    <div style={{ ...COL, alignItems: "center", justifyContent: "center", gap: 5, padding: "7px 6px", borderRadius: 14, background: STAGE.card, border: `1px solid ${STAGE.border}`, borderTop: teamHex ? `4px solid ${teamHex}` : undefined, minHeight: 0, overflow: "hidden", opacity: ok ? 1 : 0.55 }}>
      <Avatar color={player.avatarColor} icon={player.avatarIcon} size={size} />
      <span style={{ ...ELL, fontFamily: FD, fontSize: size >= 56 ? 21 : 15, fontWeight: 900, lineHeight: 1.1, color: STAGE.text, maxWidth: "100%", textAlign: "center" }}>{player.nickname}</span>
      <span className="dd-tv-meta" style={{ ...ROW, gap: 4, fontSize: 11, color: ok ? SAGE : STAGE.muted }}>{ok ? <CheckCircle2 size={12} aria-hidden="true" /> : <X size={12} aria-hidden="true" />}{ok ? "Ready" : "Offline"}</span>
    </div>
  );
}
function BriefingPhase({ view }: { view: DoodleDriftView }) {
  const squad = view.mode === "teams" && view.teams.length > 0;
  const steps: DoodleDriftStepKind[] = view.relaySteps.length > 0 ? view.relaySteps : ["draw", "interpret", "redraw", "identify"];
  const n = view.players.length;
  const cols = n <= 5 ? Math.max(1, n) : n <= 8 ? 4 : n <= 10 ? 5 : 6;
  const rows = Math.max(1, Math.ceil(n / cols));
  const soloSize = rows === 1 ? 64 : 44;
  return (
    <div className="dd-tv-pop" style={{ ...COL, flex: 1, minHeight: 0, gap: 10 }}>
      <Card style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 14, padding: "10px 16px", background: "linear-gradient(115deg,rgba(217,79,43,.22),rgba(231,180,78,.08) 46%,rgba(87,174,142,.14))", borderColor: "rgba(224,90,58,.55)" }}>
        <div style={{ minWidth: 0 }}>
          <div className="dd-tv-meta" style={{ ...ROW, gap: 6, fontSize: 12, letterSpacing: "0.18em", color: OCHRE }}><Paintbrush size={14} aria-hidden="true" /> Studio Briefing · Doodle Drift</div>
          <h1 style={{ margin: "2px 0 0", fontFamily: FD, fontSize: "clamp(20px, 2.1vw, 28px)", fontWeight: 900, lineHeight: 1.06, letterSpacing: "-0.01em", color: STAGE.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Sketch. Pass blind. Laugh.</h1>
        </div>
        <div style={{ ...ROW, gap: 7, flexShrink: 0 }}>
          <Pill icon={squad ? UsersRound : User} tone="cobalt" style={{ fontSize: 15, padding: "5px 12px" }}>{squad ? "Squad Relay" : "Solo Relay"}</Pill>
          <Pill icon={Layers} style={TAB}>{steps.length} beats</Pill>
          <Pill icon={UsersRound} style={TAB}>{n} {n === 1 ? "doodler" : "doodlers"}</Pill>
          <Pill icon={Clock} style={TAB}>{view.config.drawSeconds}s sketch</Pill>
        </div>
      </Card>
      <Card style={{ flexShrink: 0, padding: "8px 14px", gap: 6 }}>
        <CardHead icon={Layers} title="Relay Route" />
        <div style={{ display: "flex", alignItems: "stretch", gap: 8, minWidth: 0 }}>
          {steps.map((step, i) => {
            const m = STEPS[step], Icon = m.icon, t = TONES[m.tone];
            return (
              <Fragment key={`${step}-${i}`}>
                <div style={{ ...ROW, flex: "1 1 0", gap: 9, padding: "6px 10px", borderRadius: 13, background: t.bg, border: `1px solid ${t.border}` }}>
                  <span aria-hidden="true" className="dd-tv-hit" style={{ width: 32, height: 32, borderRadius: 10, background: "rgba(20,16,13,.36)", border: `1px solid ${t.border}`, color: t.text }}><Icon size={17} /></span>
                  <div style={{ minWidth: 0 }}><div className="dd-tv-meta" style={{ ...TAB, fontSize: 10, color: t.text }}>Step {i + 1}</div><div className="dd-tv-name" style={{ fontFamily: FD, fontSize: 18, color: STAGE.text }}>{m.route}</div><div style={{ ...ELL, fontSize: 11.5, fontWeight: 700, color: STAGE.muted }}>{m.blurb}</div></div>
                </div>
                {i < steps.length - 1 ? <ArrowRight size={18} color={STAGE.muted} aria-hidden="true" style={{ alignSelf: "center", flexShrink: 0 }} /> : null}
              </Fragment>
            );
          })}
        </div>
      </Card>
      <Card style={{ flex: 1, minHeight: 0, overflow: "hidden", padding: "10px 14px", gap: 8 }}>
        <CardHead icon={UsersRound} title={squad ? "Squads at the Sketchbook" : "Doodlers at the Sketchbook"} right={<Pill style={TAB}>{n} {n === 1 ? "player" : "players"}</Pill>} />
        {n === 0 ? (
          <div className="dd-tv-meta" style={{ ...MID, flex: 1, fontSize: 19, color: STAGE.muted }}>Waiting for doodlers to find their sketchbooks...</div>
        ) : squad ? (
          <div style={{ ...FILL, display: "grid", gridTemplateColumns: `repeat(${view.teams.length},minmax(0,1fr))`, gridAutoRows: "minmax(0, 1fr)", gap: 8, overflow: "hidden", minHeight: 0 }}>
            {view.teams.map((team) => {
              const members = view.players.filter((p) => p.teamIndex === team.teamIndex), dense = members.length > 3;
              return (
                <div key={team.teamIndex} style={{ ...COL, gap: 6, padding: 9, borderRadius: 14, background: STAGE.cardAlt, border: `1px solid ${STAGE.border}`, borderTop: `5px solid ${team.colorHex}`, minHeight: 0, overflow: "hidden" }}>
                  <div style={{ ...BTW, gap: 8 }}><span className="dd-tv-name" style={{ fontFamily: FD, fontSize: 21, color: STAGE.text }}>{team.name}</span><Pill style={TAB}>{members.length}</Pill></div>
                  <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: dense ? "repeat(2,minmax(0,1fr))" : "minmax(0,1fr)", gap: 6, alignContent: "start", overflow: "hidden" }}>
                    {members.map((p) => <RosterCard key={p.id} player={p} teamHex={team.colorHex} compact={dense} size={dense ? 30 : 40} />)}
                    {members.length === 0 ? <div style={{ textAlign: "center", padding: 12, fontSize: 15, fontWeight: 700, color: STAGE.muted }}>Squad forming...</div> : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ ...FILL, display: "grid", gridTemplateColumns: `repeat(${cols},minmax(0,1fr))`, gridAutoRows: "minmax(0, 1fr)", gap: 8, overflow: "hidden", minHeight: 0 }}>
            {view.players.map((p) => <RosterCard key={p.id} player={p} size={soloSize} />)}
          </div>
        )}
      </Card>
    </div>
  );
}

/* Relay phases (draw / interpret / redraw / identify) — 100% secret-safe */
function RelayPhase({ view, kind, timer, paused, urgent }: { view: DoodleDriftView; kind: DoodleDriftStepKind; timer: DoodleTimerState; paused: boolean; urgent: boolean }) {
  const m = STEPS[kind], Icon = m.icon, t = TONES[m.tone];
  const total = Math.max(1, view.totalSteps || view.relaySteps.length);
  const stepNo = Math.min(Math.max(1, view.currentStepIndex + 1), total);
  const expected = view.expectedCount > 0 ? view.expectedCount : view.players.length;
  const sealed = Math.min(view.submittedCount, expected);
  const pct = expected > 0 ? Math.round(Math.max(0, Math.min(1, sealed / expected)) * 100) : 0;
  const allSealed = expected > 0 && sealed >= expected;
  const n = Math.max(1, view.players.length), cols = n <= 4 ? n : n <= 6 ? 3 : 4;
  const rows = Math.max(1, Math.ceil(n / cols)), compact = rows >= 3 || n >= 9;
  const size = rows >= 3 ? 46 : rows === 2 ? 60 : 84;
  return (
    <div style={{ ...COL, flex: 1, gap: 12 }}>
      <header style={{ ...ROW, gap: 14, flexShrink: 0 }}>
        <div style={{ ...ROW, gap: 12 }}>
          <span aria-hidden="true" className="dd-tv-hit" style={{ width: 50, height: 50, borderRadius: 14, background: t.bg, border: `1.5px solid ${t.border}`, color: t.text }}><Icon size={26} /></span>
          <div style={{ minWidth: 0 }}><div className="dd-tv-meta" style={{ letterSpacing: "0.18em", color: t.text }}>Sketchbook Relay</div><div className="dd-tv-name" style={{ fontFamily: FD, fontSize: "clamp(22px,2.3vw,32px)", color: STAGE.text, ...TAB }}>Step {stepNo}/{total} · {m.label}</div></div>
        </div>
        <div style={{ ...COL, flex: "1 1 220px", maxWidth: 430, gap: 5, marginLeft: 8 }}>
          <div style={{ ...BTW, ...TAB, fontSize: 15, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: allSealed ? SAGE : STAGE.text }}><span>{sealed} / {expected} Sealed</span><span style={{ color: STAGE.muted, fontSize: 13 }}>{pct}%</span></div>
          <div style={{ height: 12, borderRadius: 999, background: "rgba(247,241,232,.1)", border: `1px solid ${STAGE.border}`, overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: allSealed ? STAGE.sage : `linear-gradient(90deg,${STAGE.ochre},${STAGE.terracotta})`, transition: "width 240ms ease" }} /></div>
        </div>
        {paused ? <Pill icon={Pause} tone="ochre" style={{ fontSize: 17, padding: "7px 14px", flexShrink: 0 }}>Paused</Pill> : null}
        <div style={{ ...ROW, marginLeft: "auto", gap: 10, padding: "6px 16px", borderRadius: 18, background: urgent ? TONES.coral.bg : STAGE.card, border: `1.5px solid ${urgent ? TONES.coral.border : STAGE.border}`, flexShrink: 0 }}>
          <span aria-hidden="true" style={{ display: "inline-flex", color: paused ? STAGE.ochre : urgent ? CORAL : STAGE.sage }}>{paused ? <Pause size={26} /> : <Clock size={26} />}</span>
          <div style={{ ...COL, alignItems: "flex-end" }}><span className="dd-tv-meta" style={{ fontSize: 11, letterSpacing: "0.16em", color: STAGE.muted }}>{paused ? "Clock Paused" : "Time Left"}</span><span className={urgent ? "dd-tv-urgent" : undefined} style={{ fontFamily: FD, fontSize: 46, fontWeight: 900, lineHeight: 1.05, color: paused ? OCHRE : urgent ? CORAL : STAGE.text, ...TAB }}>{formatDoodleSeconds(timer.remainingMs)}</span></div>
        </div>
      </header>
      {view.players.length === 0 ? (
        <div className="dd-tv-meta" style={{ ...MID, flex: 1, fontSize: 19, color: STAGE.muted }}>Waiting for sketchbooks...</div>
      ) : (
        <div style={{ ...FILL, display: "grid", gridTemplateColumns: `repeat(${cols},minmax(0,1fr))`, gridTemplateRows: `repeat(${rows},minmax(0,1fr))`, gap: 12 }}>
          {view.players.map((p) => {
            const ok = p.submittedCurrentStep, team = teamFor(p.teamIndex, view.teams);
            return (
              <div key={p.id} className={ok ? "dd-tv-pop" : undefined} style={{ ...COL, position: "relative", alignItems: "center", justifyContent: "center", gap: compact ? 7 : 11, padding: "10px 12px", borderRadius: 20, overflow: "hidden", minHeight: 0, background: ok ? "linear-gradient(165deg,rgba(87,174,142,.18),rgba(38,32,28,.94)),var(--g-felt-card,#26201C)" : STAGE.card, border: `1.5px solid ${ok ? TONES.sage.border : STAGE.border}`, opacity: p.connected ? 1 : 0.58 }}>
                {team ? <span aria-hidden="true" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 5, background: team.colorHex }} /> : null}
                <span aria-hidden="true" style={{ position: "absolute", top: 10, right: 12, color: ok ? STAGE.sage : STAGE.muted, opacity: ok ? 0.5 : 0.2 }}><Icon size={compact ? 22 : 30} /></span>
                <Avatar color={p.avatarColor} icon={p.avatarIcon} size={size} ring={ok ? STAGE.sage : team?.colorHex} />
                <div style={{ ...COL, alignItems: "center", gap: 4, maxWidth: "100%" }}>
                  <span className="dd-tv-name" style={{ fontFamily: FD, fontSize: compact ? 18 : 23, color: STAGE.text, maxWidth: "100%" }}>{p.nickname}</span>
                  {team ? <span style={{ ...ELL, ...ROW, gap: 5, fontSize: 13, fontWeight: 800, color: STAGE.muted, maxWidth: "100%" }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: team.colorHex, flexShrink: 0 }} />{team.name}</span> : null}
                </div>
                {ok ? (
                  <span className="dd-tv-status dd-tv-pop" style={{ background: TONES.sage.bg, border: `1.5px solid ${TONES.sage.border}`, color: SAGE }}><CheckCircle2 size={compact ? 14 : 17} aria-hidden="true" /> Sealed!</span>
                ) : !p.connected ? (
                  <span className="dd-tv-status" style={{ background: TONES.neutral.bg, border: `1px solid ${TONES.neutral.border}`, color: STAGE.muted }}><X size={14} aria-hidden="true" /> Offline</span>
                ) : (
                  <span className="dd-tv-status dd-tv-pulse" style={{ background: TONES.ochre.bg, border: `1.5px solid ${TONES.ochre.border}`, color: OCHRE, letterSpacing: 0, textTransform: "none", fontWeight: 800 }}><span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 999, background: STAGE.ochre, flexShrink: 0 }} />{paused ? "Paused" : "Working..."}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* Premiere beats */
function PromptBeat({ chain, owner, team }: { chain: DoodleDriftPremiereChain; owner: DoodleDriftPlayerSummary | null; team: DoodleDriftTeamStanding | null }) {
  return (
    <div style={{ ...COL, flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
      <div className="dd-tv-slab dd-tv-pop" style={{ position: "relative", maxWidth: "min(100%,780px)", padding: "30px 38px", display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center", transform: "rotate(-1deg)" }}>
        <Quote size={44} color="rgba(217,79,43,.28)" aria-hidden="true" style={{ position: "absolute", top: 14, left: 16 }} />
        <div style={{ ...ROW, gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <span className="dd-tv-meta" style={{ ...ROW, gap: 7, fontSize: 15, letterSpacing: "0.16em", color: PAPER_ACCENT }}><Lightbulb size={18} aria-hidden="true" /> Original Prompt</span>
          {chain.tag ? <span style={{ padding: "3px 10px", borderRadius: 8, border: `2px solid ${PAPER_ACCENT}`, color: PAPER_ACCENT, background: "rgba(217,79,43,.08)", fontSize: 13, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase", transform: "rotate(-2deg)" }}>{chain.tag}</span> : null}
        </div>
        <div style={{ fontFamily: FD, fontSize: "clamp(32px,3.7vw,54px)", fontWeight: 900, lineHeight: 1.08, color: PAPER_INK, overflowWrap: "anywhere" }}>{chain.originalPrompt}</div>
        <div style={{ ...ROW, gap: 8, flexWrap: "wrap", justifyContent: "center" }}>{owner ? <Avatar color={owner.avatarColor} icon={owner.avatarIcon} size={32} /> : null}<span style={{ fontSize: 17, fontWeight: 800, color: PAPER_MUTED }}>Dreamed up by {chain.ownerName}</span>{team ? <SquadBadge team={team} light /> : null}</div>
      </div>
      <span style={{ fontSize: 15, fontWeight: 700, color: STAGE.muted }}>The drift starts on the next beat...</span>
    </div>
  );
}
function DrawingBeat({ chain, entry, capEntry }: { chain: DoodleDriftPremiereChain; entry: DoodleDriftChainEntryView; capEntry: DoodleDriftChainEntryView | null }) {
  const redraw = entry.kind === "redraw", t = TONES[STEPS[entry.kind].tone];
  return (
    <div style={{ ...COL, flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
      {redraw && capEntry ? <div className="dd-tv-bubble dd-tv-pop" style={{ ...ROW, gap: 9, maxWidth: "min(100%,640px)", padding: "8px 16px", borderRadius: 18, boxShadow: "none" }}><MessageSquare size={18} color={PAPER_ACCENT} aria-hidden="true" style={{ flexShrink: 0 }} /><span style={{ ...ELL, fontSize: 17, fontWeight: 800, color: PAPER_INK }}>“{captionOf(capEntry)}”</span></div> : null}
      <div className="dd-tv-polaroid dd-tv-pop" style={{ width: "min(400px,30vw,48vh)", maxWidth: "100%", padding: 10, transform: redraw ? "rotate(0.8deg)" : "rotate(-0.8deg)", flexShrink: 0 }}>
        <DoodleSvg key={`${chain.chainId}:${entry.entryIndex}`} drawing={entry.drawing ?? EMPTY} animate paperTone="stage" hiddenByMod={entry.hiddenByMod} timedOutBlank={entry.timedOut} ariaLabel={`${redraw ? "Redraw" : "Sketch"} by ${entry.authorName}`} />
      </div>
      <div style={{ ...ROW, gap: 10, padding: "7px 16px", borderRadius: 999, background: STAGE.card, border: `1px solid ${STAGE.border}`, maxWidth: "100%", flexShrink: 0 }}><Avatar color={entry.authorAvatarColor} icon={entry.authorAvatarIcon} size={30} /><span style={{ ...ELL, fontSize: 18, fontWeight: 900, color: STAGE.text }}>{entry.authorName}</span><span className="dd-tv-meta" style={{ ...ROW, padding: "3px 10px", borderRadius: 999, background: t.bg, border: `1.5px solid ${t.border}`, color: t.text, letterSpacing: "0.08em" }}>{redraw ? "Redraw" : "Sketch"}</span></div>
    </div>
  );
}
function CaptionBeat({ entry, sketch }: { entry: DoodleDriftChainEntryView; sketch: DoodleDriftChainEntryView | null }) {
  const caption = captionOf(entry), muted = entry.hiddenByMod || entry.timedOut || caption.startsWith("Ran out");
  return (
    <div style={{ ...COL, flex: 1, alignItems: "center", justifyContent: "center", gap: 13 }}>
      <div className="dd-tv-bubble dd-speech-bubble dd-tv-pop" style={{ position: "relative", maxWidth: "min(100%,660px)", padding: "24px 34px", borderRadius: 28, textAlign: "center", ...(muted ? { background: "#EFE8D6", color: PAPER_MUTED } : {}) }}>
        <Quote size={34} color="rgba(217,79,43,.25)" aria-hidden="true" style={{ position: "absolute", top: 10, left: 14 }} />
        <div style={{ fontFamily: FD, fontSize: "clamp(28px,3vw,46px)", fontWeight: 900, lineHeight: 1.14, color: muted ? PAPER_MUTED : PAPER_INK, overflowWrap: "anywhere" }}>“{caption}”</div>
      </div>
      <div style={{ ...ROW, gap: 10, padding: "7px 16px", borderRadius: 999, background: STAGE.card, border: `1px solid ${STAGE.border}` }}><Avatar color={entry.authorAvatarColor} icon={entry.authorAvatarIcon} size={30} /><span style={{ fontSize: 18, fontWeight: 900, color: STAGE.text }}>{entry.authorName}</span><span className="dd-tv-meta" style={{ ...ROW, padding: "3px 10px", borderRadius: 999, background: TONES.ochre.bg, border: `1.5px solid ${TONES.ochre.border}`, color: OCHRE, letterSpacing: "0.08em" }}>Captionist</span></div>
      {sketch ? (
        <div style={{ ...ROW, gap: 14, minHeight: 0 }}>
          <div className="dd-tv-polaroid dd-tv-mini" style={{ width: "min(160px,13vw,20vh)", padding: 7, transform: "rotate(-1.2deg)", flexShrink: 0 }}><DoodleSvg drawing={sketch.drawing ?? EMPTY} paperTone="stage" hiddenByMod={sketch.hiddenByMod} timedOutBlank={sketch.timedOut} ariaLabel={`Mystery sketch by ${sketch.authorName}`} /></div>
          <div style={{ ...COL, gap: 4 }}><span className="dd-tv-meta" style={{ color: STAGE.muted }}>Mystery sketch by</span><span style={{ ...ELL, fontFamily: FD, fontSize: 24, fontWeight: 900, color: STAGE.text }}>{sketch.authorName}</span></div>
        </div>
      ) : null}
    </div>
  );
}
function EvolutionTile({ entry }: { entry: DoodleDriftChainEntryView }) {
  const m = STEPS[entry.kind], Icon = m.icon, drawing = entry.kind === "draw" || entry.kind === "redraw";
  return (
    <div style={{ ...COL, flex: "1 1 0", maxWidth: 176, gap: 5, padding: 7, borderRadius: 12, background: "#FFF", border: "1.5px solid rgba(30,24,20,.16)", overflow: "hidden" }}>
      {drawing ? (
        <div className="dd-tv-mini" style={{ width: "100%", maxWidth: 116, margin: "0 auto" }}><DoodleSvg drawing={entry.drawing ?? EMPTY} paperTone="stage" hiddenByMod={entry.hiddenByMod} timedOutBlank={entry.timedOut} ariaLabel={`${m.route} by ${entry.authorName}`} /></div>
      ) : (
        <div style={{ ...ROW, flex: 1, gap: 6, padding: "4px 2px" }}><Icon size={18} color={PAPER_ACCENT} aria-hidden="true" style={{ flexShrink: 0 }} /><span style={{ fontSize: 13, fontWeight: 800, lineHeight: 1.2, color: PAPER_INK, ...clampLines(3) }}>{entry.kind === "interpret" ? `“${captionOf(entry)}”` : guessOf(entry)}</span></div>
      )}
      <div style={{ ...ROW, gap: 5 }}><span style={{ ...ELL, flex: 1, fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color: PAPER_MUTED }}>{m.route} · {entry.authorName}</span>{entry.kind === "identify" ? (entry.guessCorrect ? <Check size={13} color={EMERALD} aria-hidden="true" /> : <X size={13} color={EMBER} aria-hidden="true" />) : null}</div>
    </div>
  );
}
function FinalBeat({ chain, team }: { chain: DoodleDriftPremiereChain; team: DoodleDriftTeamStanding | null }) {
  const ok = chain.survived, verdict = ok ? EMERALD : EMBER;
  const finalGuess = chain.finalGuessText?.trim() || (chain.identifyHidden ? "Guess hidden by host" : chain.identifierName ? `${chain.identifierName} ran out of time` : "No guess locked in");
  const rows: Array<{ k: string; label: string; icon: LucideIcon; text: string; color: string; bg: string; border: string }> = [
    { k: "p", label: "Original Prompt", icon: Lightbulb, text: chain.originalPrompt, color: EMERALD, bg: "rgba(27,122,75,.08)", border: "rgba(27,122,75,.4)" },
    { k: "g", label: `Final Guess${chain.identifierName ? ` · ${chain.identifierName}` : ""}`, icon: Target, text: finalGuess, color: verdict, bg: ok ? "rgba(27,122,75,.08)" : "rgba(201,65,36,.08)", border: ok ? "rgba(27,122,75,.4)" : "rgba(201,65,36,.45)" },
  ];
  return (
    <div className="dd-tv-slab dd-tv-pop" style={{ ...COL, flex: 1, alignItems: "center", justifyContent: "center", gap: 13, padding: "16px 22px", overflow: "hidden" }}>
      <div style={{ ...ROW, gap: 12, transform: "rotate(-1deg)" }}>
        <span aria-hidden="true" className="dd-tv-hit" style={{ width: 46, height: 46, borderRadius: 14, background: verdict, color: "#FFF" }}>{ok ? <Check size={28} strokeWidth={3} /> : <Flame size={26} />}</span>
        <span style={{ fontFamily: FD, fontSize: "clamp(34px,3.7vw,56px)", fontWeight: 900, lineHeight: 1, color: verdict, whiteSpace: "nowrap" }}>{ok ? "ORIGINAL SURVIVED!" : "TOTAL DRIFT!"}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)", alignItems: "stretch", gap: 12, width: "100%", minWidth: 0 }}>
        {rows.map((r, i) => {
          const Icon = r.icon;
          return (
            <Fragment key={r.k}>
              <div style={{ padding: "10px 14px", borderRadius: 14, background: r.bg, border: `2px solid ${r.border}`, minWidth: 0 }}><div className="dd-tv-meta" style={{ ...ROW, gap: 6, color: r.color }}><Icon size={14} aria-hidden="true" /> {r.label}</div><div style={{ marginTop: 4, fontFamily: FD, fontSize: "clamp(18px,1.7vw,26px)", fontWeight: 900, lineHeight: 1.12, color: PAPER_INK, ...clampLines(2) }}>{r.text}</div></div>
              {i === 0 ? <div aria-hidden="true" style={{ ...MID, color: verdict }}><ArrowRight size={30} strokeWidth={3} /></div> : null}
            </Fragment>
          );
        })}
      </div>
      <div style={{ ...COL, width: "100%", gap: 7 }}>
        <div style={{ ...BTW, gap: 8 }}><span className="dd-tv-meta" style={{ ...ROW, gap: 6, letterSpacing: "0.16em", color: PAPER_MUTED }}><Layers size={14} aria-hidden="true" /> Chain Evolution</span>{team ? <SquadBadge team={team} light /> : null}</div>
        <div style={{ display: "flex", alignItems: "stretch", gap: 9, minWidth: 0 }}>{chain.entries.map((e) => <EvolutionTile key={e.entryIndex} entry={e} />)}</div>
      </div>
    </div>
  );
}

/* Premiere phase & sidebar */
function PremiereSidebar({ view, chain }: { view: DoodleDriftView; chain: DoodleDriftPremiereChain }) {
  const squad = view.mode === "teams" && view.teams.length > 0;
  const soloTop = [...view.players].sort((a, b) => b.score - a.score || b.correctGuesses - a.correctGuesses || b.survivedCount - a.survivedCount).slice(0, 5);
  const squadTop = [...view.teams].sort((a, b) => b.score - a.score || b.chainsRecovered - a.chainsRecovered);
  const latestIdx = chain.revealedBeat > 0 ? chain.entries.length - 1 : -2;
  const total = Math.max(0, chain.totalBeats - 1);
  return (
    <aside style={{ ...COL, gap: 10, minHeight: 0 }}>
      <Card style={{ flex: 1, minHeight: 0, overflow: "hidden", gap: 6, padding: "10px 14px" }}>
        <CardHead icon={Layers} title="Chain Trail" right={<Pill style={TAB}>{Math.min(chain.entries.length, total)} / {total} beats</Pill>} />
        <div style={{ ...COL, gap: 4, minHeight: 0, overflow: "hidden" }}>
          <TrailRow icon={Lightbulb} tone="coral" title="Prompt" author={chain.ownerName} text={chain.originalPrompt} current={chain.revealedBeat === 0} />
          {chain.entries.map((e, i) => {
            const m = STEPS[e.kind];
            const text = e.kind === "interpret" ? captionOf(e) : e.kind === "identify" ? guessOf(e) : e.hiddenByMod ? "Hidden by host" : e.timedOut ? "Ran out of ink!" : `${m.route} revealed`;
            return <TrailRow key={e.entryIndex} icon={m.icon} tone={m.tone} title={m.route} author={e.authorName} text={text} current={i === latestIdx} />;
          })}
        </div>
      </Card>
      <Card style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 16px" }}>
        <span style={{ ...ROW, gap: 8, fontSize: 15, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: STAGE.text }}><Star size={20} fill={STAGE.ochre} color={STAGE.ochre} aria-hidden="true" /> Wildest Drift</span>
        <span style={{ fontFamily: FD, fontSize: 30, fontWeight: 900, lineHeight: 1, color: OCHRE, ...TAB }}>{chain.favoriteVoteCount}<span style={{ fontSize: 14, fontWeight: 800, marginLeft: 5 }}>{chain.favoriteVoteCount === 1 ? "vote" : "votes"}</span></span>
      </Card>
      <Card style={{ flexShrink: 0 }}>
        <CardHead icon={Trophy} title={squad ? "Squad Standings" : "Top 5 Standings"} />
        <div style={{ ...COL, gap: 5 }}>
          {squad
            ? squadTop.map((t, i) => <StandingRow key={t.teamIndex} rank={i + 1} name={t.name} score={t.score} colorHex={t.colorHex} detail={`${t.chainsRecovered}/${t.chainsTotal} survived`} />)
            : soloTop.map((p, i) => <StandingRow key={p.id} rank={i + 1} name={p.nickname} score={p.score} avatar={{ color: p.avatarColor, icon: p.avatarIcon }} detail={`${p.survivedCount} survived · ${p.correctGuesses} exact`} />)}
          {squad && squadTop.length === 0 ? <span style={{ fontSize: 14, fontWeight: 700, color: STAGE.muted }}>Squads forming...</span> : null}
        </div>
      </Card>
    </aside>
  );
}
function PremierePhase({ view, chain, timer, paused }: { view: DoodleDriftView; chain: DoodleDriftPremiereChain; timer: DoodleTimerState; paused: boolean }) {
  const latest = latestEntryOf(chain);
  const total = Math.max(0, chain.totalBeats - 1);
  const finalBeat = total > 0 && chain.revealedBeat >= total;
  const team = teamFor(chain.teamIndex, view.teams);
  const owner = view.players.find((p) => p.id === chain.ownerId) ?? null;
  const auto = view.config.autoAdvancePremiere;
  const urgent = auto && timer.active && !paused && (timer.remainingMs <= 2000 || (timer.totalMs > 0 && timer.remainingMs / timer.totalMs <= 0.25));
  let easel: ReactNode;
  if (finalBeat || latest?.kind === "identify") easel = <FinalBeat chain={chain} team={team} />;
  else if (latest === null) easel = <PromptBeat chain={chain} owner={owner} team={team} />;
  else if (latest.kind === "draw" || latest.kind === "redraw") easel = <DrawingBeat chain={chain} entry={latest} capEntry={latest.kind === "redraw" ? earlierEntry(chain, ["interpret"]) : null} />;
  else easel = <CaptionBeat entry={latest} sketch={earlierEntry(chain, ["draw", "redraw"])} />;
  return (
    <div style={{ ...COL, flex: 1, gap: 12 }}>
      <header style={{ ...BTW, gap: 12, flexShrink: 0 }}>
        <div style={{ ...ROW, gap: 10, flexWrap: "wrap" }}>
          <Pill icon={Layers} tone="coral" style={{ fontSize: 17, padding: "6px 14px", ...TAB }}>Chain {chain.chainNumber} / {chain.totalChains}</Pill>
          <Pill icon={User}>{chain.ownerName}</Pill>
          {team ? <SquadBadge team={team} /> : null}
          <div aria-hidden="true" style={{ ...ROW, gap: 6, marginLeft: 4 }}>
            {Array.from({ length: chain.totalBeats }, (_, i) => {
              const on = i <= chain.revealedBeat, cur = i === chain.revealedBeat;
              return <span key={i} style={{ width: cur ? 26 : 11, height: 11, borderRadius: 999, background: cur ? STAGE.ochre : on ? "rgba(231,180,78,.5)" : "rgba(247,241,232,.14)", border: `1px solid ${cur ? OCHRE : "transparent"}`, transition: "width 180ms ease" }} />;
            })}
          </div>
          <span className="dd-tv-meta" style={{ letterSpacing: "0.08em", color: STAGE.muted, ...TAB }}>Beat {Math.min(chain.revealedBeat + 1, chain.totalBeats)} / {chain.totalBeats}</span>
        </div>
        {paused ? <Pill icon={Pause} tone="ochre" style={{ fontSize: 16, padding: "6px 14px", flexShrink: 0 }}>Paused</Pill> : auto ? (
          <div style={{ ...ROW, gap: 8, padding: "5px 14px", borderRadius: 16, background: urgent ? TONES.coral.bg : STAGE.card, border: `1.5px solid ${urgent ? TONES.coral.border : STAGE.border}`, flexShrink: 0 }}><Clock size={20} color={urgent ? CORAL : STAGE.sage} aria-hidden="true" /><span className={urgent ? "dd-tv-urgent" : undefined} style={{ fontFamily: FD, fontSize: 26, fontWeight: 900, lineHeight: 1, color: urgent ? CORAL : STAGE.text, ...TAB }}>{formatDoodleSeconds(timer.remainingMs)}</span></div>
        ) : <Pill icon={Play} style={{ fontSize: 16, padding: "6px 14px", flexShrink: 0 }}>Host paced</Pill>}
      </header>
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0,1.15fr) minmax(0,0.85fr)", gridTemplateRows: "minmax(0,1fr)", gap: 16 }}>
        <div style={{ ...COL, minHeight: 0 }}>{easel}</div>
        <PremiereSidebar view={view} chain={chain} />
      </div>
    </div>
  );
}

/* Podium */
function FeaturedChainBody({ chain, team }: { chain: DoodleDriftPremiereChain; team: DoodleDriftTeamStanding | null }) {
  const drawing = chain.entries.find((e) => (e.kind === "draw" || e.kind === "redraw") && !e.hiddenByMod && !e.timedOut && (e.drawing?.strokes.length ?? 0) > 0) ?? chain.entries.find((e) => e.kind === "draw" || e.kind === "redraw") ?? null;
  const cap = chain.entries.find((e) => e.kind === "interpret" && !e.hiddenByMod && !e.timedOut) ?? null;
  const names = Array.from(new Set(chain.entries.filter((e) => !e.timedOut && !e.hiddenByMod).map((e) => e.authorName)));
  const rows: Array<{ label: string; icon: LucideIcon; text: string; style: CSSProperties }> = [
    { label: "Prompt", icon: Lightbulb, text: chain.originalPrompt, style: { fontFamily: FD, fontSize: 20, fontWeight: 900, lineHeight: 1.14, color: STAGE.text, ...clampLines(2) } },
    ...(cap ? [{ label: "Caption", icon: MessageSquare, text: `“${captionOf(cap)}”`, style: { fontSize: 15, fontWeight: 700, lineHeight: 1.25, color: STAGE.text, ...clampLines(2) } }] : []),
    { label: "Final Guess", icon: Target, text: chain.finalGuessText?.trim() || "No guess locked in", style: { fontSize: 15, fontWeight: 800, lineHeight: 1.25, color: chain.survived ? SAGE : CORAL, ...clampLines(2) } },
  ];
  return (
    <div style={{ ...COL, flex: 1, gap: 8, minHeight: 0, overflow: "hidden" }}>
      <div style={{ ...ROW, gap: 8, flexWrap: "wrap" }}>
        <span className="dd-tv-meta" style={{ ...ROW, gap: 5, padding: "4px 10px", borderRadius: 8, border: `2px solid ${chain.survived ? STAGE.sage : STAGE.terracotta}`, color: chain.survived ? SAGE : CORAL, background: chain.survived ? TONES.sage.bg : TONES.coral.bg, letterSpacing: "0.08em" }}>{chain.survived ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}{chain.survived ? "Original Survived!" : "Total Drift!"}</span>
        {team ? <SquadBadge team={team} /> : null}
      </div>
      <div style={{ ...ROW, flex: 1, alignItems: "center", gap: 14, minHeight: 0 }}>
        {drawing ? <div className="dd-tv-polaroid dd-tv-mini" style={{ width: "min(144px,11vw,24vh)", padding: 7, flexShrink: 0, transform: "rotate(-1deg)" }}><DoodleSvg key={`${chain.chainId}:${drawing.entryIndex}`} drawing={drawing.drawing ?? EMPTY} animate paperTone="stage" hiddenByMod={drawing.hiddenByMod} timedOutBlank={drawing.timedOut} ariaLabel={`Featured sketch by ${drawing.authorName}`} /></div> : null}
        <div style={{ ...COL, flex: 1, gap: 6 }}>
          {rows.map(({ label, icon: Icon, text, style }) => <div key={label}><div className="dd-tv-meta" style={{ ...ROW, gap: 5, fontSize: 11, color: STAGE.muted }}><Icon size={13} aria-hidden="true" /> {label}</div><div style={style}>{text}</div></div>)}
          <div style={{ ...ELL, fontSize: 12, fontWeight: 700, color: STAGE.muted }}>Chain {chain.chainNumber}/{chain.totalChains} · {chain.ownerName}{names.length > 0 ? ` · ${names.join(" · ")}` : ""}</div>
        </div>
      </div>
    </div>
  );
}
function PodiumPhase({ view }: { view: DoodleDriftView }) {
  const squad = view.mode === "teams" && view.teams.length > 0;
  const byId = new Map(view.players.map((p) => [p.id, p] as const));
  const winTeam = view.winningTeamIndex !== null ? (view.teams.find((t) => t.teamIndex === view.winningTeamIndex) ?? null) : null;
  const champs = view.winnerIds.map((id) => byId.get(id)?.nickname).filter((n): n is string => Boolean(n));
  const activePlayers = view.players.filter((p) => !p.departed);
  const soloPool = activePlayers.length > 0 ? activePlayers : view.players;
  const solo = [...soloPool].sort((a, b) => b.score - a.score || b.correctGuesses - a.correctGuesses || b.survivedCount - a.survivedCount);
  const squads = [...view.teams].sort((a, b) => b.score - a.score || b.rawPoints - a.rawPoints || b.chainsRecovered - a.chainsRecovered);
  const topSquad = squads[0] ?? null;
  const top = squad ? (topSquad?.score ?? 0) : (solo[0]?.score ?? 0);
  const scoreless = top <= 0;
  let prev: number | undefined, prevRank = 1;
  const soloRanked = scoreless
    ? solo.map((p, i) => ({ p, rank: i + 1 }))
    : solo.map((p, i) => { const rank = prev !== undefined && p.score === prev ? prevRank : i + 1; prev = p.score; prevRank = rank; return { p, rank }; });
  // Squads tie only when both the displayed score and raw points match (mirrors PlayerView).
  let lastSquadScore: number | undefined, lastSquadRaw: number | undefined, lastSquadRank = 1;
  const squadRanks = squads.map((team, i) => {
    if (scoreless) return i + 1;
    const rank = lastSquadScore !== undefined && team.score === lastSquadScore && team.rawPoints === lastSquadRaw ? lastSquadRank : i + 1;
    lastSquadScore = team.score;
    lastSquadRaw = team.rawPoints;
    lastSquadRank = rank;
    return rank;
  });
  const tiedSquads = topSquad ? squads.filter((team) => team.score === topSquad.score && team.rawPoints === topSquad.rawPoints) : [];
  const title =
    scoreless
      ? "No Points Scored"
      : squad
        ? tiedSquads.length > 1
          ? tiedSquads.map((team) => team.name).join(" & ")
          : winTeam?.name ?? topSquad?.name ?? "Podium"
        : champs.length > 0
          ? champs.join(" & ")
          : "Podium";
  const survived = view.podiumRecaps.filter((r) => r.survived).length;
  const featured = view.featuredChain;
  return (
    <div className="dd-tv-pop" style={{ ...COL, flex: 1, gap: 12 }}>
      <Card style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "12px 18px", background: scoreless ? STAGE.card : "linear-gradient(115deg,rgba(231,180,78,.2),rgba(217,79,43,.12) 52%,rgba(87,174,142,.14))" }}>
        <div style={{ ...ROW, gap: 14 }}>
          <span aria-hidden="true" className="dd-tv-hit" style={{ width: 58, height: 58, borderRadius: 18, background: scoreless ? STAGE.cardAlt : TONES.ochre.bg, border: `1.5px solid ${scoreless ? STAGE.border : TONES.ochre.border}`, color: scoreless ? STAGE.muted : GOLD }}><Trophy size={30} /></span>
          <div style={{ minWidth: 0 }}>
            <div className="dd-tv-meta" style={{ ...ROW, gap: 6, letterSpacing: "0.18em", color: scoreless ? STAGE.muted : OCHRE }}><Paintbrush size={14} aria-hidden="true" /> Final Podium · Doodle Drift</div>
            <h2 style={{ ...ELL, margin: 0, fontFamily: FD, fontSize: "clamp(26px,2.7vw,38px)", fontWeight: 900, lineHeight: 1.08, color: STAGE.text }}>{title}</h2>
            <div style={{ fontSize: 15, fontWeight: 800, color: STAGE.muted }}>{scoreless ? "Nobody scored this match" : <>{squad ? "Winning squad" : "Champion"} · <span style={{ color: GOLD, ...TAB }}>{top} pts</span></>}{view.rematchNumber > 0 ? ` · Match ${view.rematchNumber + 1}` : ""}</div>
          </div>
        </div>
        <div style={{ ...ROW, gap: 8, flexShrink: 0 }}>
          {view.podiumRecaps.length > 0 ? <Pill icon={Layers} style={TAB}>{survived}/{view.podiumRecaps.length} chains survived</Pill> : null}
          <Pill icon={squad ? UsersRound : User} tone="cobalt">{squad ? "Squad Relay" : "Solo Relay"}</Pill>
        </div>
      </Card>
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0,1.02fr) minmax(0,0.98fr)", gridTemplateRows: "minmax(0,1fr)", gap: 12 }}>
        <Card style={{ minHeight: 0, overflow: "hidden" }}>
          <CardHead icon={UsersRound} title={squad ? "Final Squad Standings" : "Final Solo Standings"} right={<Pill style={TAB}>{squad ? `${view.teams.length} squads` : `${soloPool.length} doodlers`}</Pill>} />
          <div style={{ ...COL, gap: 4, minHeight: 0, overflow: "hidden" }}>
            {squad
              ? squads.map((t, i) => <StandingRow key={t.teamIndex} rank={squadRanks[i] ?? i + 1} name={t.name} score={t.score} colorHex={t.colorHex} detail={`${t.chainsRecovered}/${t.chainsTotal} chains survived`} large scoreless={scoreless} />)
              : soloRanked.map(({ p, rank }) => <StandingRow key={p.id} rank={rank} name={p.nickname} score={p.score} avatar={{ color: p.avatarColor, icon: p.avatarIcon }} detail={`${p.survivedCount} survived · ${p.correctGuesses} exact`} large scoreless={scoreless} />)}
            {!squad && soloRanked.length === 0 ? <span style={{ fontSize: 15, fontWeight: 700, color: STAGE.muted }}>No scores recorded this match.</span> : null}
          </div>
        </Card>
        <div style={{ ...COL, gap: 12, minHeight: 0 }}>
          {view.awards.length > 0 ? (
            <Card style={{ flexShrink: 0 }}>
              <CardHead icon={Award} title="Comedy Awards" />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 7 }}>
                {view.awards.map((a) => {
                  const Icon = AWARDS[a.key];
                  return (
                    <div key={a.key} style={{ ...COL, gap: 2, padding: "7px 10px", borderRadius: 12, background: STAGE.cardAlt, border: `1px solid ${STAGE.border}` }}>
                      <div className="dd-tv-meta" style={{ ...ROW, gap: 5, fontSize: 11, letterSpacing: "0.1em", color: OCHRE }}><Icon size={14} aria-hidden="true" style={{ flexShrink: 0 }} /><span style={ELL}>{a.title}</span></div>
                      <div style={{ ...ELL, fontFamily: FD, fontSize: 19, fontWeight: 900, lineHeight: 1.1, color: STAGE.text }}>{a.winnerName}</div>
                      <div style={{ ...ELL, fontSize: 12, fontWeight: 800, color: STAGE.muted, ...TAB }}>{a.stat}</div>
                      <div style={{ ...ELL, fontSize: 11, fontWeight: 600, color: STAGE.muted }}>{a.subtitle}</div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}
          <Card style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
            <CardHead icon={Star} title="Featured Chain" right={featured ? <Pill tone="ochre" icon={Star} style={TAB}>{featured.favoriteVoteCount} {featured.favoriteVoteCount === 1 ? "vote" : "votes"}</Pill> : undefined} />
            {featured ? (
              <FeaturedChainBody chain={featured} team={teamFor(featured.teamIndex, view.teams)} />
            ) : view.podiumRecaps.length > 0 ? (
              <div style={{ ...COL, gap: 5, minHeight: 0, overflow: "hidden" }}>
                {view.podiumRecaps.slice(0, 5).map((r) => (
                  <div key={r.chainId} style={{ ...ROW, gap: 8, padding: "5px 9px", borderRadius: 10, background: STAGE.cardAlt, border: `1px solid ${STAGE.border}` }}>
                    <span style={{ ...TAB, fontSize: 13, fontWeight: 900, color: OCHRE }}>#{r.chainNumber}</span>
                    <span style={{ ...ELL, flex: 1, fontSize: 14, fontWeight: 800, color: STAGE.text }}>{r.originalPrompt}</span>
                    <span style={{ fontSize: 12, fontWeight: 900, color: r.survived ? SAGE : CORAL, whiteSpace: "nowrap" }}>{r.survived ? "SURVIVED" : "DRIFTED"}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ ...MID, flex: 1, fontSize: 15, fontWeight: 700, color: STAGE.muted }}>No featured chain this round.</div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* Stage view */
export function StageView({ view, timers, serverNow }: GameStageProps<DoodleDriftView>) {
  useDoodleDriftTheme();
  const relayKind = relayKindOf(view.phase);
  const isPremiere = view.phase === "premiere";
  const auto = isPremiere && view.config.autoAdvancePremiere;
  const timerId = relayKind ? DOODLEDRIFT_STEP_TIMER_ID : auto ? DOODLEDRIFT_PREMIERE_TIMER_ID : null;
  const seconds = relayKind ? fallbackSeconds(relayKind, view.config) : auto ? view.config.premiereBeatSeconds : 0;
  const timer = useDoodleDriftTimer(timers, serverNow, timerId, seconds, timerId !== null, view.paused);
  const paused = view.paused || timer.paused;
  const urgent = timer.active && !paused && (timer.remainingMs <= (relayKind ? 5000 : 2000) || (timer.totalMs > 0 && timer.remainingMs / timer.totalMs <= 0.25));
  return (
    <div className="dd-stage-root" style={{ height: "100%", maxHeight: "100%", width: "100%", maxWidth: "100%", boxSizing: "border-box", padding: "clamp(10px,1.6vh,16px) clamp(14px,1.8vw,24px)", overflow: "hidden", background: "radial-gradient(circle at 12% 0%,rgba(224,90,58,.24),transparent 46%),radial-gradient(circle at 88% 6%,rgba(231,180,78,.14),transparent 44%),radial-gradient(circle at 50% 110%,rgba(47,93,168,.2),transparent 50%),var(--g-felt,#1C1714)", color: STAGE.text, fontFamily: FB }}>
      <style>{STAGE_CSS}</style>
      {view.phase === "briefing" ? <BriefingPhase view={view} /> : null}
      {relayKind ? <RelayPhase view={view} kind={relayKind} timer={timer} paused={paused} urgent={urgent} /> : null}
      {isPremiere && view.premiere ? <PremierePhase view={view} chain={view.premiere} timer={timer} paused={paused} /> : null}
      {isPremiere && !view.premiere ? <div className="dd-stage-card" style={{ ...MID, flex: 1, fontSize: 22, fontWeight: 800, color: STAGE.muted }}>Setting up the premiere...</div> : null}
      {view.phase === "podium" ? <PodiumPhase view={view} /> : null}
    </div>
  );
}
