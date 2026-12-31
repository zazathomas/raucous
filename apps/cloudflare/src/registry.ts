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
      .register(wavelengthServerModule)
      .register(wordshakeServerModule)
      .register(riddlesServerModule)
      .register(lastpeekServerModule)
      .register(doodleDriftServerModule);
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
  ...WORDSHAKE_BUILTIN_PACKS,
  ...RIDDLES_BUILTIN_PACKS,
  ...LASTPEEK_BUILTIN_PACKS,
  ...DOODLEDRIFT_BUILTIN_PACKS,
];

export const BUILTIN_PACKS_BY_ID: ReadonlyMap<string, ContentPackFull> = new Map(
  DEFAULT_BUILTIN_PACKS.map((p) => [p.id, p]),
);
