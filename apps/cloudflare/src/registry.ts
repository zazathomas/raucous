import { banterServerModule, BANTER_BUILTIN_PACKS } from "@gaggle/game-banter/server";
import { charadesServerModule, CHARADES_BUILTIN_PACKS } from "@gaggle/game-charades/server";
import { debateServerModule, DEBATE_BUILTIN_PACKS } from "@gaggle/game-debate/server";
import { doordrinkServerModule, DOORDRINK_BUILTIN_PACKS } from "@gaggle/game-doordrink/server";
import { imposterServerModule, IMPOSTER_BUILTIN_PACKS } from "@gaggle/game-imposter/server";
import { nawhoServerModule, NAWHO_BUILTIN_PACKS } from "@gaggle/game-nawho/server";
import { npatServerModule, NPAT_BUILTIN_PACKS } from "@gaggle/game-npat/server";
import { ServerGameRegistry } from "@gaggle/game-sdk";
import { tabooServerModule, TABOO_BUILTIN_PACKS } from "@gaggle/game-taboo/server";
import { triviaServerModule, TRIVIA_BUILTIN_PACKS } from "@gaggle/game-trivia/server";
import { wavelengthServerModule, WAVELENGTH_BUILTIN_PACKS } from "@gaggle/game-wavelength/server";
import type { ContentPackFull } from "@gaggle/shared";

let cachedRegistry: ServerGameRegistry | null = null;

export function getServerRegistry(): ServerGameRegistry {
  if (!cachedRegistry) {
    cachedRegistry = new ServerGameRegistry()
      .register(triviaServerModule)
      .register(charadesServerModule)
      .register(imposterServerModule)
      .register(debateServerModule)
      .register(npatServerModule)
      .register(tabooServerModule)
      .register(nawhoServerModule)
      .register(banterServerModule)
      .register(doordrinkServerModule)
      .register(wavelengthServerModule);
  }
  return cachedRegistry;
}

export const DEFAULT_BUILTIN_PACKS: ContentPackFull[] = [
  ...TRIVIA_BUILTIN_PACKS,
  ...CHARADES_BUILTIN_PACKS,
  ...IMPOSTER_BUILTIN_PACKS,
  ...DEBATE_BUILTIN_PACKS,
  ...NPAT_BUILTIN_PACKS,
  ...TABOO_BUILTIN_PACKS,
  ...NAWHO_BUILTIN_PACKS,
  ...BANTER_BUILTIN_PACKS,
  ...DOORDRINK_BUILTIN_PACKS,
  ...WAVELENGTH_BUILTIN_PACKS,
];

export const BUILTIN_PACKS_BY_ID: ReadonlyMap<string, ContentPackFull> = new Map(
  DEFAULT_BUILTIN_PACKS.map((p) => [p.id, p]),
);
