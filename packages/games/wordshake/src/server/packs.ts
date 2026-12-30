import type { ContentPackFull, WordShakeWord } from "@raucous/shared";

import {
  WORDSHAKE_GAME_ID,
  WORDSHAKE_PACK_FOOD_FEAST,
  WORDSHAKE_PACK_NAIJA_VIBES,
  WORDSHAKE_PACK_POP_PARTY,
  WORDSHAKE_PACK_WORLD_TRAVEL,
} from "../shared/index.js";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

type WordEntry = readonly [word: string, hint: string];

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  entries: readonly WordEntry[],
): ContentPackFull<WordShakeWord> {
  const items: WordShakeWord[] = entries.map((entry, index) => ({
    id: `${id}-${String(index + 1).padStart(2, "0")}`,
    word: entry[0],
    category,
    hint: entry[1],
  }));
  return {
    id,
    gameId: WORDSHAKE_GAME_ID,
    title,
    description,
    category,
    isBuiltin: true,
    itemCount: items.length,
    authorProfileId: null,
    authorName: "Raucous Curated",
    createdAt: BUILTIN_PACK_CREATED_AT,
    updatedAt: BUILTIN_PACK_CREATED_AT,
    items,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Naija Street & Culture                                                  */
/* -------------------------------------------------------------------------- */

const NAIJA_VIBES_PACK = buildPack(
  WORDSHAKE_PACK_NAIJA_VIBES,
  "Naija Street & Culture",
  "Party jollof, owambe glow and everyday Naija slang — trace the words behind the vibes.",
  "Naija Edition",
  [
    ["JOLLOF", "Party rice hero"],
    ["SUYA", "Peppered grill stick"],
    ["WAHALA", "Trouble with seasoning"],
    ["GBEDU", "Heavy club banger"],
    ["SHAYO", "Party drinks on ice"],
    ["OWAMBE", "Aso-ebi everywhere"],
    ["NAIJA", "Home sweet slang"],
    ["LAGOS", "Eko o ni baje"],
    ["ABUJA", "Capital on the rock"],
    ["BANGER", "Certified hit"],
    ["DANFO", "Yellow bus sprint"],
    ["SAPA", "Empty-pocket season"],
    ["SHARP", "Quick-witted sharp-sharp"],
    ["VIBE", "Whole mood"],
    ["PEPPER", "Naija heat"],
    ["MANGO", "Sweet tree fruit"],
    ["GINGER", "Spice and energy"],
    ["SABI", "Know your onions"],
    ["CHOP", "Food time"],
    ["AFRO", "Beat root"],
    ["YAMS", "Pounded favourite"],
    ["PLANTAIN", "Dodo ingredient"],
    ["PUFF", "Puff-puff bite"],
    ["ZOBO", "Hibiscus chill drink"],
    ["MALT", "Chilled barley classic"],
    ["PARTY", "Owambe mode"],
    ["TOAST", "Raise a glass"],
    ["FELA", "Abami eda"],
    ["CHILL", "No wahala"],
    ["DANCE", "Move your body"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Kitchen & Street Food                                                   */
/* -------------------------------------------------------------------------- */

const FOOD_FEAST_PACK = buildPack(
  WORDSHAKE_PACK_FOOD_FEAST,
  "Kitchen & Street Food",
  "From midnight street bites to Sunday feasts — delicious words hiding on the board.",
  "Global",
  [
    ["BURGER", "Stacked and juicy"],
    ["PIZZA", "Slice of Italy"],
    ["PASTA", "Twirl it on a fork"],
    ["SUSHI", "Rolled with rice"],
    ["TACOS", "Fold and fill"],
    ["CURRY", "Spiced bowl"],
    ["NOODLE", "Slurp-worthy strand"],
    ["RICE", "Bowl staple"],
    ["BEANS", "Protein classic"],
    ["SOUP", "Spoon and steam"],
    ["STEW", "Slow-cooked comfort"],
    ["SALAD", "Crisp and green"],
    ["CHEESE", "Melty topping"],
    ["BUTTER", "Toast's best friend"],
    ["HONEY", "Golden drizzle"],
    ["SUGAR", "Sweet dust"],
    ["LEMON", "Zesty twist"],
    ["ONION", "Tears every time"],
    ["GARLIC", "Humble flavour bomb"],
    ["TOMATO", "Red and ripe"],
    ["POTATO", "Fries or mash"],
    ["CARROT", "Crunchy orange stick"],
    ["BANANA", "Yellow snack"],
    ["ORANGE", "Juicy citrus"],
    ["APPLE", "A day's keeper"],
    ["PEACH", "Soft and fuzzy"],
    ["COFFEE", "Morning jumpstart"],
    ["WAFFLE", "Gridded breakfast"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. Pop Culture & Night Out                                                 */
/* -------------------------------------------------------------------------- */

const POP_PARTY_PACK = buildPack(
  WORDSHAKE_PACK_POP_PARTY,
  "Pop Culture & Night Out",
  "Bangers, memes, red carpets and late-night dance floors — find the trending terms.",
  "Global",
  [
    ["MOVIE", "Big-screen story"],
    ["ACTOR", "In front of camera"],
    ["OSCAR", "Gold statue night"],
    ["ALBUM", "Full track list"],
    ["REMIX", "Same song, new beat"],
    ["STAGE", "Where the mic lives"],
    ["LIGHT", "Spotlight glow"],
    ["DRINKS", "Round for the table"],
    ["TOAST", "Glass-up moment"],
    ["CLUB", "Late-night floor"],
    ["BEATS", "Producer's pulse"],
    ["RAPPER", "Bars on bars"],
    ["SINGER", "Hits the high note"],
    ["CONCERT", "Live crowd roar"],
    ["SELFIE", "Front-camera memory"],
    ["VIRAL", "Everywhere at once"],
    ["MEME", "Shared laugh loop"],
    ["TIKTOK", "Short-video scroll"],
    ["STREAM", "Watch party live"],
    ["GAMER", "Controller grip"],
    ["ARCADE", "Token joystick"],
    ["TOUR", "City-to-city run"],
    ["DANCE", "Floor favourite"],
    ["DISCO", "Mirror-ball era"],
    ["FASHION", "Runway statement"],
    ["CAMERA", "Flash and focus"],
    ["SCREEN", "Glowing rectangle"],
    ["HEADLINE", "Front-page hook"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. World & Adventure                                                       */
/* -------------------------------------------------------------------------- */

const WORLD_TRAVEL_PACK = buildPack(
  WORDSHAKE_PACK_WORLD_TRAVEL,
  "World & Adventure",
  "Passports, coastlines, ancient streets and far-off horizons — pack a bag and trace.",
  "Global",
  [
    ["PASSPORT", "Stamp collector"],
    ["AIRPORT", "Gates and departures"],
    ["TICKET", "Boarding pass"],
    ["TRAIN", "Rail rhythm"],
    ["PLANE", "Window seat view"],
    ["HOTEL", "Home for the night"],
    ["HOSTEL", "Bunk-bed budget"],
    ["BEACH", "Sand between toes"],
    ["ISLAND", "Surrounded by blue"],
    ["DESERT", "Dunes and sun"],
    ["SAFARI", "Wildlife watch"],
    ["TOKYO", "Neon capital"],
    ["PARIS", "City of lights"],
    ["LAGOS", "Coastal hustle"],
    ["CAIRO", "Nile horizon"],
    ["MUSEUM", "History on walls"],
    ["CASTLE", "Turret fortress"],
    ["TEMPLE", "Quiet sanctuary"],
    ["MARKET", "Bargain labyrinth"],
    ["VOYAGE", "Long-way journey"],
    ["CRUISE", "Sea-bound holiday"],
    ["FERRY", "Water crossing"],
    ["BRIDGE", "Span the gap"],
    ["GARDEN", "Green escape"],
    ["STREET", "City pulse"],
    ["SUNSET", "Golden send-off"],
    ["FOREST", "Tall tree cover"],
    ["CANYON", "Riverside cliffs"],
    ["COMPASS", "North reminder"],
    ["JOURNEY", "Miles to remember"],
  ],
);

export const WORDSHAKE_BUILTIN_PACKS: ContentPackFull<WordShakeWord>[] = [
  NAIJA_VIBES_PACK,
  FOOD_FEAST_PACK,
  POP_PARTY_PACK,
  WORLD_TRAVEL_PACK,
];

export function getBuiltinWordShakePack(
  packId: string,
): ContentPackFull<WordShakeWord> | null {
  return WORDSHAKE_BUILTIN_PACKS.find((pack) => pack.id === packId) ?? null;
}
