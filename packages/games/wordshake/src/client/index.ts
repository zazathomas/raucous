import { defineClientGameModule } from "@raucous/game-sdk";

import type { WordShakeAction, WordShakeConfig, WordShakeView } from "../shared/index.js";
import { DEFAULT_WORDSHAKE_CONFIG, WORDSHAKE_MANIFEST } from "../shared/index.js";
import { WordShakeModeratorView } from "./ModeratorView.js";
import { WordShakePlayerView } from "./PlayerView.js";
import { WordShakeSetupPanel } from "./SetupPanel.js";
import { WordShakeStageView } from "./StageView.js";

export const wordshakeClientModule = defineClientGameModule<
  WordShakeConfig,
  WordShakeAction,
  WordShakeView
>({
  manifest: WORDSHAKE_MANIFEST,
  defaultConfig: DEFAULT_WORDSHAKE_CONFIG,
  SetupPanel: WordShakeSetupPanel,
  PlayerView: WordShakePlayerView,
  ModeratorView: WordShakeModeratorView,
  StageView: WordShakeStageView,
});

export {
  WordShakeModeratorView,
  WordShakePlayerView,
  WordShakeSetupPanel,
  WordShakeStageView,
};
export { ensureWordShakeTheme } from "./theme.js";
export * from "../shared/index.js";
