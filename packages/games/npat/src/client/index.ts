import { defineClientGameModule } from "@raucous/game-sdk";

import type { NpatAction, NpatConfig, NpatView } from "../shared/index.js";
import { DEFAULT_NPAT_CONFIG, NPAT_MANIFEST } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const npatClientModule = defineClientGameModule<NpatConfig, NpatAction, NpatView>({
  manifest: NPAT_MANIFEST,
  defaultConfig: DEFAULT_NPAT_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
