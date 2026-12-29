import { defineClientGameModule } from "@raucous/game-sdk";

import type { DoOrDrinkAction, DoOrDrinkConfig, DoOrDrinkView } from "../shared/index.js";
import { DEFAULT_DOORDRINK_CONFIG, DOORDRINK_MANIFEST } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const doordrinkClientModule = defineClientGameModule<
  DoOrDrinkConfig,
  DoOrDrinkAction,
  DoOrDrinkView
>({
  manifest: DOORDRINK_MANIFEST,
  defaultConfig: DEFAULT_DOORDRINK_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
