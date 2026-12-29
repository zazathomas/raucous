import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackFull,
  ContentPackMeta,
  GameManifest,
  GmMode,
  LeaderboardSnapshot,
  SoundCue,
} from "@raucous/shared";
import type { z } from "zod";

export interface GameParticipant {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  connected: boolean;
  clubProfileId: string | null;
}

export type StateViewer =
  | { kind: "stage" }
  | { kind: "participant"; participantId: string; isGm: boolean; gmMode: GmMode };

export interface GameActor {
  participantId: string;
  isGm: boolean;
  gmMode: GmMode;
}

export type ParticipantEvent =
  | { type: "joined"; participant: GameParticipant }
  | { type: "reconnected"; participantId: string }
  | { type: "disconnected"; participantId: string }
  | { type: "left"; participantId: string }
  | { type: "gm_changed"; participantId: string; isGm: boolean; gmMode: GmMode }
  | { type: "profile_updated"; participant: GameParticipant };

export interface GameStandingResult {
  participantId: string;
  rawScore: number;
  rank: number;
  teamId?: string;
  teamName?: string;
}

export interface GameFinalResult {
  gameId: string;
  standings: GameStandingResult[];
  summary?: string;
  highlights?: Array<{ label: string; value: string }>;
}

export type GameEffect =
  | { type: "schedule_timer"; timerId: string; durationMs: number; label?: string }
  | { type: "pause_timer"; timerId: string }
  | { type: "resume_timer"; timerId: string }
  | { type: "clear_timer"; timerId: string }
  | { type: "clear_all_timers" }
  | {
      type: "cue_sound";
      cue: SoundCue;
      audience?: "all" | "stage" | { participantId: string };
    }
  | {
      type: "toast";
      message: string;
      level?: "info" | "success" | "warning" | "error";
      audience?: "all" | "gms" | { participantId: string };
    }
  | { type: "commit_result"; result: GameFinalResult };

export interface TransitionResult<TState> {
  state: TState;
  effects?: GameEffect[];
  error?: string;
}

export interface ContentPackProvider {
  getPack(packId: string): ContentPackFull | null;
  listPacks(gameId: string): ContentPackMeta[];
}

export interface GameContext {
  roomId: string;
  roomCode: string;
  now: number;
  random: () => number;
  participants: readonly GameParticipant[];
  packs: ContentPackProvider;
}

export interface ServerGameModule<TConfig = unknown, TState = unknown, TAction = unknown, TView = unknown> {
  manifest: GameManifest;
  configSchema: z.ZodType<TConfig>;
  defaultConfig: TConfig;
  actionSchema: z.ZodType<TAction>;
  createInitialState(ctx: GameContext, config: TConfig): TransitionResult<TState>;
  handleAction(ctx: GameContext, state: TState, actor: GameActor, action: TAction): TransitionResult<TState>;
  handleTimer(ctx: GameContext, state: TState, timerId: string): TransitionResult<TState>;
  handleParticipantChange(
    ctx: GameContext,
    state: TState,
    event: ParticipantEvent,
  ): TransitionResult<TState>;
  projectState(state: TState, viewer: StateViewer): TView;
  getLeaderboard(state: TState): LeaderboardSnapshot | null;
  isFinished(state: TState): boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyServerGameModule = ServerGameModule<any, any, any, any>;
