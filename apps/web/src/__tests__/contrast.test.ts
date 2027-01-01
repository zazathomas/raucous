import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { REACTION_DEFS, REACTION_KINDS } from "../components/Reactions";

const WEB_SRC = resolve(import.meta.dirname, "..");

function readSource(relativePath: string): string {
  return readFileSync(resolve(WEB_SRC, relativePath), "utf8");
}

function srgbChannel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) throw new Error(`Unsupported hex color: ${hex}`);
  const int = Number.parseInt(match[1], 16);
  const r = (int >> 16) & 0xff;
  const g = (int >> 8) & 0xff;
  const b = int & 0xff;
  return 0.2126 * srgbChannel(r) + 0.7152 * srgbChannel(g) + 0.0722 * srgbChannel(b);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Composite a hex foreground at `alpha` over an opaque hex background. */
function blendOver(fgHex: string, bgHex: string, alpha: number): string {
  const fg = Number.parseInt(fgHex.slice(1), 16);
  const bg = Number.parseInt(bgHex.slice(1), 16);
  const channel = (shift: number) => {
    const f = (fg >> shift) & 0xff;
    const b = (bg >> shift) & 0xff;
    return Math.round(alpha * f + (1 - alpha) * b);
  };
  return `#${[channel(16), channel(8), channel(0)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

describe("stage reaction contrast", () => {
  it("gives every reaction a stage accent that clears AA on the dark stage felt", () => {
    for (const kind of REACTION_KINDS) {
      const def = REACTION_DEFS[kind];
      expect(def.stageAccent, kind).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(contrast(def.stageAccent, "#1C1714"), `${kind} on felt`).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(def.stageAccent, "#1B1714"),
        `${kind} on felt card`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the CROWD HYPE pill legible with cream text", () => {
    const source = readSource("components/Reactions.tsx");
    expect(source).toContain('backgroundColor: "#B23A2A"');
    expect(source).not.toContain('backgroundColor: "#E05A47"');
    expect(contrast("#FAF6EF", "#B23A2A")).toBeGreaterThanOrEqual(5.2);
  });
});

describe("theme contrast tokens", () => {
  const css = readSource("index.css");

  it("brightens ochre stage labels on the Clubhouse felt", () => {
    expect(css).toContain('html[data-theme="clubhouse"] .bg-stage-felt .text-ochre');
    expect(contrast("#E7B44E", "#1C1714")).toBeGreaterThanOrEqual(8);
    expect(contrast("#E7B44E", "#26201C")).toBeGreaterThanOrEqual(8);
  });

  it("darkens Riso sage so sage-on-cardAlt and delta pills clear AA", () => {
    expect(css).toContain("--color-sage: #156926;");
    expect(css).toContain("--g-sage: #156926;");
    expect(css).not.toContain("#1D7A2E");
    expect(contrast("#156926", "#EFE8D6")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#156926", "#E5FAD0")).toBeGreaterThanOrEqual(4.5);
  });

  it("houses .g-card and .g-stage-card in the components layer so utilities win", () => {
    const componentsLayer = css.slice(css.indexOf("@layer components"));
    expect(componentsLayer).toContain(".g-card {");
    expect(componentsLayer).toContain(".g-stage-card {");
  });

  it("uses deep Riso plum for plum-soft pills and plum text", () => {
    expect(css).toMatch(
      /html\[data-theme="riso"\] \.bg-plum-soft,\s*html\[data-theme="riso"\] \.text-plum \{\s*color: #9B1662;/,
    );
    expect(contrast("#9B1662", "#FCE0F1")).toBeGreaterThanOrEqual(6.3);
    expect(contrast("#9B1662", "#FFFFFF")).toBeGreaterThanOrEqual(7.8);
  });

  it("darkens Clubhouse terracotta text on light surfaces and keeps stage felt bright", () => {
    expect(css).toMatch(
      /html\[data-theme="clubhouse"\] \.text-terracotta \{\s*color: #A83B20;/,
    );
    expect(css).toMatch(
      /html\[data-theme="clubhouse"\] \.bg-stage-felt \.text-terracotta \{\s*color: #F5A38C;/,
    );
    const soft70OnCard = blendOver("#FCE9E3", "#FFFFFF", 0.7);
    expect(contrast("#A83B20", soft70OnCard)).toBeGreaterThanOrEqual(5.5);
    expect(contrast("#A83B20", "#FCE9E3")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#A83B20", "#FFFFFF")).toBeGreaterThanOrEqual(6);
    expect(contrast("#F5A38C", "#1C1714")).toBeGreaterThanOrEqual(8);
    expect(contrast("#F5A38C", "#26201C")).toBeGreaterThanOrEqual(8);
  });
});

describe("high-contrast surface fixes", () => {
  it("uses a legible TvPage placeholder color", () => {
    const source = readSource("pages/TvPage.tsx");
    expect(source).not.toContain("placeholder:text-[#FAF6EF]/25");
    expect(source).toContain("placeholder:text-[#B8AB9C]");
  });

  it("darkens the StagePage retry button so white text clears AA", () => {
    const source = readSource("pages/StagePage.tsx");
    expect(source).toContain("bg-[#B23C22]");
    expect(source).not.toContain("bg-[#DF5435]");
    expect(contrast("#FFFFFF", "#B23C22")).toBeGreaterThanOrEqual(5);
  });

  it("uses bright ink for dark-mode leaderboard accents", () => {
    const source = readSource("components/LeaderboardSheet.tsx");
    expect(source).toContain('dark ? "text-[#F5A38C]" : "text-terracotta"');
    expect(contrast("#F5A38C", "#26201C")).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the danger button text legible on terracotta-soft in both themes", () => {
    const source = readSource("components/ui.tsx");
    expect(source).toContain("text-[#A83B20]");
    expect(source).not.toContain("text-[#B8431F]");
    expect(contrast("#A83B20", "#FCE9E3")).toBeGreaterThanOrEqual(5.2);
    expect(contrast("#A83B20", "#FFE3D9")).toBeGreaterThanOrEqual(5.2);
  });

  it("keeps the victory pedestal label and rescue-banner helper at full opacity", () => {
    const ceremony = readSource("components/VictoryCeremony.tsx");
    expect(ceremony).not.toContain("uppercase tracking-[0.14em] opacity-90");
    const roomPage = readSource("pages/RoomPage.tsx");
    expect(roomPage).not.toContain("text-[11px] font-medium leading-snug opacity-80");
  });

  it("keeps toast dismiss buttons free of role=status and labelled", () => {
    const source = readSource("components/ui.tsx");
    expect(source).not.toContain('role="status"\n            onClick={() => onDismiss(toast.id)}');
    expect(source).toContain("aria-label={`Dismiss notification: ${toast.message}`}");
  });
});
