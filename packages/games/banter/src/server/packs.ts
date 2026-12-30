import type { BanterPrompt, BanterRoundType, ContentPackFull } from "@raucous/shared";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

const BANTER_GAME_ID = "banter";

interface PromptGroup {
  category: string;
  prompts: readonly string[];
}

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  roundType: BanterRoundType,
  groups: readonly PromptGroup[],
): ContentPackFull<BanterPrompt> {
  const items: BanterPrompt[] = [];
  let counter = 0;
  for (const group of groups) {
    for (const prompt of group.prompts) {
      counter += 1;
      items.push({
        id: `${id}-${String(counter).padStart(2, "0")}`,
        prompt,
        category: group.category,
        roundType,
      });
    }
  }
  return {
    id,
    gameId: BANTER_GAME_ID,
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
/* 1. Lagos & Everyday Madness (45)                                           */
/* -------------------------------------------------------------------------- */

const LAGOS_PACK = buildPack(
  "builtin-banter-lagos",
  "Lagos & Everyday Madness",
  "Danfo conductors, NEPA surprises, Third Mainland Bridge traffic and the glorious chaos of everyday Lagos.",
  "Naija Banter",
  "standard",
  [
    {
      category: "Lagos Life",
      prompts: [
        "POV: You paid ₦45k for pasta on VI and the waiter brings three strands. Your first words:",
        "Your Lagos house agent calls a tiny room with no window '______'.",
        "The Ikeja Electric bill arrived and my blood pressure immediately ______.",
        "Lagos landlords ask for two years' rent upfront, then send this as your welcome gift:",
        "The security man at the estate salutes you every morning until ______.",
        "You finally arrive in Lekki Phase 1 and realize your entire net worth is ______.",
        "The compound generator starts singing at 2am and everyone suddenly becomes ______.",
        "A Lagos party is only officially lit when the small chops tray does ______.",
      ],
    },
    {
      category: "NEPA & Power",
      prompts: [
        "NEPA brought light just long enough for ______.",
        "You screamed 'UP NEPA!' so loudly that even the transformer did ______.",
        "The one socket in the house that works is reserved strictly for ______.",
        "How to tell your generator is about to rest in peace:",
      ],
    },
    {
      category: "Traffic & Danfo",
      prompts: [
        "Lagos traffic on Third Mainland Bridge gave me enough time to ______.",
        "The Danfo conductor refused to give you ₦200 change, so you told him ______.",
        "A Danfo conductor can squeeze sixteen passengers into a fourteen-seater and still find room for ______.",
        "You told the okada man 'I'm in a hurry' and he replied ______.",
        "Bolt cancelled after twenty minutes, so my new transport plan became ______.",
        "The LASTMA officer waved you down and asked a question no driver ever wants to hear:",
      ],
    },
    {
      category: "Abuja & Soft Life",
      prompts: [
        "Soft life in Abuja is when your Bolt arrives before ______.",
        "Wuse 2 girls cannot date a man who doesn't know the difference between ______.",
        "The Abuja House of Representatives cafeteria ran out of budget right after ______.",
        "You know a guy is truly doing soft life when his hand sanitizer smells like ______.",
        "Abuja traffic jams last only four minutes, but the drama at the gate lasts till ______.",
        "My 'quiet weekend in Abuja' turned into ______.",
      ],
    },
    {
      category: "Street Hustle & Market",
      prompts: [
        "Balogun Market trader saw your budget and immediately switched to ______.",
        "The barber said 'I know what you want' and gave me a haircut shaped like ______.",
        "The suya seller asked 'Yaji or no yaji?' — the correct answer is always ______.",
        "POS agent said 'network is bad' right after looking at ______.",
        "Mama put doesn't measure her rice with a plate — she measures it with ______.",
        "The mechanic sucked his teeth and said 'Oga, it's not the engine' — it was actually ______.",
      ],
    },
    {
      category: "Adulting, Office & New Flats",
      prompts: [
        "You finally moved into your own flat and the first thing to break was ______.",
        "Your first day at a Lagos office and the 'company bus' turned out to be ______.",
        "The office generator died during the CEO's speech, so the IT guy stood up and announced ______.",
      ],
    },
    {
      category: "Parties & Owambe",
      prompts: [
        "A Lagos 'small get-together' invitation quickly turned into ______.",
        "The DJ at the owambe ran out of Afrobeats and pulled out ______.",
      ],
    },
    {
      category: "Transport & Gadgets",
      prompts: [
        "You tapped 'confirm' on the ride app and the driver immediately called to ask ______.",
        "The man selling 'one thousand, one thousand' opened his box and it was actually ______.",
        "The Computer Village guy said 'Oga, it's original' — that was the exact moment you noticed ______.",
      ],
    },
    {
      category: "Compound, Church & Cousins",
      prompts: [
        "Every Nigerian home has one plastic chair that is reserved strictly for ______.",
        "Saturday morning in the compound means the neighbour's speaker is already playing ______.",
        "You tried explaining Lagos traffic to a foreign colleague and ended up describing ______.",
        "Church 'short service' ended right after ______.",
        "Your cousin came to Lagos for 'two weeks' and is still here because ______.",
        "NEPA took the light during the second half and the whole viewing centre did ______.",
        "The passport office opened a 'fast track' lane, and the fastest thing about it was ______.",
      ],
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Nigerian Parents & Aunties (45)                                         */
/* -------------------------------------------------------------------------- */

const HOME_PACK = buildPack(
  "builtin-banter-home",
  "Nigerian Parents & Aunties",
  "Mummy's freezer, Daddy's 2am questions, Aunty's silent judgment and family WhatsApp group drama.",
  "Naija Banter",
  "standard",
  [
    {
      category: "Nigerian Mums",
      prompts: [
        "Mummy said, 'We’re leaving the party now.' Translation: ______.",
        "You opened the ice-cream tub in Mummy's freezer and found something even worse than stew:",
        "Mummy said 'I'm not angry' while vigorously doing ______.",
        "Her cane was actually a piece of art — Mummy kept it behind the door for ______.",
        "Mummy's favourite punishment was making you sit in the parlour and ______.",
        "Nigerian mums can smell a lie from the kitchen and hear a phone vibrate from ______.",
        "Mummy packed eba and soup for you to travel with through three airports because ______.",
      ],
    },
    {
      category: "Nigerian Dads",
      prompts: [
        "Worst excuse to tell a Nigerian dad when you walk in at 2:14am:",
        "Nigerian dad picked up the remote and said 'Let me show you something on the news' — it was about ______.",
        "Dad said 'I've been paying your school fees' as if that explained ______.",
        "A Nigerian dad's version of a hug is ______.",
        "Dad refused to let you use the AC, so the whole family invented ______.",
        "When Dad says 'We'll see' about your trip, it actually means ______.",
      ],
    },
    {
      category: "Aunties & Uncles",
      prompts: [
        "Aunty said she’s not judging your outfit. Her eyes said ______.",
        "Uncle at the party leaned in close and asked 'So when are we eating your rice?' — your reply:",
        "Aunty's prayer for you was so aggressive that you had to ______.",
        "The Aunty who says 'I'm only saying this for your own good' was about to announce ______.",
        "Uncle Bola made it bold to tell the whole family that his son is now ______.",
        "Aunty came to 'visit' and left with your new ______.",
      ],
    },
    {
      category: "Family WhatsApp & Cousins",
      prompts: [
        "The family WhatsApp group went dead silent after Cousin posted ______.",
        "Grandma typed 'Good morning everyone' in the family chat and accidentally attached ______.",
        "Your cousin posted a motivational quote at 5am, and the first reply was ______.",
        "Uncle sent 47 voice notes in one afternoon, and the last one was actually about ______.",
        "Someone in the family WhatsApp group changed the group name to ______.",
        "The cousin who promised to send you money on Monday now has a cover story for ______.",
      ],
    },
    {
      category: "School & Boarding House",
      prompts: [
        "The boarding-school hostel prefect found your contraband stash and said ______.",
        "Your housemaster scrolled through your phone and suddenly arrived at ______.",
        "The teacher asked a question you didn't know, so you answered with ______.",
        "The school bus dropped you at the gate and your father's face said ______.",
        "The class clown opened his mouth during assembly, and the entire block did ______.",
      ],
    },
    {
      category: "Mummy & Daddy Logic",
      prompts: [
        "The exact moment Mummy switches to native language in public is when you know ______.",
        "Mummy's 'small errand' to the shop came back with a receipt long enough to ______.",
        "Dad's advice before any trip is always one sentence: ______.",
        "The first thing Dad checks when you buy a new phone is ______.",
        "Nigerian parents never say 'I love you' — instead they show up with ______.",
      ],
    },
    {
      category: "Aunties, Uncles & Cousins",
      prompts: [
        "The Aunty from the village arrived unannounced and brought with her ______.",
        "Uncle's 'I know someone who can help you' contact turned out to be ______.",
        "The cousin who is 'doing well abroad' came home and was actually doing ______.",
      ],
    },
    {
      category: "Family WhatsApp & Visits",
      prompts: [
        "The family WhatsApp group's morning broadcast is always a picture of ______.",
        "When you leave the family group chat, the first message you get is always ______.",
        "Sunday afternoon visitors arrived exactly when Mummy's soup was ______.",
        "The Christmas rice pot had to be guarded at all times because of ______.",
      ],
    },
    {
      category: "Boarding School & Report Cards",
      prompts: [
        "Boarding school lights-out was at 9pm, which is when the real business of ______ began.",
        "The hostel 'senior' demanded your provisions and left you with ______.",
        "The teacher's report card comment 'He is intelligent but ______' followed you for years.",
      ],
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. Love, Talking Stages & Soft Life (45)                                   */
/* -------------------------------------------------------------------------- */

const DATING_PACK = buildPack(
  "builtin-banter-dating",
  "Love, Talking Stages & Soft Life",
  "Talking stages, first dates, Detty December romances and the soft life you can almost afford.",
  "Naija Banter",
  "standard",
  [
    {
      category: "Talking Stages",
      prompts: [
        "The quickest way to end a Lagos talking stage in one text:",
        "They replied 'Lol' to your three-paragraph message, so your thumb hovered over ______.",
        "Talking stage rule #1: never send ______ while your phone is charging.",
        "He said 'I'm not looking for anything serious' at 10:12pm, then sent you ______.",
        "The talking stage entered rehab when she started checking ______.",
        "Your situationship asked what you two are, and you suddenly became ______.",
        "How to know the talking stage is officially over without checking your phone:",
      ],
    },
    {
      category: "First Dates & Situationships",
      prompts: [
        "Dad heard your date's job title and started the interrogation with ______.",
        "They said 'I'm outside' on a first date — what they actually meant:",
        "Your first date ordered jollof and asked for a separate bill — your next move:",
        "He wore a laptop bag to the restaurant and introduced it as ______.",
        "The date said 'I'm spontaneous' and then spent forty minutes picking ______.",
        "Your ex said 'I've changed', but the first thing they said was ______.",
        "Your partner introduced you to their friends as ______.",
      ],
    },
    {
      category: "Soft Life & Money Moves",
      prompts: [
        "What your bank app silently thinks when you order another round at the lounge:",
        "Soft life is when you can afford to send a 'No' text without symptoms of panic.",
        "Your account balance after 'one small outing' has a way of whispering ______.",
        "Date night budget was ₦20k, but the receipt printed ______.",
        "You know your salary has entered when you start ordering ______ in a restaurant.",
        "The filter that makes everyone look rich on Instagram is actually just ______.",
        "Your financial adviser said to invest for the future, so you bought ______.",
        "Soft life without my money going in is like ______.",
      ],
    },
    {
      category: "Detty December & Lagos Nights",
      prompts: [
        "A Detty December romance lasted 11 days. The breakup text said ______.",
        "Detty December is simply Lagos traffic with a DJ and a budget for ______.",
        "The glow-up from January to December is real: in January you were ______.",
        "Your friend promised you 'one drink' on December 27, and the next thing you knew ______.",
        "Detty December ended faster than ______.",
        "By January 2, everybody's Detty December plot twist was ______.",
        "Lagos nightlife at 4am: everyone is dancing like nobody's watching and looking like ______.",
        "The afterparty didn't settle until the DJ shouted, 'If you're not tired, buy me ______!'",
      ],
    },
    {
      category: "Modern Love & Dates",
      prompts: [
        "Your partner posted a photo of the two of you and your first instinct was to check ______.",
        "The moment your date starts checking their phone under the table, you know they are doing ______.",
        "The soft life is real the day your partner says 'don't worry about it' about ______.",
        "Valentine's Day in Lagos is really just Surulere traffic and ______.",
      ],
    },
    {
      category: "Long Distance & Weddings",
      prompts: [
        "Lagos-to-London long distance survived the time zones and finally died over ______.",
        "Their wedding invite said '______ plus one' and you immediately started checking your contacts.",
        "The couple wearing matching outfits at an owambe is announcing to the world that ______.",
        "The first trip together always reveals which of you cannot ______.",
      ],
    },
    {
      category: "Meeting the Parents & Breakups",
      prompts: [
        "Your partner's mum called you 'my in-law' for the first time and you nearly ______.",
        "Meeting their parents went perfectly until somebody brought up ______.",
        "The relationship ended the moment they replied to 'I miss you' with ______.",
        "Your ex walked into the party and the DJ immediately played ______.",
      ],
    },
    {
      category: "Talking Stages & Couple Culture",
      prompts: [
        "Asking someone to be your official girlfriend in Lagos costs at least ______.",
        "The couple's WhatsApp group chat name three months into dating is always ______.",
        "If a Lagos aunty described your love language, she would call it '______'.",
      ],
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. Grand Finale Showdowns (30) — double-points All-In finale               */
/* -------------------------------------------------------------------------- */

const FINAL_PACK = buildPack(
  "builtin-banter-final",
  "Grand Finale Showdowns",
  "Thirty iconic all-in prompts for the double-points Grand Finale. No hiding, no mercy.",
  "Naija Banter",
  "final",
  [
    {
      category: "Big Finale Energy",
      prompts: [
        "The new 11th Commandment specifically for Nigerian house parties:",
        "If Nigeria won the World Cup tomorrow, the very first thing that happens on Lagos streets:",
        "The real reason the DJ played one Afrobeats track and Uncle's knees immediately gave up:",
        "What is actually inside the biggest cooler at every Nigerian wedding:",
        "The official handshake of the guy who just got his visa approval:",
        "The most Naija way to announce that you have finally paid off your debt:",
        "If a genie granted me one wish, but with a Detty December deadline, I'd wish for ______.",
      ],
    },
    {
      category: "Nollywood & Pop Culture",
      prompts: [
        "Pitch a 2026 Nollywood blockbuster in one chaotic sentence:",
        "The film title for a Nollywood sequel about a man who owes rent:",
        "The award-winning Afrobeats song that would actually describe your blood pressure at a family meeting:",
        "A Nollywood actor just took a dramatic pause before dropping a life-changing truth; he said ______.",
        "The reality show where all the contestants are Nigerian aunties changes by the third episode when ______.",
        "Why the Nigerian superhero movie was banned in cinemas:",
        "New Lagos podcast title that every commuter will download immediately:",
      ],
    },
    {
      category: "Chaos & What-Ifs",
      prompts: [
        "If NEPA gave out loyalty points, my family's upcoming redemption is ______.",
        "The only thing strong enough to survive a Nigerian relative's 'I gave birth to you' speech:",
        "In the horror movie titled *Mummy's Voice*, the scariest line is ______.",
        "If your bank account could speak out loud at the wedding reception, it would announce ______.",
        "A Nigerian dad's Wikipedia page would list his main superpowers as ______.",
        "Imagine the whole country agreed to be stuck in a single week of traffic — it would turn into ______.",
      ],
    },
    {
      category: "Big Finale Energy II",
      prompts: [
        "The official Lagos anthem for a Monday morning begins: ______.",
        "You are handed the microphone at the afterparty and your only sentence is ______.",
        "The most Nigerian thing you could announce at an international summit: ______.",
        "A new law made it compulsory for every Nigerian wedding to include ______.",
        "The sentence that ends every Nigerian argument about money is always: ______.",
      ],
    },
    {
      category: "Family & Pop Culture Finale",
      prompts: [
        "If your family's WhatsApp group were a court case, the judge would declare ______.",
        "How to win any argument at a Nigerian family meeting: ______.",
        "A Lagos superhero's only superpower is ______.",
      ],
    },
    {
      category: "Chaos & What-Ifs II",
      prompts: [
        "The most dramatic Nigerian exit ever seen was the day someone ______.",
        "You are given one minute on national TV to fix Nigeria; you begin by ______.",
      ],
    },
  ],
);


/* -------------------------------------------------------------------------- */
/* 5. Global Party Captions (45)                                              */
/* -------------------------------------------------------------------------- */

const GLOBAL_PACK = buildPack(
  "builtin-banter-global",
  "Global Party Captions",
  "Universal fill-in-the-blank and POV prompts for any room on earth: awkward meetings, group chat chaos, dating apps, airports, roommates and family dinners.",
  "Global Banter",
  "standard",
  [
    {
      category: "Work Meetings",
      prompts: [
        "That meeting could have been an email, but instead we spent forty minutes on ______.",
        "The boss said 'let's circle back' and everyone in the call immediately ______.",
        "My camera was off during the standup, which is how I got away with ______.",
        "The coworker who says 'quick question' has never once asked a question shorter than ______.",
        "The only slide nobody read in the quarterly deck was titled ______.",
      ],
    },
    {
      category: "Group Chats",
      prompts: [
        "The group chat went silent the moment someone posted ______.",
        "You know the group chat is dead when the last message is ______.",
        "Someone added your ex to the group chat by accident and the first reply was ______.",
        "The friend who types 'on my way' is currently doing ______.",
        "The most chaotic thing to accidentally send to the wrong group chat:",
      ],
    },
    {
      category: "Dating Apps",
      prompts: [
        "Their dating profile said 'fluent in sarcasm', and their first message was ______.",
        "The fastest way to unmatch with someone in under ten seconds:",
        "Their only photo was a gym mirror selfie, and the caption under it read ______.",
        "The date was going so well until they said they were 'really into ______'.",
        "Dating app bio: 'Looking for someone who can ______.'",
      ],
    },
    {
      category: "Airport Chaos",
      prompts: [
        "The gate agent announced a six-hour delay and the whole terminal instantly became ______.",
        "The passenger who claps when the plane lands is also the one who ______.",
        "I paid extra for priority boarding and my only reward was ______.",
        "Security opened my suitcase and found ______.",
        "The pilot's voice came over the intercom just before takeoff and said ______.",
      ],
    },
    {
      category: "Roommates",
      prompts: [
        "My roommate left a sticky note on the fridge that simply said ______.",
        "The dishes have been in the sink so long they have officially started ______.",
        "My roommate's 3am cooking smells like ______.",
        "We agreed on a cleaning schedule, which lasted exactly until ______.",
        "The weirdest thing my roommate has ever borrowed without asking:",
      ],
    },
    {
      category: "Family Dinners",
      prompts: [
        "Grandma asked who was dating anyone, and the whole table suddenly got very interested in ______.",
        "The moment someone mentioned politics at dinner, Uncle reached for ______.",
        "The kid's table is officially the best table because that's where ______.",
        "Someone said 'I'm not hungry' and then ate ______.",
        "The family group photo took eleven attempts because somebody kept ______.",
      ],
    },
    {
      category: "Gym, Brunch & Deliveries",
      prompts: [
        "My gym membership has been active for eight months and my only exercise is ______.",
        "My food delivery driver dropped the bag on the doorstep and simply said ______.",
        "Brunch is at 11am, which means the table is not seated until ______.",
      ],
    },
    {
      category: "Everyday Tech & Customer Service",
      prompts: [
        "The supermarket self-checkout machine has one job, and it is ______.",
        "Customer service said my call was 'important' and then played ______.",
        "The AI assistant apologised for its mistake by saying ______.",
        "My streaming service saw me fall asleep and offered me ______.",
      ],
    },
    {
      category: "Neighbours, Kitchens & Gifts",
      prompts: [
        "The neighbour upstairs is doing renovations again, which is how I know ______.",
        "My fridge has one mystery jar from last year and it is officially ______.",
        "The gift I brought to the dinner party looked expensive until ______.",
      ],
    },
    {
      category: "Weddings, Trips & Pop Culture",
      prompts: [
        "The most awkward part of any wedding is always ______.",
        "A group holiday spreadsheet goes off the rails the moment someone adds ______.",
        "The hotel breakfast buffet is a competition and the first event is ______.",
        "The scariest thing in any horror film is actually just ______.",
        "Your 'out of office' reply was supposed to sound professional but ended up saying ______.",
      ],
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* 6. Global Grand Finale (25) — double-points All-In finale                  */
/* -------------------------------------------------------------------------- */

const GLOBAL_FINAL_PACK = buildPack(
  "builtin-banter-global-final",
  "Global Grand Finale",
  "Twenty-five punchy universal prompts for the double-points All-In finale. Last chance to steal the crown.",
  "Global Banter",
  "final",
  [
    {
      category: "Finale Chaos",
      prompts: [
        "The final boss of adulthood is not taxes — it's ______.",
        "If your life had a title card at the start of every Monday, it would read ______.",
        "The most truthful thing a fortune cookie has ever told you:",
        "You get one superpower, but it only works while ______.",
        "The official sport of the internet is ______.",
      ],
    },
    {
      category: "What-I-Actually-Mean",
      prompts: [
        "When I say 'I'm five minutes away', I actually mean ______.",
        "When someone says 'no pressure', the pressure is now officially ______.",
        "Translation of 'we need to talk': ______.",
        "The real reason you got left on read for three days:",
        "What 'I'm fine' means, ranked by how much trouble you're actually in:",
      ],
    },
    {
      category: "Pitch It",
      prompts: [
        "Pitch a reality show about your closest friends in one chaotic sentence:",
        "You've been handed a million dollars to invent the dumbest possible holiday; describe it:",
        "A new phone notification sound that would ruin everyone's day:",
        "Design the worst possible group costume for five friends:",
        "The one thing every hotel lobby needs, according to you:",
      ],
    },
    {
      category: "Finale Chaos II",
      prompts: [
        "Every award show needs a new category: 'Most Likely To ______.'",
        "The last thing you want to hear at 3am in a hotel is ______.",
        "You must survive one full day without your phone. The first hour involves ______.",
        "The official warning label on my personality would read: 'Caution: may ______.'",
      ],
    },
    {
      category: "What-I-Actually-Mean II",
      prompts: [
        "The one text you should never send after midnight is ______.",
        "The most honest answer to 'where do you see yourself in five years?' is ______.",
        "The last thing you would say if you were stranded on a desert island with your ex: ______.",
      ],
    },
    {
      category: "Pitch It II",
      prompts: [
        "You have ten seconds to convince a stranger to hand over a million dollars. Your opening line: ______.",
        "You get to invent the last public holiday of the year — it is called ______.",
        "A new sport just got approved for the Olympics and its only rule is ______.",
      ],
    },
  ],
);

/* -------------------------------------------------------------------------- */
/* Export                                                                     */
/* -------------------------------------------------------------------------- */

export const BANTER_BUILTIN_PACKS: ContentPackFull<BanterPrompt>[] = [
  LAGOS_PACK,
  HOME_PACK,
  DATING_PACK,
  FINAL_PACK,
  GLOBAL_PACK,
  GLOBAL_FINAL_PACK,
];

export const BANTER_BUILTIN_PACK_IDS = BANTER_BUILTIN_PACKS.map((pack) => pack.id);
