import { banterServerModule, BANTER_BUILTIN_PACKS } from "@raucous/game-banter/server";
import { charadesServerModule, CHARADES_BUILTIN_PACKS } from "@raucous/game-charades/server";
import { debateServerModule, DEBATE_BUILTIN_PACKS } from "@raucous/game-debate/server";
import { doodleDriftServerModule, DOODLEDRIFT_BUILTIN_PACKS } from "@raucous/game-doodledrift/server";
import { doordrinkServerModule, DOORDRINK_BUILTIN_PACKS } from "@raucous/game-doordrink/server";
import { imposterServerModule, IMPOSTER_BUILTIN_PACKS } from "@raucous/game-imposter/server";
import { lastpeekServerModule, LASTPEEK_BUILTIN_PACKS } from "@raucous/game-lastpeek/server";
import { nawhoServerModule, NAWHO_BUILTIN_PACKS } from "@raucous/game-nawho/server";
import { npatServerModule, NPAT_BUILTIN_PACKS } from "@raucous/game-npat/server";
import { riddlesServerModule, RIDDLES_BUILTIN_PACKS } from "@raucous/game-riddles/server";
import { ServerGameRegistry } from "@raucous/game-sdk";
import { tabooServerModule, TABOO_BUILTIN_PACKS } from "@raucous/game-taboo/server";
import { triviaServerModule, TRIVIA_BUILTIN_PACKS } from "@raucous/game-trivia/server";
import { wavelengthServerModule, WAVELENGTH_BUILTIN_PACKS } from "@raucous/game-wavelength/server";
import { wordshakeServerModule, WORDSHAKE_BUILTIN_PACKS } from "@raucous/game-wordshake/server";
import type { ContentPackFull } from "@raucous/shared";

/**
 * Registers all built-in Raucous game modules.
 * Adding a new game module later is a single `.register(...)` call here
 * (plus its matching client registration in `apps/web/src/lib/games.ts`).
 */
export function createDefaultServerRegistry(): ServerGameRegistry {
  return new ServerGameRegistry()
    .register(triviaServerModule)
    .register(charadesServerModule)
    .register(imposterServerModule)
    .register(debateServerModule)
    .register(npatServerModule)
    .register(tabooServerModule)
    .register(nawhoServerModule)
    .register(banterServerModule)
    .register(doordrinkServerModule)
    .register(wavelengthServerModule)
    .register(wordshakeServerModule)
    .register(riddlesServerModule)
    .register(lastpeekServerModule)
    .register(doodleDriftServerModule);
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
  ...WORDSHAKE_BUILTIN_PACKS,
  ...RIDDLES_BUILTIN_PACKS,
  ...LASTPEEK_BUILTIN_PACKS,
  ...DOODLEDRIFT_BUILTIN_PACKS,
];
