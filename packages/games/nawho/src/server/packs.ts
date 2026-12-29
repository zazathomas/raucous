import type { ContentPackFull, NaWhoPrompt, NaWhoSpice } from "@raucous/shared";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

const NAWHO_GAME_ID = "nawho";

type PromptEntry = readonly [prompt: string, category: string, spice?: NaWhoSpice];

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  spice: NaWhoSpice,
  entries: readonly PromptEntry[],
): ContentPackFull<NaWhoPrompt> {
  return {
    id,
    gameId: NAWHO_GAME_ID,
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
      prompt: entry[0],
      category: entry[1],
      spice: entry[2] ?? spice,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Chill & Relatable                                                       */
/* -------------------------------------------------------------------------- */

const CHILL_PACK = buildPack(
  "builtin-nawho-chill",
  "Chill & Relatable",
  "Everyday Nigerian habits, family group chats, work hustle and suspicious punctuality.",
  "Na Who? (Naija)",
  "chill",
  [
    ["Say \"I'm five minutes away\" while still choosing an outfit", "Punctuality"],
    ["Send \"Good morning family\" to the WhatsApp group before 6am", "Family & WhatsApp"],
    ["Be asked to lead opening prayer because they look spiritual", "Church & Community"],
    ["Forward a 12-minute voice note without listening to the last 11 minutes", "Family & WhatsApp"],
    ["Keep an ice-cream container full of stew in the freezer", "Food & Kitchen"],
    ["Reply \"I'm coming\" and still be in bed 45 minutes later", "Punctuality"],
    ["Have 47 unread messages in the family group and zero plans to read them", "Family & WhatsApp"],
    ["Reheat yesterday's rice and call it \"fried rice\"", "Food & Kitchen"],
    ["Take a \"quick nap\" that ends at 9pm", "Everyday Habits"],
    ["Laugh at their own joke before finishing it", "Friendships"],
    ["Reach for the bill only after someone else has already picked it up", "Money & Adulting"],
    ["Start a new series at 11pm and promise \"just one episode\"", "Everyday Habits"],
    ["Forget someone's name mid-introduction and still smile through it", "Friendships"],
    ["Have a chair in their room that has never held a human, only clothes", "Everyday Habits"],
    ["Say \"let me be on my way\" and then go and take a shower", "Punctuality"],
    ["Screenshot a funny chat and send it to a different group chat", "Family & WhatsApp"],
    ["Fall asleep during a movie they personally selected", "Everyday Habits"],
    ["Tell the barber \"just a little off the top\" and come back looking brand new", "Everyday Habits"],
    ["Know exactly what they want for lunch, then order the same thing as everyone else", "Food & Kitchen"],
    ["Keep expired medicine in a cupboard \"just in case\"", "Everyday Habits"],
    ["Be the family member who actually answers phone calls", "Family & WhatsApp"],
    ["Say \"I don't like gossip\" and then ask for the full gist", "Friendships"],
    ["Budget their salary in their head and lose track at pure water", "Money & Adulting"],
    ["Attend a virtual meeting in a fire outfit and pajama trousers", "Work & Hustle"],
    ["Ask \"who is hungry?\" knowing full well they are the hungry one", "Food & Kitchen"],
    ["Have a cousin who is \"almost a doctor\" in every conversation", "Family & WhatsApp"],
    ["Set five alarms and sleep through all of them", "Punctuality"],
    ["Say \"abeg let's not go there\" and then go there", "Friendships"],
    ["Use the calculator app to work out how many days old they are", "Everyday Habits"],
    ["Bring snacks to a party and guard them like national treasury", "Food & Kitchen"],
    ["Put their phone on DND and still check it every two minutes", "Everyday Habits"],
    ["Say \"I'm not drinking tonight\" and end up holding a glass", "Friendships"],
    ["Tell their parents the wifi is broken to avoid a video call", "Family & WhatsApp"],
    ["Be suspicious of anyone who calls without sending a message first", "Family & WhatsApp"],
    ["Have a side hustle that exists only in their notes app", "Work & Hustle"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Lagos & Naija Chaos                                                     */
/* -------------------------------------------------------------------------- */

const NAIJA_PACK = buildPack(
  "builtin-nawho-naija",
  "Lagos & Naija Chaos",
  "Owambe survival, Danfo conductors, NEPA wahala, japa plans and Detty December madness.",
  "Na Who? (Naija)",
  "chaos",
  [
    ["Arrive 3 hours late to an Owambe and still ask for takeaway Jollof", "Owambe Survival"],
    ["Leave an Owambe with three takeaway packs and insist \"they gave it to me\"", "Owambe Survival"],
    ["Collect aso-ebi then mysteriously develop another commitment on party day", "Owambe Survival"],
    ["Argue with a Lagos bus conductor and actually win", "Lagos Streets"],
    ["Japa quietly and only post from Heathrow", "Japa & Abroad"],
    ["Start the generator then discover there's no fuel", "NEPA & Power"],
    ["Shout \"NEPA! NEPA!\" half a second after the light comes back", "NEPA & Power"],
    ["Know the exact time the light usually goes off and still get caught in the bathroom", "NEPA & Power"],
    ["Dance on stage to spray the celebrant, then find themselves on the DJ's Instagram", "Owambe Survival"],
    ["Fight for the last piece of party Jollof like it's a national assignment", "Food"],
    ["Take a 25kg bag of rice to an Owambe \"for the family\"", "Owambe Survival"],
    ["Buy something in Dolphin Estate and have it \"delivered from Lekki\" in traffic", "Lagos Streets"],
    ["Navigate Third Mainland Bridge at 5pm and still claim \"I'm almost there\"", "Lagos Streets"],
    ["Ask a Danfo conductor \"how much to Yaba?\" and hear a price that offends the ancestors", "Lagos Streets"],
    ["Have a plug for literally everything", "Lagos Streets"],
    ["Send \"Where is the food?\" before the bride has even arrived", "Owambe Survival"],
    ["Plan Detty December with 12 events and actually attend 4", "Holiday Chaos"],
    ["Land in Lagos and make a suya spot the first stop before the house", "Food"],
    ["Say \"Japa is not for everybody\" while refreshing the visa result page", "Japa & Abroad"],
    ["Order from a Lagos restaurant, pay for express delivery, and eat at 11pm", "Lagos Streets"],
    ["Tell the mechanic \"just check am small\" and pay half the bike's worth", "Hustle"],
    ["Serve dinner to guests, then serve them \"small rice\" again when they linger", "Food"],
    ["Wear a full winter coat from Lekki to the airport and melt on arrival", "Japa & Abroad"],
    ["Bring a cooler of drinks to a party where they know the host", "Owambe Survival"],
    ["Call their aunty \"Mummy\" for two seconds and watch her become the DJ of the conversation", "Family"],
    ["Wash their car for 20 minutes and watch it rain immediately", "Everyday Naija"],
    ["Spend an hour explaining \"abeg I no dey Lagos, Lagos is not like that\"", "Lagos Streets"],
    ["Have a generator mechanic on speed dial", "NEPA & Power"],
    ["Start dancing Zazu before the MC has even announced the couple", "Owambe Survival"],
    ["Buy fuel in a two-litre bottle and carry it like treasure", "NEPA & Power"],
    ["Collect the celebrant's cake crumbs in a plastic bag for home", "Owambe Survival"],
    ["Check the flight price to Lagos 40 times and never book", "Japa & Abroad"],
    ["Tell a conductor \"I get change\" and then show him only ₦1,000 notes", "Lagos Streets"],
    ["Have a cousin's wedding make them more famous than the couple", "Owambe Survival"],
    ["Play \"Yahoo boys\" jokes in the group chat then get nervous when the network drops", "Everyday Naija"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. Spicy Table Shakers                                                     */
/* -------------------------------------------------------------------------- */

const SPICY_PACK = buildPack(
  "builtin-nawho-spicy",
  "Spicy Table Shakers",
  "Dating red flags, talking stages, group-chat drama, bill dodging and chaotic nights out.",
  "Na Who? (Naija)",
  "spicy",
  [
    ["Mysteriously vanish to the restroom when the bill lands", "Money Moves"],
    ["Have 4 active talking stages and call themselves \"single\"", "Talking Stages"],
    ["Ghost someone for 3 weeks then reply \"sorry I was offline\"", "Dating & Red Flags"],
    ["Claim soft life on Instagram while eating soaked garri at home", "Soft Life"],
    ["Fall in love during Detty December and forget their name by January 5th", "Dating & Red Flags"],
    ["Ask the waiter \"is the bill coming together?\" with full eye contact", "Money Moves"],
    ["Have a screenshot folder dedicated to receipts for future arguments", "Group Chat Drama"],
    ["Leave the group chat, return, and immediately act like nothing happened", "Group Chat Drama"],
    ["Call their ex \"my friend\" while flipping their phone face down", "Dating & Red Flags"],
    ["Spend 2 hours getting dressed for a plan that gets cancelled by them", "Nights Out"],
    ["Start a new relationship and delete all their exes from Instagram within 24 hours", "Dating & Red Flags"],
    ["Reply \"I'm actually so down for anything\" and then veto every option", "Nights Out"],
    ["Know exactly who the \"friend\" calling at 11pm is", "Dating & Red Flags"],
    ["Bring a whole new person to the group hangout and introduce them as \"my person\"", "Group Chat Drama"],
    ["Claim they're not on social media and post a story in under 10 minutes", "Soft Life"],
    ["Have a \"private\" finsta with more followers than their main account", "Soft Life"],
    ["Text \"we need to talk\" and then say \"nothing, just wanted to hear your voice\"", "Dating & Red Flags"],
    ["Split the bill 60/40 because \"I didn't drink anything\"", "Money Moves"],
    ["Pay the bill with someone else's card they \"borrowed\"", "Money Moves"],
    ["Ask what time everyone is going out and then arrive when the club is closing", "Nights Out"],
    ["Go on a date and end up on a group chat live commentary call", "Group Chat Drama"],
    ["Be the first to scream \"let's go out!\" and the first to leave at 11:30pm", "Nights Out"],
    ["Unfollow and re-follow someone so they notice, then blame the algorithm", "Dating & Red Flags"],
    ["Say \"I'm so broke this month\" and then post from a new restaurant", "Soft Life"],
    ["Keep a spare toothbrush at someone's apartment and call it \"just in case\"", "Dating & Red Flags"],
    ["Know everyone's tea and only serve it in small chunks to stay relevant", "Group Chat Drama"],
    ["Be the one who says \"I'm over him\" and then ask for his new girl's profile", "Dating & Red Flags"],
    ["Order a starter for the table and then guard it like it's personal", "Money Moves"],
    ["Have a playlist for a relationship that ended two years ago", "Dating & Red Flags"],
    ["Bring a \"plus one\" nobody has met, who leaves before the group photo", "Group Chat Drama"],
    ["Take 386 photos at dinner and post the one where the bill is out of frame", "Soft Life"],
    ["Say \"I'm not looking for anything serious\" while opening a shared notes list", "Dating & Red Flags"],
    ["Claim \"I'm the group's therapist\" and then screenshot the session", "Group Chat Drama"],
    ["Go out with ₦5,000 and somehow pay for everyone", "Nights Out"],
    ["Ask \"are we still on?\" and then suggest a whole new plan", "Talking Stages"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. Global Party Mix                                                        */
/* -------------------------------------------------------------------------- */

const GLOBAL_PACK = buildPack(
  "builtin-nawho-global",
  "Global Party Mix",
  "Universal friendships, work habits, travel chaos, dating red flags & nights out — playable anywhere in the world.",
  "Global Party",
  "chaos",
  [
    ["Say \"I'm five minutes away\" while still looking for their shoes", "Punctuality", "chill"],
    ["Set six alarms and sleep through every single one", "Punctuality", "chill"],
    ["Reply \"on my way\" while still in the shower", "Punctuality", "chill"],
    ["Have a to-do list they have not touched since January", "Everyday Habits", "chill"],
    ["Order the same meal everywhere and call themselves adventurous", "Food & Drink", "chill"],
    ["Reheat leftovers and proudly call it \"meal prep\"", "Food & Drink", "chill"],
    ["Watch a show with subtitles and still ask what just happened", "Everyday Habits", "chill"],
    ["Leave the group chat on read for a week and return with a meme", "Group Chat", "chill"],
    ["Answer \"how are you?\" with a 10-minute story", "Friendships", "chill"],
    ["Ask for the wifi password before saying hello", "Everyday Habits", "chill"],
    ["Have a folder of screenshots titled \"important\" with no system", "Everyday Habits", "chill"],
    ["Bring a reusable water bottle everywhere and never drink from it", "Everyday Habits", "chill"],
    ["Volunteer to plan the trip and book nothing until the night before", "Travel Chaos", "chaos"],
    ["Miss the train by 30 seconds and blame everyone else on the platform", "Travel Chaos", "chaos"],
    ["Arrive at the airport three hours early and still almost miss the flight", "Travel Chaos", "chaos"],
    ["Lose their passport in the hotel room and find it in the minibar", "Travel Chaos", "chaos"],
    ["Say \"let's split the bill\" and then order the most expensive thing", "Money & Adulting", "chaos"],
    ["Start a side hustle that lasts exactly one weekend", "Work & Hustle", "chaos"],
    ["Take on a task at work and ask for a meeting to explain it", "Work & Hustle", "chaos"],
    ["Turn their camera off in a meeting and immediately start eating", "Work & Hustle", "chaos"],
    ["Reply \"sounds good!\" to a plan and then completely forget it", "Friendships", "chaos"],
    ["Plan a night out with 12 people and confirm nobody", "Nights Out", "chaos"],
    ["Laugh so loudly in a quiet room that everybody turns around", "Friendships", "chaos"],
    ["Create a group chat for a single event and never use it again", "Group Chat", "chaos"],
    ["Get lost two streets from their own home and blame the map", "Travel Chaos", "chaos"],
    ["Have a dating app profile written entirely by their friends", "Dating & Red Flags", "spicy"],
    ["Ghost someone and later like their vacation photo", "Dating & Red Flags", "spicy"],
    ["Say \"I'm not looking for anything serious\" and then plan a weekend trip", "Dating & Red Flags", "spicy"],
    ["Keep an ex's hoodie \"for the memories\" and wear it out", "Dating & Red Flags", "spicy"],
    ["Text their crush at 1am and delete it before the morning", "Dating & Red Flags", "spicy"],
    ["Have a spreadsheet of red flags for people they have not met yet", "Dating & Red Flags", "spicy"],
    ["Leave the club without telling anyone and text \"you good?\" from bed", "Nights Out", "spicy"],
    ["Start a group-chat argument and mute the chat two messages in", "Group Chat Drama", "spicy"],
    ["Request a selfie check just to see what outfit they are wearing", "Nights Out", "spicy"],
    ["Tell the table \"what happens here stays here\" and then post the story", "Nights Out", "spicy"],
  ],
);

/* -------------------------------------------------------------------------- */
/* Exports                                                                    */
/* -------------------------------------------------------------------------- */

export const NAWHO_BUILTIN_PACKS: readonly ContentPackFull<NaWhoPrompt>[] = [
  CHILL_PACK,
  NAIJA_PACK,
  SPICY_PACK,
  GLOBAL_PACK,
];

export const NAWHO_BUILTIN_PACK_IDS: readonly string[] = NAWHO_BUILTIN_PACKS.map((p) => p.id);
