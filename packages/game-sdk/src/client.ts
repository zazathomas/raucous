import type {
  ActiveTimerPublic,
  ContentPackMeta,
  GameManifest,
  LeaderboardSnapshot,
  ParticipantPublic,
  RoomTeamsState,
  ViewerSelf,
} from "@raucous/shared";
import type { ComponentType } from "react";

export interface GameSetupProps<TConfig> {
  config: TConfig;
  onChange: (next: TConfig) => void;
  participants: ParticipantPublic[];
  packs: ContentPackMeta[];
  isGm: boolean;
  roomTeams?: RoomTeamsState;
  onOpenPackEditor?: (gameId: string) => void;
  onBackToLobby?: () => void;
  onStartGame?: () => void;
  canStart?: boolean;
  startHint?: string | null;
  startLabel?: string;
}

export interface GameViewProps<TView, TAction> {
  view: TView;
  self: ViewerSelf;
  participants: ParticipantPublic[];
  timers: ActiveTimerPublic[];
  leaderboard: LeaderboardSnapshot | null;
  dispatch: (action: TAction) => void;
  serverNow: number;
  onOpenLeaderboard?: () => void;
}

export interface GameStageProps<TView> {
  view: TView;
  participants: ParticipantPublic[];
  timers: ActiveTimerPublic[];
  leaderboard: LeaderboardSnapshot | null;
  serverNow: number;
  roomCode: string;
  joinUrl: string;
}

export interface ClientGameModule<TConfig = unknown, TAction = unknown, TView = unknown> {
  manifest: GameManifest;
  defaultConfig: TConfig;
  SetupPanel: ComponentType<GameSetupProps<TConfig>>;
  PlayerView: ComponentType<GameViewProps<TView, TAction>>;
  ModeratorView?: ComponentType<GameViewProps<TView, TAction>>;
  StageView: ComponentType<GameStageProps<TView>>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyClientGameModule = ClientGameModule<any, any, any>;

export function defineClientGameModule<TConfig, TAction, TView>(
  mod: ClientGameModule<TConfig, TAction, TView>,
): ClientGameModule<TConfig, TAction, TView> {
  return mod;
}

export class ClientGameRegistry {
  private readonly modules = new Map<string, AnyClientGameModule>();

  register(mod: AnyClientGameModule): this {
    const gameId = mod.manifest.id;
    if (this.modules.has(gameId)) {
      throw new Error(`Client game module already registered for gameId "${gameId}"`);
    }
    this.modules.set(gameId, mod);
    return this;
  }

  get(gameId: string): AnyClientGameModule | undefined {
    return this.modules.get(gameId);
  }

  has(gameId: string): boolean {
    return this.modules.has(gameId);
  }

  list(): AnyClientGameModule[] {
    return [...this.modules.values()];
  }

  listManifests(): GameManifest[] {
    return this.list().map((mod) => mod.manifest);
  }
}

export { OperativeAvatarSvg, type OperativeAvatarSvgProps } from "./operativeAvatars.js";
export {
  SetupWizard,
  type SetupWizardProps,
  type SetupWizardStep,
} from "./setupWizard.js";
