import { defineClientGameModule } from "@raucous/game-sdk";

import type { WavelengthAction, WavelengthConfig, WavelengthView } from "../shared/index.js";
import { DEFAULT_WAVELENGTH_CONFIG, WAVELENGTH_MANIFEST } from "../shared/index.js";
import { DialSvg } from "./DialSvg.js";
import { ModeratorView } from "./ModeratorView.js";
import { PlayerView } from "./PlayerView.js";
import { SetupPanel } from "./SetupPanel.js";
import { StageView } from "./StageView.js";

export const wavelengthClientModule = defineClientGameModule<
  WavelengthConfig,
  WavelengthAction,
  WavelengthView
>({
  manifest: WAVELENGTH_MANIFEST,
  defaultConfig: DEFAULT_WAVELENGTH_CONFIG,
  SetupPanel,
  PlayerView,
  ModeratorView,
  StageView,
});

export { DialSvg, ModeratorView, PlayerView, SetupPanel, StageView };
