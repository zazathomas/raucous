import { defineClientGameModule } from "@raucous/game-sdk";

import type { DebateAction, DebateConfig, DebateView } from "../shared/index.js";
import { DEBATE_MANIFEST, DEFAULT_DEBATE_CONFIG } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const debateClientModule = defineClientGameModule<
  DebateConfig,
  DebateAction,
  DebateView
>({
  manifest: DEBATE_MANIFEST,
  defaultConfig: DEFAULT_DEBATE_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
