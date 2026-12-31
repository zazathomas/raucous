import { BANTER_MANIFEST } from "@raucous/game-banter/shared";
import { CHARADES_MANIFEST } from "@raucous/game-charades/shared";
import { DEBATE_MANIFEST } from "@raucous/game-debate/shared";
import { DOODLEDRIFT_MANIFEST } from "@raucous/game-doodledrift/shared";
import { DOORDRINK_MANIFEST } from "@raucous/game-doordrink/shared";
import { IMPOSTER_MANIFEST } from "@raucous/game-imposter/shared";
import { LASTPEEK_MANIFEST } from "@raucous/game-lastpeek/shared";
import { NAWHO_MANIFEST } from "@raucous/game-nawho/shared";
import { NPAT_MANIFEST } from "@raucous/game-npat/shared";
import { RIDDLES_MANIFEST } from "@raucous/game-riddles/shared";
import type { AnyClientGameModule } from "@raucous/game-sdk";
import { TABOO_MANIFEST } from "@raucous/game-taboo/shared";
import { TRIVIA_MANIFEST } from "@raucous/game-trivia/shared";
import { WAVELENGTH_MANIFEST } from "@raucous/game-wavelength/shared";
import { WORDSHAKE_MANIFEST } from "@raucous/game-wordshake/shared";
import type { GameManifest } from "@raucous/shared";
import { useEffect, useState } from "react";

/**
 * Lightweight manifest list imported from each game's `/shared` entry point
 * (zero React/UI bundle cost on the Landing, Join, or TV launcher routes).
 */
export const GAME_MANIFESTS: readonly GameManifest[] = [
  TRIVIA_MANIFEST,
  CHARADES_MANIFEST,
  IMPOSTER_MANIFEST,
  DEBATE_MANIFEST,
  NPAT_MANIFEST,
  TABOO_MANIFEST,
  NAWHO_MANIFEST,
  BANTER_MANIFEST,
  DOORDRINK_MANIFEST,
  WAVELENGTH_MANIFEST,
  WORDSHAKE_MANIFEST,
  RIDDLES_MANIFEST,
  LASTPEEK_MANIFEST,
  DOODLEDRIFT_MANIFEST,
];

const MANIFEST_BY_ID = new Map<string, GameManifest>(
  GAME_MANIFESTS.map((manifest) => [manifest.id, manifest]),
);

export function getGameManifest(gameId: string | null | undefined): GameManifest | undefined {
  if (!gameId) return undefined;
  return MANIFEST_BY_ID.get(gameId);
}

/**
 * Effective lobby / rules copy for a game given its current config.
 *
 * Do or Drink's Zero-Alcohol Mode swaps in clean, alcohol-free copy everywhere
 * the manifest tagline, description or rules are surfaced outside the game UI.
 */
export const DOORDRINK_ZERO_ALCOHOL_COPY = {
  tagline: "Do the dare, tell the truth, or take the pass penalty!",
  description:
    "High-energy party deck mixing Solo Hot-Seat dares and Table-Wide Take-a-Pass-Penalty-If cards. Zero-Alcohol Mode is active — same dares, clean wording, clear heads.",
  rules: [
    "Draw a card: do the dare, tell the truth, or take a pass penalty.",
    "Solo Hot-Seat dares earn 100 pts (150 on 2+ penalty cards); Table-Wide Safe answers earn 50 pts.",
    "Refuse a card to take the pass penalty instead — crown the Bravest at the Table!",
  ],
} as const;

function isZeroAlcoholConfig(gameConfig: unknown): boolean {
  if (!gameConfig || typeof gameConfig !== "object") return false;
  const cfg = gameConfig as { zeroAlcoholMode?: unknown; nonAlcoholMode?: unknown };
  return Boolean(cfg.zeroAlcoholMode ?? cfg.nonAlcoholMode);
}

export function getEffectiveManifestCopy(
  manifest: GameManifest,
  gameConfig: unknown,
): Pick<GameManifest, "tagline" | "description" | "rules"> {
  if (manifest.id === "doordrink" && isZeroAlcoholConfig(gameConfig)) {
    return {
      tagline: DOORDRINK_ZERO_ALCOHOL_COPY.tagline,
      description: DOORDRINK_ZERO_ALCOHOL_COPY.description,
      rules: [...DOORDRINK_ZERO_ALCOHOL_COPY.rules],
    };
  }
  return {
    tagline: manifest.tagline,
    description: manifest.description,
    rules: manifest.rules ?? [],
  };
}

