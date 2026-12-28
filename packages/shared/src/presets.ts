import { z } from "zod";

/**
 * Warm tabletop palette used for participant avatars, team accents and badges.
 * Every swatch ships the solid brand color, a soft tint for surfaces, and the
 * foreground color that reads well on top of `hex`.
 */

export const AVATAR_COLOR_IDS = [
  "terracotta",
  "sage",
  "ochre",
  "cobalt",
  "plum",
  "pine",
  "rust",
  "indigo",
] as const;

export type AvatarColorId = (typeof AVATAR_COLOR_IDS)[number];

export interface AvatarColor {
  readonly id: AvatarColorId;
  readonly label: string;
  readonly hex: string;
  readonly softHex: string;
  readonly textHex: string;
}

export const AVATAR_COLORS = [
  { id: "terracotta", label: "Terracotta", hex: "#E05A3A", softHex: "#FBE8E2", textHex: "#FFFFFF" },
  { id: "sage", label: "Sage", hex: "#2D7A5E", softHex: "#E2F2EC", textHex: "#FFFFFF" },
  { id: "ochre", label: "Ochre", hex: "#D99B26", softHex: "#FBF2DD", textHex: "#1F1A17" },
  { id: "cobalt", label: "Cobalt", hex: "#2F5DA8", softHex: "#E3ECF8", textHex: "#FFFFFF" },
  { id: "plum", label: "Plum", hex: "#8A3B6B", softHex: "#F4E4EE", textHex: "#FFFFFF" },
  { id: "pine", label: "Pine", hex: "#1E5B53", softHex: "#E0EFED", textHex: "#FFFFFF" },
  { id: "rust", label: "Rust", hex: "#B5442A", softHex: "#F8E5E0", textHex: "#FFFFFF" },
  { id: "indigo", label: "Indigo", hex: "#49468E", softHex: "#E8E7F6", textHex: "#FFFFFF" },
] as const satisfies readonly AvatarColor[];

export const AvatarColorSchema = z.enum(AVATAR_COLOR_IDS);

export const DEFAULT_AVATAR_COLOR_ID: AvatarColorId = "terracotta";

const DEFAULT_AVATAR_COLOR: AvatarColor = AVATAR_COLORS[0];

const AVATAR_COLOR_BY_ID: ReadonlyMap<string, AvatarColor> = new Map(
  AVATAR_COLORS.map((color): [string, AvatarColor] => [color.id, color]),
);

/** Look up a swatch by id, falling back to terracotta for unknown values. */
export function getAvatarColor(id: string | null | undefined): AvatarColor {
  if (id === null || id === undefined) {
    return DEFAULT_AVATAR_COLOR;
  }
  return AVATAR_COLOR_BY_ID.get(id) ?? DEFAULT_AVATAR_COLOR;
}

/**
 * Curated KND-inspired Treehouse Operative avatars (16 total: 4 dark skin,
 * 4 warm brown, 2 Hispanic, 6 light skin — 8 with glasses/shades & 8 without).
 * Retired classic icon ids from older sessions/Club Profiles are mapped cleanly
 * onto Operatives for seamless backward compatibility.
 */

export const OPERATIVE_AVATAR_ICON_IDS = [
  "op_shade",
  "op_spark",
  "op_drift",
  "op_bass",
  "op_gizmo",
  "op_cozy",
  "op_nova",
  "op_chill",
  "op_rico",
  "op_luna",
  "op_brain",
  "op_blitz",
  "op_zest",
  "op_scout",
  "op_pip",
  "op_ace",
] as const;

export const AVATAR_ICON_IDS = OPERATIVE_AVATAR_ICON_IDS;

export type OperativeAvatarIconId = (typeof OPERATIVE_AVATAR_ICON_IDS)[number];
export type AvatarIconId = (typeof AVATAR_ICON_IDS)[number];

export const LEGACY_CLASSIC_AVATAR_ICON_IDS = [
  "fox",
  "owl",
  "crown",
  "dice",
  "compass",
  "star",
  "flame",
  "coffee",
  "music",
  "rocket",
  "ghost",
  "anchor",
] as const;

