import { defineClientGameModule } from "@raucous/game-sdk";

import {
  DEFAULT_TRIVIA_CONFIG,
  TRIVIA_MANIFEST,
  type TriviaAction,
  type TriviaConfig,
  type TriviaView,
} from "../shared";
import { ModeratorView } from "./ModeratorView";
import { PlayerView } from "./PlayerView";
import { SetupPanel } from "./SetupPanel";
import { StageView } from "./StageView";

export const triviaClientModule = defineClientGameModule<
  TriviaConfig,
  TriviaAction,
  TriviaView
>({
  manifest: TRIVIA_MANIFEST,
  defaultConfig: DEFAULT_TRIVIA_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { ModeratorView, PlayerView, SetupPanel, StageView };
export {
  AvatarBadge,
  Keyframes,
  Pill,
  SectionCard,
  STAGE,
  ThumbButton,
  TimerBar,
  WARM,
  answerPalette,
  findQuestionTimer,
  formatSeconds,
  remainingMsFor,
  useServerNow,
} from "./ui";
