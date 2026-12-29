import { defineClientGameModule } from "@raucous/game-sdk";

import type { CharadesAction, CharadesConfig, CharadesView } from "../shared/index.js";
import { CHARADES_MANIFEST, DEFAULT_CHARADES_CONFIG } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const charadesClientModule = defineClientGameModule<
  CharadesConfig,
  CharadesAction,
  CharadesView
>({
  manifest: CHARADES_MANIFEST,
  defaultConfig: DEFAULT_CHARADES_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
