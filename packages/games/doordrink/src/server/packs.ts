import type { ContentPackFull, DoOrDrinkCard, DoOrDrinkCardType, DoOrDrinkSpice } from "@raucous/shared";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

const DOORDRINK_GAME_ID = "doordrink";

type CardEntry = readonly [
  type: DoOrDrinkCardType,
  prompt: string,
  shots?: number,
  spice?: DoOrDrinkSpice,
];

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  defaultSpice: DoOrDrinkSpice,
  entries: readonly CardEntry[],
): ContentPackFull<DoOrDrinkCard> {
  return {
    id,
    gameId: DOORDRINK_GAME_ID,
    title,
    description,
    category,
    isBuiltin: true,
    itemCount: entries.length,
    authorProfileId: null,
    authorName: "Raucous Curated",
    createdAt: BUILTIN_PACK_CREATED_AT,
    updatedAt: BUILTIN_PACK_CREATED_AT,
    items: entries.map((entry, index) => ({
      id: `${id}-${String(index + 1).padStart(2, "0")}`,
      type: entry[0],
      prompt: entry[1],
      shots: entry[2] ?? 1,
      category,
      spice: entry[3] ?? defaultSpice,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Naija Warm-Up (chill)                                                   */
/* -------------------------------------------------------------------------- */

const NAIJA_CHILL_PACK = buildPack(
  "builtin-doordrink-naija-chill",
  "Naija Warm-Up",
  "Easygoing Naija party starters: Owambe habits, Lagos traffic, NEPA, Nigerian parents and Afrobeats karaoke dares.",
  "Naija Edition",
  "chill",
  [
    ["solo", "Speak in a British accent for the next two rounds — no breaking character", 1],
    ["solo", "Sing the first line of your favourite Afrobeats song out loud like a stadium encore", 1],
    ["solo", "Show the last five photos in your camera roll to the table", 1],
    ["solo", "Do your best impression of a Lagos bus conductor calling out stops", 1],
    ["solo", "Text \"I'm outside\" to the last person you messaged and explain yourself when they reply", 1],
    ["solo", "Name every state you have visited in Nigeria in 15 seconds", 1],
    ["solo", "Do a 20-second Afrobeats dance break with no music", 1],
    ["solo", "Confess the most childish thing you still do at home", 1],
    ["solo", "Tell the table the last lie you told your parents", 1],
    ["solo", "Read your most recent WhatsApp status out loud with full drama", 1],
    ["solo", "Give a 20-second acceptance speech for \"Best Dressed at the Owambe\"", 1],
    ["solo", "Describe your morning routine as if it were a Nollywood trailer", 1],
    ["solo", "Let the table pick a nickname for you and use it for the rest of the game", 1],
    ["solo", "Do your best impersonation of NEPA taking the light", 1],
    ["solo", "Tell the table one thing you pretend to understand but actually don't", 1],
    ["solo", "Eat a spoonful of the spiciest thing on the table or describe it like a food critic", 2],
    ["solo", "Call a family member and ask them to describe you in one word, on speaker", 2],
    ["solo", "Do a 15-second weather forecast for Lagos traffic in full presenter voice", 1],
    ["solo", "Show the funniest chat in your WhatsApp from the last week", 1],
    ["solo", "Rank the top three snacks at a Nigerian party and defend your number one", 1],
    ["table", "Take 1 shot if you have ever shouted \"Owa!\" while looking for someone who was right there", 1],
    ["table", "Take 1 shot if you have ever blamed traffic in Lagos for being late when you were still at home", 1],
    ["table", "Take 1 shot if you have ever used your hand fan as a full personality at a party", 1],
    ["table", "Take 1 shot if you have ever said \"NEPA has taken the light\" before checking the switch", 1],
    ["table", "Take 1 shot if you have ever eaten party jollof straight from the takeaway pack before getting home", 1],
    ["table", "Take 2 shots if you have ever been serenaded by a friend for arriving two hours late", 2],
    ["table", "Take 1 shot if you have ever pretended to be asleep so you wouldn't run an errand", 1],
    ["table", "Take 1 shot if you have ever started a group chat to plan a party that never happened", 1],
    ["table", "Take 1 shot if you have ever argued about who makes the best jollof and refused to calm down", 1],
    ["table", "Take 2 shots if you have ever missed your bus stop because you were pressing your phone", 2],
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Lagos & Owambe Chaos (chaos)                                            */
/* -------------------------------------------------------------------------- */

const NAIJA_CHAOS_PACK = buildPack(
  "builtin-doordrink-naija-chaos",
  "Lagos & Owambe Chaos",
  "Wild Naija house-party dares: borrowing ₦50k with a straight face, ranking the table, Owambe takeaway packs and shower-era excuses.",
  "Naija Edition",
  "chaos",
  [
    ["solo", "Call a friend and ask to borrow ₦50,000 with a completely straight face", 1],
    ["solo", "Show the table your last three WhatsApp voice notes", 1],
    ["solo", "Rank everyone at the table from \"most likely to dodge a bill\" to \"most generous\" and read it out loud", 2],
    ["solo", "Let the table scroll through your camera roll for 10 seconds", 2],
    ["solo", "Send \"Let's go out tonight\" to the last person you texted and read the reply aloud", 1],
    ["solo", "Do a full Owambe dance entrance from the door to your seat", 1],
    ["solo", "Call your closest friend and tell them you are naming your first child after them", 1],
    ["solo", "Show your most recent bank transfer alert to the table (you may cover the balance)", 2],
    ["solo", "Read the last message you sent in your family group chat out loud", 1],
    ["solo", "Let the table choose a contact and reveal your saved name for them", 1],
    ["solo", "Pitch a fake Lagos street food business for 30 seconds like a serious investor", 1],
    ["solo", "Do an award-winning speech thanking your village people for your success", 1],
    ["solo", "Trade one accessory with the person beside you for the next round", 1],
    ["solo", "Text \"I owe you one\" to the last person who sent you a voice note", 1],
    ["solo", "Let the table pick one of your recent WhatsApp statuses and read it with a serious news voice", 1],
    ["solo", "Do your best impression of an Owambe MC announcing the couple's first dance", 1],
    ["solo", "Show the group the most embarrassing autocorrect fail on your phone", 2],
    ["solo", "Call a friend and speak only in Yoruba film subtitles for 20 seconds", 1],
    ["solo", "Rank the last three people in your recent calls by how likely they are to answer on the first ring", 1],
    ["solo", "Perform a 20-second advert for a generator that never starts", 1],
    ["solo", "Let the person to your left write a WhatsApp message on your phone to your best friend", 2],
    ["solo", "Show the table your screen time for the week and defend the number", 1],
    ["solo", "Do a dramatic reading of the last email or message you received from work or school", 1],
    ["table", "Take 1 shot if you've taken 2+ takeaway packs from an Owambe", 1],
    ["table", "Take 2 shots if you've said 'I'm outside' while still in the shower", 2],
    ["table", "Take 1 shot if you have ever sprayed money at a party and checked who picked it up first", 1],
    ["table", "Take 1 shot if you have ever fought over a takeaway pack at an event", 1],
    ["table", "Take 2 shots if you have ever claimed a plate of food and then complained it was too oily", 2],
    ["table", "Take 1 shot if you have ever taken an aso-ebi and skipped the actual ceremony", 1],
    ["table", "Take 1 shot if you have ever given directions in Lagos using \"after the second pothole\"", 1],
    ["table", "Take 2 shots if you have ever pretended not to see someone you know in public", 2],
    ["table", "Take 1 shot if you have ever danced in front of the DJ to get his attention", 1],
    ["table", "Take 1 shot if you have ever asked \"who dey pay?\" at a party and nobody answered", 1],
    ["table", "Take 2 shots if you have ever left a party with a plate of meat wrapped in a napkin", 2],
    ["table", "Take 1 shot if you have ever called a friend at 11pm to come and carry your takeaway packs", 1],
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. After Dark Spicy (spicy)                                                */
/* -------------------------------------------------------------------------- */

const NAIJA_SPICY_PACK = buildPack(
  "builtin-doordrink-naija-spicy",
  "After Dark Spicy",
  "Detty December confessions, talking stages, exes, sneaky links and red-flag truths with 1–3 shot penalties.",
  "Naija Edition",
  "spicy",
  [
    ["solo", "Confess the worst red flag you ignored in a talking stage", 1],
    ["solo", "Read your most flirty recent message aloud in your most dramatic voice", 2],
    ["solo", "Tell the table how many people you are currently talking to", 2],
    ["solo", "Describe your type in five words and let the table judge you", 1],
    ["solo", "Reveal the last time you stalked an ex's page and what you found", 2],
    ["solo", "Call a friend and ask them to name your biggest dating red flag, on speaker", 1],
    ["solo", "Confess the most embarrassing thing you have ever done after midnight", 2],
    ["solo", "Tell the table one thing you would never let your mother find on your phone", 2],
    ["solo", "Show the last screenshot you saved and explain why", 2],
    ["solo", "Send \"I can't stop thinking about you\" to the last person you flirted with", 3],
    ["solo", "Rank the three people at the table most likely to ghost first", 2],
    ["solo", "Tell the table about the worst date you have ever been on", 1],
    ["solo", "Confess the sneakiest thing you have ever done to get someone's attention", 2],
    ["solo", "Let the table ask you one yes-or-no dating question and answer honestly", 2],
    ["solo", "Give a 20-second breakup speech to a fictional candle", 1],
    ["solo", "Reveal your most used emoji in chats with someone you like", 1],
    ["solo", "Tell the table the last time you pretended to be busy to avoid someone", 2],
    ["solo", "Describe your ideal Detty December night in detail and who you'd spend it with", 1],
    ["solo", "Confess one thing you have texted and immediately deleted", 2],
    ["solo", "Name the one person at the table you would call first after a midnight adventure", 3],
    ["table", "Take 1 shot if you have ever replied to a text at 2am and regretted it by morning", 1],
    ["table", "Take 2 shots if you have ever kept a sneaky link secret from your best friend", 2],
    ["table", "Take 1 shot if you have ever checked an ex's page during Detty December", 1],
    ["table", "Take 2 shots if you have ever had a talking stage for more than three months with no label", 2],
    ["table", "Take 1 shot if you have ever blamed \"bad network\" to avoid a call you didn't want", 1],
    ["table", "Take 3 shots if you have ever had two dates on the same day and told nobody", 3],
    ["table", "Take 2 shots if you have ever sent a risky text and thrown your phone across the room", 2],
    ["table", "Take 1 shot if you have ever flirted your way out of trouble", 1],
    ["table", "Take 2 shots if you have ever been caught liking an old photo at 1am", 2],
    ["table", "Take 3 shots if you have ever told someone \"I'm not looking for anything serious\" and then caught feelings", 3],
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. Global Party Mix (mixed spice, universal)                               */
/* -------------------------------------------------------------------------- */

const GLOBAL_PACK = buildPack(
  "builtin-doordrink-global",
  "Global Party Mix",
  "Universal party cards playable anywhere in the world — zero country-specific slang, mixing chill, chaos and spicy dares.",
  "Global Party",
  "chaos",
  [
    ["solo", "Give a 20-second acceptance speech for an award nobody knew existed", 1, "chill"],
    ["solo", "Show the last photo you took and explain the story behind it", 1, "chill"],
    ["solo", "Sing the chorus of the last song you played out loud", 1, "chill"],
    ["solo", "Do your best impression of someone sneaking food at midnight", 1, "chill"],
    ["solo", "Let the table choose your new nickname for the rest of the game", 2, "chill"],
    ["solo", "Describe your perfect weekend in exactly ten words", 1, "chill"],
    ["solo", "Do a 15-second commercial for the nearest object on your left", 1, "chill"],
    ["solo", "Text \"I have a confession\" to the last person you messaged and read the reply", 1, "chaos"],
    ["solo", "Show the last three photos in your camera roll to everyone", 2, "chaos"],
    ["solo", "Let the table pick a song and dance to 20 seconds of it with no music", 2, "chaos"],
    ["solo", "Read the last message you sent in a group chat using an opera voice", 1, "chaos"],
    ["solo", "Call a friend and ask them to rank you as a party guest out of ten", 2, "chaos"],
    ["solo", "Imitate the last person who annoyed you without saying who it was", 1, "chaos"],
    ["solo", "Show your most recent search history entry and explain it", 2, "chaos"],
    ["solo", "Do your best impression of a bad talent show judge", 1, "chaos"],
    ["solo", "Balance a shoe or cup on your head for 20 seconds", 2, "chaos"],
    ["solo", "Confess your most embarrassing crush story", 2, "spicy"],
    ["solo", "Tell the table the worst excuse you have used to cancel plans", 2, "spicy"],
    ["solo", "Read your last flirty message aloud with full confidence", 3, "spicy"],
    ["solo", "Rank the people at the table from most to least likely to text their ex tonight", 2, "spicy"],
    ["solo", "Reveal one secret talent you have never shown anyone here", 2, "spicy"],
    ["solo", "Let the table ask you one awkward question and answer honestly", 3, "spicy"],
    ["solo", "Describe your dating red flag in one sentence", 1, "spicy"],
    ["table", "Take 1 shot if you have ever sung loudly in the shower", 1, "chill"],
    ["table", "Take 1 shot if you have ever pretended to be busy to avoid plans", 1, "chill"],
    ["table", "Take 2 shots if you have ever laughed so hard you cried at the wrong moment", 2, "chill"],
    ["table", "Take 1 shot if you have ever sent a text to the wrong chat", 1, "chaos"],
    ["table", "Take 2 shots if you have ever tripped in public and pretended it was a dance move", 2, "chaos"],
    ["table", "Take 1 shot if you have ever eaten a meal standing over the sink", 1, "chaos"],
    ["table", "Take 2 shots if you have ever fallen asleep during a party", 2, "chaos"],
    ["table", "Take 1 shot if you have ever forgotten someone's name mid-conversation", 1, "chaos"],
    ["table", "Take 1 shot if you have ever checked your ex's profile this month", 1, "spicy"],
    ["table", "Take 2 shots if you have ever sent a text you immediately deleted", 2, "spicy"],
    ["table", "Take 3 shots if you have ever had a crush on a friend's partner", 3, "spicy"],
    ["table", "Take 2 shots if you have ever kissed someone and immediately told your best friend", 2, "spicy"],
  ],
);

/* -------------------------------------------------------------------------- */
/* Exports                                                                    */
/* -------------------------------------------------------------------------- */

export const DOORDRINK_BUILTIN_PACKS: ContentPackFull<DoOrDrinkCard>[] = [
  NAIJA_CHILL_PACK,
  NAIJA_CHAOS_PACK,
  NAIJA_SPICY_PACK,
  GLOBAL_PACK,
];

export const DOORDRINK_BUILTIN_PACK_IDS = DOORDRINK_BUILTIN_PACKS.map((pack) => pack.id);
