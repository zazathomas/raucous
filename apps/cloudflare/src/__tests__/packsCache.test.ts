import type { ContentPackFull } from "@raucous/shared";
import { describe, expect, it } from "vitest";

import { GameCustomPackCache } from "../packs";

function fakePack(id: string, gameId = "taboo"): ContentPackFull {
  return {
    id,
    gameId,
    title: `Pack ${id}`,
    description: "",
    category: "Custom",
    isBuiltin: false,
    itemCount: 1,
    authorProfileId: null,
    authorName: null,
    createdAt: 1,
    updatedAt: 1,
    items: [{ id: `${id}-card`, word: "Jollof", forbidden: ["Party", "Rice", "Stew"] }],
  };
}

describe("Cloudflare custom pack cache (CF-PACK-CTX-01)", () => {
  it("loads a game's custom packs once and caches them for mid-game actions", async () => {
    let loads = 0;
    const pack = fakePack("custom-taboo");
    const cache = new GameCustomPackCache(async () => {
      loads += 1;
      return [pack];
    });

    const first = await cache.get("taboo");
    const second = await cache.get("taboo");
    expect(loads).toBe(1);
    expect(first).toEqual([pack]);
    expect(second).toBe(first);
  });

  it("lazily reloads from D1 when missing (after DO hibernation) and after invalidation", async () => {
    let loads = 0;
    const cache = new GameCustomPackCache(async () => {
      loads += 1;
      return [fakePack(`pack-${loads}`)];
    });

    const initial = await cache.get("taboo");
    expect(initial[0]?.id).toBe("pack-1");

    // Simulate hibernation dropping the in-memory cache.
    cache.clear();
    const reloaded = await cache.get("taboo");
    expect(reloaded[0]?.id).toBe("pack-2");

    // Ending a game invalidates its cached snapshot so the next game reloads fresh.
    cache.invalidate("taboo");
    const afterEnd = await cache.get("taboo");
    expect(afterEnd[0]?.id).toBe("pack-3");
    expect(loads).toBe(3);
  });

  it("replaces cached packs on game switch via setActive", async () => {
    let loads = 0;
    const cache = new GameCustomPackCache(async (gameId) => {
      loads += 1;
      return [fakePack(`pack-${gameId}`, gameId)];
    });

    const taboo = [fakePack("taboo-pack", "taboo")];
    cache.setActive("taboo", taboo);
    expect(await cache.get("taboo")).toBe(taboo);

    const trivia = [fakePack("trivia-pack", "trivia")];
    cache.setActive("trivia", trivia);
    expect(await cache.get("trivia")).toBe(trivia);
    // Previous game's cache was cleared; requesting it loads from the loader.
    const reloadedTaboo = await cache.get("taboo");
    expect(reloadedTaboo[0]?.id).toBe("pack-taboo");
    expect(loads).toBe(1);
  });

  it("does not cache a failed load", async () => {
    let attempts = 0;
    const cache = new GameCustomPackCache(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("D1 unavailable");
      return [fakePack("recovered")];
    });

    await expect(cache.get("taboo")).rejects.toThrow("D1 unavailable");
    const recovered = await cache.get("taboo");
    expect(recovered[0]?.id).toBe("recovered");
    expect(attempts).toBe(2);
  });
});