type ModuleLoader = () => Promise<AnyClientGameModule>;

const MODULE_LOADERS: Record<string, ModuleLoader> = {
  trivia: () => import("@raucous/game-trivia/client").then((m) => m.triviaClientModule),
  charades: () => import("@raucous/game-charades/client").then((m) => m.charadesClientModule),
  imposter: () => import("@raucous/game-imposter/client").then((m) => m.imposterClientModule),
  debate: () => import("@raucous/game-debate/client").then((m) => m.debateClientModule),
  npat: () => import("@raucous/game-npat/client").then((m) => m.npatClientModule),
  taboo: () => import("@raucous/game-taboo/client").then((m) => m.tabooClientModule),
  nawho: () => import("@raucous/game-nawho/client").then((m) => m.nawhoClientModule),
  banter: () => import("@raucous/game-banter/client").then((m) => m.banterClientModule),
  doordrink: () => import("@raucous/game-doordrink/client").then((m) => m.doordrinkClientModule),
  wavelength: () => import("@raucous/game-wavelength/client").then((m) => m.wavelengthClientModule),
  wordshake: () => import("@raucous/game-wordshake/client").then((m) => m.wordshakeClientModule),
  riddles: () => import("@raucous/game-riddles/client").then((m) => m.riddlesClientModule),
  lastpeek: () => import("@raucous/game-lastpeek/client").then((m) => m.lastpeekClientModule),
  doodledrift: () =>
    import("@raucous/game-doodledrift/client").then((m) => m.doodleDriftClientModule),
};

const loadedCache = new Map<string, AnyClientGameModule>();
const inflightCache = new Map<string, Promise<AnyClientGameModule | null>>();

export function getLoadedClientGameModule(
  gameId: string | null | undefined,
): AnyClientGameModule | undefined {
  if (!gameId) return undefined;
  return loadedCache.get(gameId);
}

export async function loadClientGameModule(
  gameId: string,
): Promise<AnyClientGameModule | null> {
  const cached = loadedCache.get(gameId);
  if (cached) return cached;

  const inflight = inflightCache.get(gameId);
  if (inflight) return inflight;

  const loader = MODULE_LOADERS[gameId];
  if (!loader) return null;

  const promise = loader()
    .then((mod) => {
      loadedCache.set(gameId, mod);
      inflightCache.delete(gameId);
      return mod;
    })
    .catch((err) => {
      inflightCache.delete(gameId);
      throw err;
    });

  inflightCache.set(gameId, promise);
  return promise;
}

export function useClientGameModule(gameId: string | null | undefined): {
  module: AnyClientGameModule | undefined;
  loading: boolean;
  error: string | null;
} {
  const [state, setState] = useState<{
    gameId: string | null;
    module: AnyClientGameModule | undefined;
    loading: boolean;
    error: string | null;
  }>(() => {
    const cached = getLoadedClientGameModule(gameId);
    return {
      gameId: gameId ?? null,
      module: cached,
      loading: Boolean(gameId && !cached),
      error: null,
    };
  });

  useEffect(() => {
    if (!gameId) {
      setState({ gameId: null, module: undefined, loading: false, error: null });
      return;
    }

    const cached = loadedCache.get(gameId);
    if (cached) {
      setState({ gameId, module: cached, loading: false, error: null });
      return;
    }

    let cancelled = false;
    setState({ gameId, module: undefined, loading: true, error: null });

    loadClientGameModule(gameId)
      .then((mod) => {
        if (cancelled) return;
        setState({
          gameId,
          module: mod ?? undefined,
          loading: false,
          error: mod ? null : `Unknown game module "${gameId}".`,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "Failed to load game module.";
        setState({ gameId, module: undefined, loading: false, error: msg });
      });

    return () => {
      cancelled = true;
    };
  }, [gameId]);

  if (!gameId) {
    return { module: undefined, loading: false, error: null };
  }
  const immediateCached = loadedCache.get(gameId);
  if (immediateCached) {
    return { module: immediateCached, loading: false, error: null };
  }
  if (state.gameId !== gameId) {
    return { module: undefined, loading: true, error: null };
  }
  return { module: state.module, loading: state.loading, error: state.error };
}
