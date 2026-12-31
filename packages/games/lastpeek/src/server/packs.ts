import type { ContentPackFull, LastPeekArenaItem } from "@raucous/shared";

import { LASTPEEK_GAME_ID } from "../shared";

/* -------------------------------------------------------------------------- */
/* Pack helper                                                                */
/* -------------------------------------------------------------------------- */

function defineArenaPack(
  meta: {
    id: string;
    title: string;
    description: string;
    category: string;
  },
  items: LastPeekArenaItem[],
): ContentPackFull<LastPeekArenaItem> {
  return {
    id: meta.id,
    gameId: LASTPEEK_GAME_ID,
    title: meta.title,
    description: meta.description,
    category: meta.category,
    isBuiltin: true,
    itemCount: items.length,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
    items,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Naija Rooftops & Yards (Nigerian Edition)                               */
/* -------------------------------------------------------------------------- */

const NAIJA_ARENA_ITEMS: LastPeekArenaItem[] = [
  {
    id: "naija-balogun-rooftops",
    name: "Balogun Rooftops",
    location: "Lagos Island",
    flavor:
      "Corrugated rooftops over Balogun Market hum with generators, water tanks, and glowing signs as the skyline buzzes below.",
    windowLabels: ["Water Tank", "Skybridge", "Neon Sign"],
    paletteKey: "market",
  },
  {
    id: "naija-owambe-courtyard",
    name: "Owambe Courtyard",
    location: "Victoria Island",
    flavor:
      "Fairy lights loop between palm trees while the live band warms up beside the VIP tent and the aso-ebi crowd swirls.",
    windowLabels: ["Bandstand", "VIP Tent", "Palm Arch"],
    paletteKey: "courtyard",
  },
  {
    id: "naija-danfo-depot",
    name: "Danfo Depot",
    location: "Oshodi Express",
    flavor:
      "Yellow buses rumble under the rickety overhead bridge while conductors shout routes over the roar of traffic.",
    windowLabels: ["Overhead", "Ticket Box", "Yellow Bus"],
    paletteKey: "rooftop",
  },
  {
    id: "naija-zuma-overlook",
    name: "Zuma Overlook",
    location: "Abuja Highlands",
    flavor:
      "Cool highland wind sweeps across rocky ridges and the bunker arch as Abuja glitters far away in the valley.",
    windowLabels: ["West Ridge", "Tower Deck", "Bunker Arch"],
    paletteKey: "rooftop",
  },
  {
    id: "naija-port-harcourt-pier",
    name: "Port Harcourt Pier",
    location: "Rivers Waterfront",
    flavor:
      "Cargo cranes creak over brackish water while boats knock against the pier gate in the humid evening air.",
    windowLabels: ["Cargo Crane", "Boat House", "Pier Gate"],
    paletteKey: "harbor",
  },
  {
    id: "naija-kano-old-wall",
    name: "Kano Old Wall",
    location: "Ancient City",
    flavor:
      "Ancient mud-brick ramparts glow amber beside spice stalls and the watchtower overlooking the old city.",
    windowLabels: ["North Gate", "Watchtower", "Spice Arch"],
    paletteKey: "courtyard",
  },
];

export const NAIJA_ARENAS_PACK: ContentPackFull<LastPeekArenaItem> = defineArenaPack(
  {
    id: "lastpeek-naija-arenas",
    title: "Naija Rooftops & Yards",
    description:
      "Six vivid Nigerian showdown arenas — from Balogun rooftops and an Owambe courtyard to Danfo Depot, Zuma Rock, Port Harcourt Pier, and the ancient Kano wall.",
    category: "Nigerian Edition",
  },
  NAIJA_ARENA_ITEMS,
);

/* -------------------------------------------------------------------------- */
/* 2. Global Tactical Arenas (Global Classics)                                */
/* -------------------------------------------------------------------------- */

const GLOBAL_ARENA_ITEMS: LastPeekArenaItem[] = [
  {
    id: "global-sunset-rooftops",
    name: "Sunset Rooftops",
    location: "Downtown Skyline",
    flavor:
      "Golden hour washes over rooftop vents and glass towers while city lights flicker on far below.",
    windowLabels: ["Left Roof", "Center Vent", "East Tower"],
    paletteKey: "rooftop",
  },
  {
    id: "global-neon-arcade",
    name: "Neon Arcade",
    location: "Tokyo Backstreet",
    flavor:
      "Rain-slicked alleys glow neon pink and cyan around claw booths and the skywalk overhead.",
    windowLabels: ["Claw Booth", "Skywalk", "Crane Bay"],
    paletteKey: "neon",
  },
  {
    id: "global-harbor-docks",
    name: "Harbor Docks",
    location: "Container Yard",
    flavor:
      "Stacked shipping containers and a looming crane deck frame the red crate and distant lighthouse.",
    windowLabels: ["Crane Deck", "Red Crate", "Lighthouse"],
    paletteKey: "harbor",
  },
  {
    id: "global-clocktower-square",
    name: "Clocktower Square",
    location: "Old Town",
    flavor:
      "Cobblestones ring under the bell arch as café balconies watch over the old fountain.",
    windowLabels: ["Bell Arch", "Balcony", "Fountain"],
    paletteKey: "courtyard",
  },
  {
    id: "global-laser-tag-dome",
    name: "Laser Tag Dome",
    location: "Cyber Arena",
    flavor:
      "Pulsing grid floors and smoke machines surround the Alpha Ramp, Core Bridge, and Omega Pod.",
    windowLabels: ["Alpha Ramp", "Core Bridge", "Omega Pod"],
    paletteKey: "arcade",
  },
  {
    id: "global-canyon-outpost",
    name: "Canyon Outpost",
    location: "High Noon Mesa",
    flavor:
      "Heat shimmers off red rock around the saloon roof, a creaky water tower, and the mine arch.",
    windowLabels: ["Saloon Roof", "Water Tower", "Mine Arch"],
    paletteKey: "market",
  },
];

export const GLOBAL_ARENAS_PACK: ContentPackFull<LastPeekArenaItem> = defineArenaPack(
  {
    id: "lastpeek-global-arenas",
    title: "Global Tactical Arenas",
    description:
      "Six iconic global skirmish arenas — sunset rooftops, a Tokyo neon arcade, harbor docks, old-town clocktower square, a cyber laser dome, and a high-noon canyon outpost.",
    category: "Global Classics",
  },
  GLOBAL_ARENA_ITEMS,
);

/* -------------------------------------------------------------------------- */
/* Exports                                                                    */
/* -------------------------------------------------------------------------- */

export const LASTPEEK_BUILTIN_PACKS: ContentPackFull<LastPeekArenaItem>[] = [
  NAIJA_ARENAS_PACK,
  GLOBAL_ARENAS_PACK,
];

const FALLBACK_ARENA: LastPeekArenaItem = {
  id: "fallback-rooftop",
  name: "Sunset Rooftops",
  location: "Downtown Skyline",
  flavor: "Golden hour washes over rooftop vents and glass towers while city lights flicker on.",
  windowLabels: ["Left Roof", "Center Vent", "East Tower"],
  paletteKey: "rooftop",
};

export const DEFAULT_FALLBACK_ARENA: LastPeekArenaItem =
  LASTPEEK_BUILTIN_PACKS[0]?.items[0] ?? FALLBACK_ARENA;