export type LegacyClassicAvatarIconId = (typeof LEGACY_CLASSIC_AVATAR_ICON_IDS)[number];

/** Deterministic migration for saved profiles/sessions still holding a retired classic icon id. */
export const LEGACY_AVATAR_ICON_MAP: Readonly<Record<LegacyClassicAvatarIconId, AvatarIconId>> = {
  fox: "op_shade",
  owl: "op_spark",
  crown: "op_rico",
  dice: "op_drift",
  compass: "op_scout",
  star: "op_nova",
  flame: "op_blitz",
  coffee: "op_cozy",
  music: "op_bass",
  rocket: "op_gizmo",
  ghost: "op_chill",
  anchor: "op_luna",
};

export type OperativeSkinTone = "dark" | "medium" | "hispanic" | "light";

export interface AvatarIcon {
  readonly id: AvatarIconId;
  readonly label: string;
  readonly emoji: string;
  readonly skinTone: OperativeSkinTone;
  readonly hasGlasses: boolean;
  readonly tagline: string;
}

export const AVATAR_ICON_LIST = [
  {
    id: "op_shade",
    label: "Agent Shade",
    emoji: "🕶️",
    skinTone: "dark",
    hasGlasses: true,
    tagline: "Wrap Shades · Squad Leader",
  },
  {
    id: "op_spark",
    label: "Agent Spark",
    emoji: "👓",
    skinTone: "dark",
    hasGlasses: true,
    tagline: "Round Specs · Twin Puffs",
  },
  {
    id: "op_drift",
    label: "Agent Drift",
    emoji: "🧢",
    skinTone: "dark",
    hasGlasses: false,
    tagline: "Backwards Cap · Wildcard",
  },
  {
    id: "op_bass",
    label: "Agent Bass",
    emoji: "🎧",
    skinTone: "dark",
    hasGlasses: false,
    tagline: "Locs & Headphones · Hype DJ",
  },
  {
    id: "op_gizmo",
    label: "Agent Gizmo",
    emoji: "🥽",
    skinTone: "medium",
    hasGlasses: true,
    tagline: "Flight Goggles · Pilot",
  },
  {
    id: "op_cozy",
    label: "Agent Cozy",
    emoji: "🧥",
    skinTone: "medium",
    hasGlasses: false,
    tagline: "Oversized Hoodie · Wildcard",
  },
  {
    id: "op_nova",
    label: "Agent Nova",
    emoji: "⚡",
    skinTone: "medium",
    hasGlasses: true,
    tagline: "Cyber Visor · Speedster",
  },
  {
    id: "op_chill",
    label: "Agent Chill",
    emoji: "🧶",
    skinTone: "medium",
    hasGlasses: false,
    tagline: "Striped Beanie · Prankster",
  },
  {
    id: "op_rico",
    label: "Agent Rico",
    emoji: "🕶️",
    skinTone: "hispanic",
    hasGlasses: true,
    tagline: "Gold Aviators · Showstopper",
  },
  {
    id: "op_luna",
    label: "Agent Luna",
    emoji: "🌺",
    skinTone: "hispanic",
    hasGlasses: false,
    tagline: "Bandana & Hoops · Trailblazer",
  },
  {
    id: "op_brain",
    label: "Agent Brain",
    emoji: "🤓",
    skinTone: "light",
    hasGlasses: true,
    tagline: "Square Specs · Mastermind",
  },
  {
    id: "op_blitz",
    label: "Agent Blitz",
    emoji: "💥",
    skinTone: "light",
    hasGlasses: false,
    tagline: "Swoop Bangs · Brawler",
  },
  {
    id: "op_zest",
    label: "Agent Zest",
    emoji: "🎀",
    skinTone: "light",
    hasGlasses: true,
    tagline: "Cat-Eye Specs · Pigtails",
  },
  {
    id: "op_scout",
    label: "Agent Scout",
    emoji: "🎒",
    skinTone: "light",
    hasGlasses: false,
    tagline: "Bucket Hat · Explorer",
  },
  {
    id: "op_pip",
    label: "Agent Pip",
    emoji: "👓",
    skinTone: "light",
    hasGlasses: true,
    tagline: "Purple Specs · Tech Whiz",
  },
  {
    id: "op_ace",
    label: "Agent Ace",
    emoji: "🏆",
    skinTone: "light",
    hasGlasses: false,
    tagline: "Sweatband · Clutch Ace",
  },
] as const satisfies readonly AvatarIcon[];

