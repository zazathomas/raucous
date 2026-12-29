import { defineClientGameModule } from "@raucous/game-sdk";

import type { NaWhoAction, NaWhoConfig, NaWhoView } from "../shared/index.js";
import { DEFAULT_NAWHO_CONFIG, NAWHO_MANIFEST } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const nawhoClientModule = defineClientGameModule<
  NaWhoConfig,
  NaWhoAction,
  NaWhoView
>({
  manifest: NAWHO_MANIFEST,
  defaultConfig: DEFAULT_NAWHO_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
