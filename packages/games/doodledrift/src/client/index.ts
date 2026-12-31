import { defineClientGameModule } from "@raucous/game-sdk";

import type {
  DoodleDriftAction,
  DoodleDriftConfig,
  DoodleDriftView,
} from "../shared/index.js";
import { DOODLEDRIFT_DEFAULT_CONFIG, DOODLEDRIFT_MANIFEST } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const doodleDriftClientModule = defineClientGameModule<
  DoodleDriftConfig,
  DoodleDriftAction,
  DoodleDriftView
>({
  manifest: DOODLEDRIFT_MANIFEST,
  defaultConfig: DOODLEDRIFT_DEFAULT_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
export { ensureDoodleDriftTheme } from "./theme.js";
export * from "../shared/index.js";
