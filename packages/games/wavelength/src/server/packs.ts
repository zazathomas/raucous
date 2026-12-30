import type { ContentPackFull, Difficulty, WavelengthSpectrum } from "@raucous/shared";

import {
  WAVELENGTH_GAME_ID,
  WAVELENGTH_PACK_AFTER_DARK,
  WAVELENGTH_PACK_DATING_RADAR,
  WAVELENGTH_PACK_FOOD_POP,
  WAVELENGTH_PACK_GLOBAL_VIBES,
  WAVELENGTH_PACK_NAIJA_CULTURE,
} from "../shared/index.js";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

type SpectrogramEntry = readonly [leftLabel: string, rightLabel: string];

function difficultyForIndex(index: number, total: number): Difficulty {
  const ratio = total > 0 ? index / total : 0;
  if (ratio < 0.4) return "easy";
  if (ratio < 0.78) return "medium";
  return "hard";
}

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  entries: readonly SpectrogramEntry[],
): ContentPackFull<WavelengthSpectrum> {
  const total = entries.length;
  return {
    id,
    gameId: WAVELENGTH_GAME_ID,
    title,
    description,
    category,
    isBuiltin: true,
    itemCount: total,
    authorProfileId: null,
    authorName: "Raucous Curated",
    createdAt: BUILTIN_PACK_CREATED_AT,
    updatedAt: BUILTIN_PACK_CREATED_AT,
    items: entries.map((entry, index) => ({
      id: `${id}-${String(index + 1).padStart(2, "0")}`,
      leftLabel: entry[0],
      rightLabel: entry[1],
      category,
      difficulty: difficultyForIndex(index, total),
    })),
  };
}

/** Guard used by both built-in verification and custom-pack loading. */
export function isPlayableWavelengthSpectrum(spectrum: WavelengthSpectrum): boolean {
  const left = spectrum.leftLabel.trim();
  const right = spectrum.rightLabel.trim();
  if (left.length === 0 || right.length === 0) return false;
  if (spectrum.category.trim().length === 0) return false;
  if (left.toLowerCase() === right.toLowerCase()) return false;
  return true;
}

/* -------------------------------------------------------------------------- */
/* 1. Naija Culture                                                           */
/* -------------------------------------------------------------------------- */