const AVATAR_ICON_ENUM = z.enum(AVATAR_ICON_IDS);

export const AvatarIconSchema: z.ZodType<AvatarIconId, z.ZodTypeDef, unknown> = z.preprocess(
  (value) => {
    if (typeof value === "string" && Object.prototype.hasOwnProperty.call(LEGACY_AVATAR_ICON_MAP, value)) {
      return LEGACY_AVATAR_ICON_MAP[value as LegacyClassicAvatarIconId];
    }
    return value;
  },
  AVATAR_ICON_ENUM,
);

export const DEFAULT_AVATAR_ICON_ID: AvatarIconId = "op_shade";

const DEFAULT_AVATAR_ICON: AvatarIcon = AVATAR_ICON_LIST[0];

const AVATAR_ICON_BY_ID: ReadonlyMap<string, AvatarIcon> = new Map(
  AVATAR_ICON_LIST.map((icon): [string, AvatarIcon] => [icon.id, icon]),
);

const OPERATIVE_ICON_SET: ReadonlySet<string> = new Set(OPERATIVE_AVATAR_ICON_IDS);

/** Type guard for Treehouse Operative portrait avatars. */
export function isOperativeAvatarIcon(id: string | null | undefined): id is OperativeAvatarIconId {
  return typeof id === "string" && OPERATIVE_ICON_SET.has(id);
}

/** Look up an icon by id (migrating retired classic ids cleanly), falling back to Agent Shade. */
export function getAvatarIcon(id: string | null | undefined): AvatarIcon {
  if (id === null || id === undefined) {
    return DEFAULT_AVATAR_ICON;
  }
  const direct = AVATAR_ICON_BY_ID.get(id);
  if (direct) return direct;
  if (Object.prototype.hasOwnProperty.call(LEGACY_AVATAR_ICON_MAP, id)) {
    const migrated = LEGACY_AVATAR_ICON_MAP[id as LegacyClassicAvatarIconId];
    return AVATAR_ICON_BY_ID.get(migrated) ?? DEFAULT_AVATAR_ICON;
  }
  return DEFAULT_AVATAR_ICON;
}

/** Ready-made team identities (name + color) for games that support teams. */

export interface TeamPreset {
  readonly id: string;
  readonly name: string;
  readonly colorId: AvatarColorId;
  readonly hex: string;
}

export const TEAM_PRESETS = [
  { id: "terracotta-foxes", name: "Terracotta Foxes", colorId: "terracotta", hex: "#E05A3A" },
  { id: "sage-owls", name: "Sage Owls", colorId: "sage", hex: "#2D7A5E" },
  { id: "cobalt-ravens", name: "Cobalt Ravens", colorId: "cobalt", hex: "#2F5DA8" },
  { id: "ochre-lions", name: "Ochre Lions", colorId: "ochre", hex: "#D99B26" },
] as const satisfies readonly TeamPreset[];

export interface PickedAvatar {
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
}

function toIndex(value: number, length: number): number {
  if (length <= 0 || !Number.isFinite(value)) {
    return 0;
  }
  const index = Math.floor(value);
  return Math.min(Math.max(index, 0), length - 1);
}

/** Pick a random color/icon pair; `random` is injectable for deterministic tests. */
export function pickRandomAvatar(random: () => number = Math.random): PickedAvatar {
  const colorIndex = toIndex(random() * AVATAR_COLOR_IDS.length, AVATAR_COLOR_IDS.length);
  const iconIndex = toIndex(random() * AVATAR_ICON_IDS.length, AVATAR_ICON_IDS.length);
  return {
    avatarColor: AVATAR_COLOR_IDS[colorIndex] ?? DEFAULT_AVATAR_COLOR_ID,
    avatarIcon: AVATAR_ICON_IDS[iconIndex] ?? DEFAULT_AVATAR_ICON_ID,
  };
}
