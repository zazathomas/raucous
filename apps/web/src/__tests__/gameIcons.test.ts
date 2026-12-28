import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { Sparkles } from "lucide-react";
import { describe, expect, it } from "vitest";

import { GAME_ICON_COMPONENTS } from "../components/ui";
import { GAME_MANIFESTS } from "../lib/games";

const REPO_ROOT = resolve(import.meta.dirname, "../../../..");

function getLucideComponentName(component: unknown): string {
  if (typeof component === "function" || (typeof component === "object" && component !== null)) {
    const named = component as { displayName?: string; name?: string };
    if (named.displayName) return named.displayName;
    if (named.name) return named.name;
  }
  return "";
}

/**
 * Finds JSX `<Sparkles ...>` elements with a large hero/logo size (>= 24px)
 * in a game's StageView or PlayerView source. Small decorative sparkles
 * (e.g. 12-18px badges for "Unique +10" or "Psychic Synergy") are allowed,
 * while hero/intro game logo tiles must use the game's dedicated manifest icon.
 */
function findLargeSparklesUsages(source: string): string[] {
  const matches: string[] = [];
  const regex = /<Sparkles\b[^>]*\bsize=\{\s*(\d+)\s*\}[^>]*\/?>/g;
  for (const match of source.matchAll(regex)) {
    const size = Number(match[1]);
    if (Number.isFinite(size) && size >= 24) {
      matches.push(match[0]);
    }
  }
  return matches;
}

describe("game icon consistency", () => {
  it("maps every game manifest icon to a dedicated non-Sparkles icon in GameIcon", () => {
    const seenIcons = new Map<string, string>();

    for (const manifest of GAME_MANIFESTS) {
      expect(manifest.icon, `${manifest.id} must declare an icon key`).toBeTruthy();
      expect(
        manifest.icon.toLowerCase(),
        `${manifest.id} must not use "sparkles" as its dedicated game icon`,
      ).not.toBe("sparkles");

      const IconComp = GAME_ICON_COMPONENTS[manifest.icon];
      expect(
        IconComp,
        `GAME_ICON_COMPONENTS in apps/web/src/components/ui.tsx is missing mapping for "${manifest.icon}" (used by ${manifest.id})`,
      ).toBeDefined();
      expect(
        IconComp,
        `${manifest.id} icon "${manifest.icon}" must not resolve to Sparkles`,
      ).not.toBe(Sparkles);

      const previousOwner = seenIcons.get(manifest.icon);
      expect(
        previousOwner,
        `Duplicate manifest icon "${manifest.icon}" shared by ${previousOwner} and ${manifest.id}`,
      ).toBeUndefined();
      seenIcons.set(manifest.icon, manifest.id);
    }
  });

  it("renders each game's dedicated manifest icon in its StageView and avoids Sparkles hero logos", () => {
    for (const manifest of GAME_MANIFESTS) {
      const IconComp = GAME_ICON_COMPONENTS[manifest.icon];
      const expectedIconName = getLucideComponentName(IconComp);
      expect(
        expectedIconName,
        `Could not resolve lucide icon component name for ${manifest.id} ("${manifest.icon}")`,
      ).toBeTruthy();

      const gameClientDir = resolve(REPO_ROOT, "packages/games", manifest.id, "src/client");
      const stageSource = readFileSync(resolve(gameClientDir, "StageView.tsx"), "utf8");
      const playerSource = readFileSync(resolve(gameClientDir, "PlayerView.tsx"), "utf8");

      const canonicalUsageRegex = new RegExp(`<${expectedIconName}\\b`);
      expect(
        canonicalUsageRegex.test(stageSource),
        `packages/games/${manifest.id}/src/client/StageView.tsx must render its dedicated manifest icon <${expectedIconName} /> (for icon: "${manifest.icon}")`,
      ).toBe(true);

      expect(
        findLargeSparklesUsages(stageSource),
        `packages/games/${manifest.id}/src/client/StageView.tsx uses a large <Sparkles> hero icon instead of <${expectedIconName} />`,
      ).toEqual([]);

      expect(
        findLargeSparklesUsages(playerSource),
        `packages/games/${manifest.id}/src/client/PlayerView.tsx uses a large <Sparkles> hero icon instead of <${expectedIconName} />`,
      ).toEqual([]);
    }
  });
});