const NAIJA_CULTURE_PACK = buildPack(
  WAVELENGTH_PACK_NAIJA_CULTURE,
  "Naija Culture & Vibe Check",
  "Mainland vs Island, sapa vs soft life, danfo vs G-Wagon — every Lagos spectrum in between.",
  "Naija Edition",
  [
    ["Lagos Mainland", "VI / Ikoyi"],
    ["Sapa", "Soft Life"],
    ["Danfo", "G-Wagon"],
    ["Owambe Back Row", "High Table"],
    ["Pure Water", "Sparkling Water"],
    ["Small Chops", "Full Buffet"],
    ["Nephew Energy", "Chairman Energy"],
    ["Detty December", "Quiet January"],
    ["Party Jollof", "Smokeless Jollof"],
    ["Buka", "Fine Dining"],
    ["Agbero", "Gentleman"],
    ["3rd Mainland Traffic", "Empty Sunday Road"],
    ["Naija Parent Calm", "Bring My Slippers"],
    ["Aso-Ebi Guest", "Main Celebrant"],
    ["Generator Hum", "24/7 Band A Light"],
    ["Cruise", "Serious Matter"],
    ["Lagos Hustle", "Island Chill"],
    ["Old School Afrobeats", "New Wave Amapiano"],
    ["WhatsApp Uncle", "Gen-Z Cousin"],
    ["Ibadan Calm", "Lagos Rush"],
    ["Abuja Breeze", "Lagos Sweat"],
    ["Queen's English", "Heavy Pidgin"],
    ["Send Transport Money", "Split The Bill"],
    ["Lagos Bus Stop", "Airport Lounge"],
    ["Elders' Blessing", "Gen-Z Eye Roll"],
    ["Lagos Rain", "Harmattan Dust"],
    ["Village Gossip", "X Trending Topic"],
    ["Naija Time", "Swiss Train"],
    ["Naija Jollof Pride", "Ghana Jollof Denial"],
    ["NYSC Allowance", "Tech Bro Salary"],
    ["Igbo Apprenticeship", "9-to-5 Cubicle"],
    ["Traditional Wedding", "White Wedding"],
    ["Aunty's Matchmaking", "My Own Choice"],
    ["Care Package From Home", "Amazon Prime Box"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Global Vibes                                                            */
/* -------------------------------------------------------------------------- */

const GLOBAL_VIBES_PACK = buildPack(
  WAVELENGTH_PACK_GLOBAL_VIBES,
  "Global Vibes & Hot Takes",
  "Universal arguments: underrated vs overrated, cheap flex vs old money, harmless vs dangerous.",
  "Global",
  [
    ["Cold", "Hot"],
    ["Underrated", "Overrated"],
    ["Cheap Flex", "Old Money"],
    ["Guilty Pleasure", "Proud Obsession"],
    ["Safe Choice", "Pure Chaos"],
    ["Forgotten", "Iconic"],
    ["Low Effort", "Try-Hard"],
    ["Boring Hobby", "Fascinating Hobby"],
    ["Worst Superpower", "Best Superpower"],
    ["Overpriced", "Worth Every Penny"],
    ["Weird Alone", "Normal With Friends"],
    ["Villain", "Hero"],
    ["Temporary Fad", "Timeless Classic"],
    ["Harmless", "Dangerous"],
    ["Easy To Learn", "Impossible To Master"],
    ["Introvert Dream", "Extrovert Heaven"],
    ["Bad Gift", "Legendary Gift"],
    ["Tiny Problem", "National Emergency"],
    ["Needs Luck", "Pure Skill"],
    ["Morning Person", "Night Owl"],
    ["Text Message", "Phone Call"],
    ["Coffee Person", "Tea Person"],
    ["Standup Meeting", "Long Email Thread"],
    ["Work From Home", "Office Desk"],
    ["Group Project Hero", "Group Project Ghost"],
    ["Inbox Zero", "9,999 Unread Emails"],
    ["Old Flip Phone", "Latest Smartphone"],
    ["Airport 3 Hours Early", "Cutting It Close"],
    ["Window Seat", "Aisle Seat"],
    ["Packing Light", "Overpacked Suitcase"],
    ["Plan Every Detail", "Wing It"],
    ["Early Adopter", "Late To Every Trend"],
    ["UK Queue", "Queue Jumper"],
    ["Red Carpet Premiere", "Straight To Streaming"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. Dating Radar                                                            */
/* -------------------------------------------------------------------------- */

const DATING_RADAR_PACK = buildPack(
  WAVELENGTH_PACK_DATING_RADAR,
  "Dating Radar",
  "Green flags, dry texters, situationships and hard launches — romance on a sliding scale.",
  "Global",
  [
    ["Green Flag", "Instant Block"],
    ["Dry Texter", "Essay Writer"],
    ["Subtle Flirt", "Down Bad"],
    ["Situationship", "Marriage Material"],
    ["Cute Ick", "Dealbreaker"],
    ["First Date Spot", "Anniversary Spot"],
    ["Friendzone", "Soulmate"],
    ["Low Maintenance", "High Maintenance"],
    ["Sweet Gesture", "Too Much Too Soon"],
    ["Keep It Private", "Hard Launch"],
    ["Golden Retriever", "Black Cat"],
    ["Chaotic Ex", "The One That Got Away"],
    ["Romantic", "Cringe"],
    ["Good Advice", "Toxic Advice"],
    ["Best Man Speech", "Keep In The Group Chat"],
    ["Harmless Crush", "Full Obsession"],
    ["Chill Hangout", "Full Production"],
    ["Apology Text", "Voice Note Rant"],
    ["Double Texting", "No Reply Ever"],
    ["Pays The Bill", "Forgets Their Wallet"],
    ["Mama Approves", "Mama's Nightmare"],
    ["Opens The Car Door", "Walks Ahead Alone"],
    ["Slow Burn", "Love At First Sight"],
    ["Long Distance", "Same Neighbourhood"],
    ["Baby Names Ready", "Child-Free By Choice"],
    ["Cooks You Dinner", "Orders Takeaway Again"],
    ["Morning Voice Note", "3am Angst Text"],
    ["Meets The Group Chat", "Meets The Parents"],
    ["Jealous Type", "Unbothered Chill"],
    ["Matches Your Energy", "Drains Your Battery"],
    ["Second Chance", "Blocked Forever"],
    ["Fairytale Wedding", "Secret Elopement"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. Food & Pop Culture                                                      */
/* -------------------------------------------------------------------------- */

const FOOD_POP_PACK = buildPack(
  WAVELENGTH_PACK_FOOD_POP,
  "Food, Bangers & Pop Culture",
  "Midnight snacks to 5-star feasts, viral one-week wonders to all-time classics.",
  "Naija Edition",
  [
    ["Midnight Snack", "5-Star Feast"],
    ["Suya Spot", "Michelin Star"],
    ["One-Week Viral", "All-Time Classic"],
    ["Nollywood Plot Twist", "Oscar Winner"],
    ["Street Snack", "Wedding Menu"],
    ["Skip Track", "Scream The Chorus"],
    ["Comfort Food", "Dare Food"],
    ["Breakfast Champion", "2am Regret"],
    ["Overhyped Restaurant", "Hidden Gem"],
    ["Bingeable", "Quit After Episode 1"],
    ["Main Character", "NPC Energy"],
    ["Banger", "Elevator Music"],
    ["Crispy", "Soggy"],
    ["Sweet", "Spicy"],
    ["Budget Meal", "Payday Splurge"],
    ["Childhood Favorite", "Acquired Taste"],
    ["Party Anthem", "Sad Boy Hours"],
    ["Classic Movie", "So Bad It Is Good"],
    ["Hot From The Pot", "Microwaved Leftovers"],
    ["Meat Lover", "Veggie Plate"],
    ["Dodo And Eggs", "Avocado Toast"],
    ["Headphones Only", "Speakers Blaring"],
    ["Gospel Choir", "Club Banger"],
    ["Dance Floor Sweat", "Slow Dance"],
    ["Big Screen Cinema", "Couch And Blanket"],
    ["Cliffhanger Ending", "Tidy Happy Ending"],
    ["Subtitles On", "Dubbed Over"],
    ["Last-Minute Winner", "Heartbreak Penalty"],
    ["Messi Believer", "Ronaldo Believer"],
    ["Screaming At The TV", "Calm Matchday Fan"],
    ["Reality TV Addict", "Documentary Fan"],
    ["Superhero Sequel", "Indie Film"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 5. After Dark                                                              */
/* -------------------------------------------------------------------------- */

const AFTER_DARK_PACK = buildPack(
  WAVELENGTH_PACK_AFTER_DARK,
  "After Dark",
  "Slightly unhinged late-night debates: forgivable vs unforgivable, smooth vs catastrophic.",
  "After Dark",
  [
    ["Acceptable at 9am", "Only at 2am"],
    ["Mildly Awkward", "Call Security"],
    ["White Lie", "Straight To Jail"],
    ["Cute Quirk", "Full Red Alert"],
    ["Forgivable", "Unforgivable"],
    ["Play It Cool", "Full Meltdown"],
    ["Tell Your Mom", "Take To The Grave"],
    ["Smart Decision", "Hold My Drink"],
    ["Polite Excuse", "Blatant Cap"],
    ["Slight Drama", "Group Chat Implosion"],
    ["Respectable", "Unhinged"],
    ["Innocent", "Suspicious"],
    ["Modest", "Shameless"],
    ["Classy", "Trashy"],
    ["Smooth", "Catastrophic"],
    ["Chill Night", "Lost Your Shoes"],
    ["Good Secret", "Blackmail Material"],
    ["Calculated Risk", "Pure Delusion"],
    ["Just A Sip", "Finish The Bottle"],
    ["Text Your Ex", "Delete The Draft"],
    ["Netflix And Chill", "Sharing A Joint Account"],
    ["Shares The Blanket", "Steals The Blanket"],
    ["Platonic", "Undeniable Tension"],
    ["Friendly Toast", "Drunk Love Confession"],
    ["Filtered Photo", "Morning Mirror Reality"],
    ["Whisper Gossip", "Tell The Whole Room"],
    ["One More Round", "8am Breakfast"],
    ["Dance On The Table", "Hide In The Toilet"],
    ["Impulse Tattoo", "Carefully Planned Tattoo"],
    ["Silent Taxi Home", "Singing In The Uber"],
    ["Emotional Drunk", "Philosopher Drunk"],
    ["Flirty DM", "Screenshot To Group Chat"],
  ],
);

export const WAVELENGTH_BUILTIN_PACKS: ContentPackFull<WavelengthSpectrum>[] = [
  NAIJA_CULTURE_PACK,
  GLOBAL_VIBES_PACK,
  DATING_RADAR_PACK,
  FOOD_POP_PACK,
  AFTER_DARK_PACK,
];

export function getBuiltinWavelengthPack(
  packId: string,
): ContentPackFull<WavelengthSpectrum> | null {
  return WAVELENGTH_BUILTIN_PACKS.find((pack) => pack.id === packId) ?? null;
}
