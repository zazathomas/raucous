import { defineClientGameModule } from "@raucous/game-sdk";

import type { LastPeekAction, LastPeekConfig, LastPeekView } from "../shared/index.js";
import { LASTPEEK_DEFAULT_CONFIG, LASTPEEK_MANIFEST } from "../shared/index.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const lastpeekClientModule = defineClientGameModule<
  LastPeekConfig,
  LastPeekAction,
  LastPeekView
>({
  manifest: LASTPEEK_MANIFEST,
  defaultConfig: LASTPEEK_DEFAULT_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
export { ensureLastPeekTheme } from "./theme.js";
export * from "../shared/index.js";
