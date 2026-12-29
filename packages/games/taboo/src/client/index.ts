import { defineClientGameModule } from "@raucous/game-sdk";

import type { TabooAction, TabooConfig, TabooView } from "../shared/index.js";
import { DEFAULT_TABOO_CONFIG, TABOO_MANIFEST } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const tabooClientModule = defineClientGameModule<TabooConfig, TabooAction, TabooView>({
  manifest: TABOO_MANIFEST,
  defaultConfig: DEFAULT_TABOO_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
