import { defineClientGameModule } from "@raucous/game-sdk";

import type {
  RiddlesAction,
  RiddlesConfig,
  RiddlesPlayerView as RiddlesPlayerViewState,
} from "../shared/index.js";
import { RIDDLES_DEFAULT_CONFIG, RIDDLES_MANIFEST } from "../shared/index.js";
import { JokerIcon } from "./JokerIcon.js";
import { RiddlesModeratorView } from "./ModeratorView.js";
import { RiddlesPlayerView } from "./PlayerView.js";
import { RiddlesSetupPanel } from "./SetupPanel.js";
import { RiddlesStageView } from "./StageView.js";

export const riddlesClientModule = defineClientGameModule<
  RiddlesConfig,
  RiddlesAction,
  RiddlesPlayerViewState
>({
  manifest: RIDDLES_MANIFEST,
  defaultConfig: RIDDLES_DEFAULT_CONFIG,
  SetupPanel: RiddlesSetupPanel,
  PlayerView: RiddlesPlayerView,
  ModeratorView: RiddlesModeratorView,
  StageView: RiddlesStageView,
});

export {
  JokerIcon,
  RiddlesModeratorView,
  RiddlesPlayerView,
  RiddlesSetupPanel,
  RiddlesStageView,
};
export type { JokerIconProps } from "./JokerIcon.js";
export { ensureRiddlesStyles } from "./theme.js";
export * from "../shared/index.js";
