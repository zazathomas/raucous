import { defineClientGameModule } from "@raucous/game-sdk";

import type { ImposterAction, ImposterConfig, ImposterView } from "../shared/index.js";
import { DEFAULT_IMPOSTER_CONFIG, IMPOSTER_MANIFEST } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const imposterClientModule = defineClientGameModule<
  ImposterConfig,
  ImposterAction,
  ImposterView
>({
  manifest: IMPOSTER_MANIFEST,
  defaultConfig: DEFAULT_IMPOSTER_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
