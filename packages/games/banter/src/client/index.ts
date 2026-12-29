import { defineClientGameModule } from "@raucous/game-sdk";

import type { BanterAction, BanterConfig, BanterView } from "../shared/index.js";
import { BANTER_MANIFEST, DEFAULT_BANTER_CONFIG } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const banterClientModule = defineClientGameModule<BanterConfig, BanterAction, BanterView>({
  manifest: BANTER_MANIFEST,
  defaultConfig: DEFAULT_BANTER_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
