import type { ContentPackFull, NpatCategory } from "@raucous/shared";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

const NPAT_GAME_ID = "npat";

interface CategorySeed {
  id: string;
  label: string;
  placeholder?: string;
  hint?: string;
}

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  seeds: readonly CategorySeed[],
): ContentPackFull<NpatCategory> {
  const items: NpatCategory[] = seeds.map((seed) => ({
    id: seed.id,
    label: seed.label,
    ...(seed.placeholder ? { placeholder: seed.placeholder } : {}),
    ...(seed.hint ? { hint: seed.hint } : {}),
  }));

  return {
    id,
    gameId: NPAT_GAME_ID,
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
/* 1. Naija Mix — 5 Columns (default)                                         */
/* -------------------------------------------------------------------------- */

const NAIJA_MIX_PACK = buildPack(
  "builtin-npat-naija",
  "Naija Mix — 5 Columns",
  "The signature five-column race: Nigerian names, places, food, stars and everyday things.",
  "Naija Edition",
  [
    {
      id: "naija-name",
      label: "Nigerian Name",
      placeholder: "e.g. Chinedu, Amina, Tunde...",
    },
    {
      id: "naija-place",
      label: "Naija Place / City",
      placeholder: "e.g. Lekki, Enugu, Kano...",
    },
    {
      id: "naija-food",
      label: "Naija Food / Drink",
      placeholder: "e.g. Amala, Suya, Zobo...",
    },
    {
      id: "naija-celeb",
      label: "Nigerian Artist / Celeb",
      placeholder: "e.g. Asake, Burna, Funke...",
    },
    {
      id: "everyday-thing",
      label: "Everyday Thing",
      placeholder: "e.g. Danfo, Lantern, Fan...",
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Classic 4 Columns                                                       */
/* -------------------------------------------------------------------------- */

const CLASSIC_PACK = buildPack(
  "builtin-npat-classic",
  "Classic 4 Columns",
  "The original notebook classic: Name, Place, Animal, Thing — no frills, pure speed.",
  "Classic",
  [
    {
      id: "classic-name",
      label: "Name",
      placeholder: "e.g. Ada, Bola, Chidi...",
    },
    {
      id: "classic-place",
      label: "Place",
      placeholder: "e.g. Abuja, Benin, Calabar...",
    },
    {
      id: "classic-animal",
      label: "Animal",
      placeholder: "e.g. Antelope, Baboon, Crocodile...",
    },
    {
      id: "classic-thing",
      label: "Thing",
      placeholder: "e.g. Basket, Comb, Drum...",
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. Owambe Chaos — 6 Columns                                                */
/* -------------------------------------------------------------------------- */

const OWAMBE_CHAOS_PACK = buildPack(
  "builtin-npat-party",
  "Owambe Chaos — 6 Columns",
  "Six columns of owambe energy: names, food, Afrobeats, Lagos places, animals and Naija slang.",
  "Naija Edition",
  [
    {
      id: "party-name",
      label: "Nigerian Name",
      placeholder: "e.g. Adaeze, Kunle, Zainab...",
    },
    {
      id: "party-food",
      label: "Naija Food / Drink",
      placeholder: "e.g. Jollof, Puff-Puff, Chapman...",
    },
    {
      id: "party-artist",
      label: "Afrobeats Artist / Song",
      placeholder: "e.g. Wizkid, Tems, Essence...",
    },
    {
      id: "party-place",
      label: "Lagos / Naija Place",
      placeholder: "e.g. Ikeja, Surulere, Yaba...",
    },
    {
      id: "party-animal",
      label: "Animal",
      placeholder: "e.g. Agama, Egret, Hyena...",
    },
    {
      id: "party-slang",
      label: "Naija Slang / Excuse",
      placeholder: "e.g. Wahala, Gbedu, Oya...",
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. Pop Culture & Vibes — 5 Columns                                         */
/* -------------------------------------------------------------------------- */

const POP_CULTURE_PACK = buildPack(
  "builtin-npat-pop",
  "Pop Culture & Vibes — 5 Columns",
  "Five fast columns of celebrities, screen favourites, chart hits, snacks and the apps in your pocket.",
  "Global",
  [
    {
      id: "pop-celeb",
      label: "Celebrity / Icon",
      placeholder: "e.g. Beyoncé, Tems, Ronaldo...",
      hint: "A-listers, athletes and cultural icons.",
    },
    {
      id: "pop-show",
      label: "Movie or TV Show",
      placeholder: "e.g. Shōgun, Anikulapo, Barbie...",
      hint: "Big-screen or binge-worthy titles.",
    },
    {
      id: "pop-music",
      label: "Song or Artist",
      placeholder: "e.g. Essence, Asake, Sabi...",
      hint: "Chart hits and hitmakers.",
    },
    {
      id: "pop-food",
      label: "Food or Drink",
      placeholder: "e.g. Burger, Zobo, Latte...",
      hint: "Snacks, street bites and drinks.",
    },
    {
      id: "pop-brand",
      label: "Brand or App",
      placeholder: "e.g. MTN, TikTok, Uber...",
      hint: "Logos and apps everyone knows.",
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* 5. Afro-Diaspora Mix — 5 Columns                                           */
/* -------------------------------------------------------------------------- */

const AFRO_DIASPORA_PACK = buildPack(
  "builtin-npat-diaspora",
  "Afro-Diaspora Mix — 5 Columns",
  "From Peckham to Houston: African names, diaspora hubs, Afrobeats, snacks and everyday slang.",
  "Naija Edition",
  [
    {
      id: "diaspora-name",
      label: "Naija / African Name",
      placeholder: "e.g. Amara, Femi, Chidera...",
      hint: "First or surnames across Africa and the diaspora.",
    },
    {
      id: "diaspora-city",
      label: "City or Neighbourhood",
      placeholder: "e.g. Peckham, Houston, Toronto...",
      hint: "Global diaspora hubs or home cities.",
    },
    {
      id: "diaspora-ent",
      label: "Afrobeats / Nollywood",
      placeholder: "e.g. Burna, Anikulapo, Wizkid...",
      hint: "Afrobeats stars and Nollywood titles.",
    },
    {
      id: "diaspora-snack",
      label: "Local Dish or Snack",
      placeholder: "e.g. Suya, Plantain, Chin Chin...",
      hint: "Home favourite bites and snacks.",
    },
    {
      id: "diaspora-slang",
      label: "Slang or Everyday Thing",
      placeholder: "e.g. Wahala, Japa, Danfo...",
      hint: "Pidgin spice or everyday items.",
    },
  ],
);

export const NPAT_BUILTIN_PACK_IDS = [
  NAIJA_MIX_PACK.id,
  CLASSIC_PACK.id,
  OWAMBE_CHAOS_PACK.id,
  POP_CULTURE_PACK.id,
  AFRO_DIASPORA_PACK.id,
] as const;

export const NPAT_BUILTIN_PACKS: readonly ContentPackFull<NpatCategory>[] = [
  NAIJA_MIX_PACK,
  CLASSIC_PACK,
  OWAMBE_CHAOS_PACK,
  POP_CULTURE_PACK,
  AFRO_DIASPORA_PACK,
];
