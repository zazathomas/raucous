import type { ContentPackFull, DebateTopic, Difficulty } from "@raucous/shared";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

const DEBATE_GAME_ID = "debate";

type PackEntry = readonly [
  motion: string,
  difficulty: Difficulty,
  category: string,
  context: string,
];

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  entries: readonly PackEntry[],
): ContentPackFull<DebateTopic> {
  return {
    id,
    gameId: DEBATE_GAME_ID,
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
      motion: entry[0],
      difficulty: entry[1],
      category: entry[2],
      context: entry[3],
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Spicy Hot Takes                                                         */
/* -------------------------------------------------------------------------- */

const CONTROVERSIAL_PACK = buildPack(
  "builtin-debate-controversial",
  "Spicy Hot Takes",
  "Fiery takes on dating, friendships, social etiquette, and everyday modern chaos.",
  "Controversial & Hot Takes",
  [
    // Dating & Relationships
    [
      "'All men are scum' is just a meme — modern dating culture is equally chaotic on both sides",
      "hard",
      "Dating & Gender Wars",
      "Is it a fair joke, or are both sides dodging accountability?",
    ],
    [
      "Splitting the bill equally on a first date is the only fair move",
      "medium",
      "First Dates",
      "Who asked, who paid, and who is quietly judging the receipt?",
    ],
    [
      "Dating a friend's ex is fine as long as you ask for permission first",
      "hard",
      "Friendship & Dating",
      "Is a blessing enough, or is there a permanent no-fly zone?",
    ],
    [
      "Going through your partner's phone is fine if they have nothing to hide",
      "hard",
      "Trust & Privacy",
      "Is privacy suspicious, or is trust without boundaries just surveillance?",
    ],
    [
      "Ghosting is kinder than a long, awkward breakup speech",
      "medium",
      "Ghosting & Breakups",
      "Closure is nice, but silence is faster — is that mercy or cowardice?",
    ],
    [
      "Love at first sight is just attraction with a good publicist",
      "medium",
      "Crushes & Chemistry",
      "Can lightning strike in a minute, or is it just hormones writing cheques?",
    ],
    [
      "Watching the next episode without your partner is a minor betrayal",
      "medium",
      "Relationships",
      "Wait for me or start without me — which one is worse?",
    ],
    [
      "The person who did not suggest the date should offer to pay — and splitting is the fallback",
      "medium",
      "First Dates",
      "Chivalry, fairness, or just a very awkward reach for the bill?",
    ],
    [
      "Your friend's new partner does not get an automatic invite to every hangout",
      "medium",
      "Friendship & Dating",
      "Is the group a package deal or a safe space?",
    ],
    [
      "Shared dessert is romantic; sharing the last bite is a trust exercise",
      "easy",
      "Food Takes",
      "Love is measured in stolen bites.",
    ],

    // Friendship & Etiquette
    [
      "Voice notes longer than 60 seconds should be banned from every group chat",
      "easy",
      "Group Chat Chaos",
      "Is it a podcast nobody subscribed to, or a mark of true friendship?",
    ],
    [
      "Arriving 30 minutes late to a party is fashionably late, not rude",
      "medium",
      "Parties & Etiquette",
      "Is the guest of honour really on their own schedule?",
    ],
    [
      "You should never lend money to a friend unless you are ready to gift it",
      "hard",
      "Money & Friendship",
      "Is writing it off the only real friendship insurance policy?",
    ],
    [
      "Cancelling plans last minute is fine as long as your couch is winning",
      "easy",
      "Plans & Flaking",
      "Is self-care a valid excuse, or is your word your bond?",
    ],
    [
      "Group chat lurkers should be removed after 30 days of silence",
      "easy",
      "Group Chat Chaos",
      "Are they reading carefully, or just collecting receipts?",
    ],
    [
      "You should not have to say goodbye at a party — the Irish exit is polite",
      "medium",
      "Parties & Etiquette",
      "A 40-minute goodbye or a clean vanishing act?",
    ],
    [
      "Taking your shoes off in someone's house should require permission, not confidence",
      "medium",
      "Home & Hospitality",
      "Whose floor is it anyway?",
    ],
    [
      "Saying 'let's hang out soon' without setting a date is just a polite way to do nothing",
      "easy",
      "Plans & Flaking",
      "Intentions do not pay the calendar bills.",
    ],
    [
      "Birthday week is a real holiday if you are charming enough about it",
      "easy",
      "Birthdays & Etiquette",
      "One day is simply not enough for a legend.",
    ],
    [
      "Sharing a charging cable with a friend creates a binding friendship contract",
      "easy",
      "Money & Friendship",
      "Return it before the friendship expires.",
    ],

    // Everyday Modern Chaos
    [
      "Pineapple on pizza is a genuinely great topping and the haters are just loud",
      "easy",
      "Food Takes",
      "Sweet meets savoury — culinary crime or underrated genius?",
    ],
    [
      "Reclining your airplane seat all the way back is your sacred right",
      "easy",
      "Travel Etiquette",
      "Your seat, your rules — until someone's laptop is in your lap?",
    ],
    [
      "Fries are communal, and anyone guarding them is breaking the social contract",
      "easy",
      "Food Takes",
      "One fry is everyone's fry, right?",
    ],
    [
      "Double-texting is confident, not desperate",
      "medium",
      "Texting Rules",
      "Shoot your shot twice, or stay on read with dignity?",
    ],
    [
      "Playing videos out loud in public without headphones is unacceptable in every universe",
      "easy",
      "Public Behaviour",
      "Is speakerphone in public a personality flaw?",
    ],
    [
      "Read receipts have created more drama than they have ever prevented",
      "hard",
      "Texting Rules",
      "Knowledge is power, and also anxiety.",
    ],
    [
      "A group chat with more than 20 people is no longer a chat, it is a town hall",
      "medium",
      "Group Chat Chaos",
      "Who even reads all the messages anymore?",
    ],
    [
      "People who say 'I don't watch TV' are competing for an imaginary award",
      "medium",
      "Social Media & Superiority",
      "We all know you are on Netflix at midnight.",
    ],
    [
      "Texting 'k' is an act of aggression and should be treated as such",
      "easy",
      "Texting Rules",
      "One letter with a thousand meanings.",
    ],
    [
      "Brunch is just breakfast wearing expensive shoes",
      "medium",
      "Food Takes",
      "Is brunch brunching, or just overpriced eggs?",
    ],
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Tin Foil Club                                                           */
/* -------------------------------------------------------------------------- */

const CONSPIRACY_PACK = buildPack(
  "builtin-debate-conspiracy",
  "Tin Foil Club",
  "Wild rabbit holes, celebrity mysteries, aliens, and late-night theories to defend with a straight face.",
  "Conspiracy Theories",
  [
    // Celebrity Mysteries
    [
      "2Pac is still alive and living quietly off the grid",
      "easy",
      "Celebrity Mysteries",
      "The greatest comeback was never releasing an album.",
    ],
    [
      "Famous celebrities use clones and body doubles to hide the truth",
      "medium",
      "Celebrity Mysteries",
      "Look at the earlobes. Always check the earlobes.",
    ],
    [
      "Elvis never died — he just retired and is enjoying the quiet life",
      "easy",
      "Celebrity Mysteries",
      "Somewhere, a diner review is suspiciously all-shook-up.",
    ],
    [
      "The Simpsons writers actually have insider access to the future",
      "easy",
      "Pop Culture Prophecy",
      "How do they keep getting it right?",
    ],
    [
      "There is a secret cabal deciding which songs get stuck in everyone's head",
      "medium",
      "Pop Culture Prophecy",
      "One committee, one song, every single summer.",
    ],

    // Space & Aliens
    [
      "We are living inside a computer simulation",
      "medium",
      "Simulation & Tech",
      "Somebody check for lag when you drop your keys.",
    ],
    [
      "The 1969 Moon landing was staged in a studio",
      "hard",
      "Space & Aliens",
      "Stanley Kubrick, we have questions.",
    ],
    [
      "Aliens have already visited Earth and governments are covering it up",
      "medium",
      "Space & Aliens",
      "You do not travel light-years just to leave.",
    ],
    [
      "The Moon is hollow",
      "hard",
      "Space & Aliens",
      "Who turned the lights off inside?",
    ],
    [
      "Mars has a secret colony, and SpaceX is a cover story",
      "hard",
      "Space & Aliens",
      "The rover keeps losing signal in the exact same spot.",
    ],

    // Ancient Mysteries
    [
      "The lost city of Atlantis was a real advanced civilisation",
      "medium",
      "Ancient Mysteries",
      "Plato wrote it as a warning, or as a review?",
    ],
    [
      "Ancient pyramids were built with lost technology we still do not understand",
      "hard",
      "Ancient Mysteries",
      "Aliens left the blueprints and took the crane?",
    ],
    [
      "The world's oldest trees are quietly judging our life choices",
      "medium",
      "Mysterious Places",
      "They have watched centuries of bad decisions.",
    ],

    // Cryptids & Creatures
    [
      "The Loch Ness Monster is real but extremely shy",
      "easy",
      "Cryptids & Creatures",
      "The original influencer who refuses to be photographed.",
    ],
    [
      "Bigfoot is real and simply hates being photographed",
      "easy",
      "Cryptids & Creatures",
      "Thousands of blurry photos. Not one crystal clear one.",
    ],
    [
      "The Bermuda Triangle hides something scientists have not explained",
      "hard",
      "Mysterious Places",
      "Ships do not just take days off.",
    ],
    [
      "The Denver airport hides a secret underground headquarters",
      "hard",
      "Mysterious Places",
      "The signs above ground are doing the cover-up work.",
    ],

    // Everyday Conspiracies
    [
      "Smartphones secretly listen to our conversations to serve ads",
      "easy",
      "Everyday Conspiracies",
      "Say 'sofa' out loud three times and watch your feed.",
    ],
    [
      "Mattress stores are suspiciously empty for a reason",
      "easy",
      "Everyday Conspiracies",
      "Nobody is buying mattresses that often. Nobody.",
    ],
    [
      "Big tech intentionally slows down old phones before new launches",
      "medium",
      "Tech Conspiracies",
      "Is your battery dying, or is your contract?",
    ],
    [
      "Time travellers are already blending in among us",
      "medium",
      "Time & Parallel Worlds",
      "You have definitely met one. They just called it a lucky guess.",
    ],
    [
      "Birds are government surveillance drones — pigeons are the prototypes",
      "medium",
      "Everyday Conspiracies",
      "Have you ever looked a pigeon in the eye?",
    ],
    [
      "The Mandela Effect is reality glitching and refusing to admit it",
      "medium",
      "Simulation & Tech",
      "You know exactly which movie line changed.",
    ],
    [
      "Airplane mode does absolutely nothing except make you feel responsible",
      "easy",
      "Tech Conspiracies",
      "Your phone is just considering whether to listen.",
    ],
    [
      "The government knows where all missing socks go and will not release the files",
      "easy",
      "Everyday Conspiracies",
      "It is a national security issue at this point.",
    ],
    [
      "Every shopping cart has exactly one wheel designed to cause chaos",
      "easy",
      "Everyday Conspiracies",
      "Parking lots are just a physics experiment.",
    ],
    [
      "The world's squirrels are coordinating something and we are not invited",
      "easy",
      "Everyday Conspiracies",
      "Too organised for a species that keeps getting hit by cars.",
    ],
    [
      "Cereal tastes better after midnight because the kitchen is in on it",
      "easy",
      "Everyday Conspiracies",
      "The same box never tastes the same at 8 a.m.",
    ],
    [
      "The 'secret ingredient' in every restaurant is just butter and confidence",
      "easy",
      "Everyday Conspiracies",
      "Butter is the best PR campaign in history.",
    ],
    [
      "Every 'out of order' escalator switches on the moment you are already late",
      "easy",
      "Everyday Conspiracies",
      "Somebody please check the surveillance footage.",
    ],
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. Work, Hustle & Money                                                    */
/* -------------------------------------------------------------------------- */

const OCCUPATIONS_PACK = buildPack(
  "builtin-debate-occupations",
  "Work, Hustle & Money",
  "Careers, hustle culture, AI at work, salaries, and brutal office truths.",
  "Occupations & Work",
  [
    // Careers
    [
      "A stable 9-to-5 beats entrepreneurship for most people",
      "easy",
      "Careers",
      "Boring pays the rent, but does it feed the ego?",
    ],
    [
      "Entrepreneurship is just a job with worse benefits and better stories",
      "medium",
      "Careers",
      "Freedom is expensive, and insurance is not included.",
    ],
    [
      "Dream jobs are a myth — work is strictly for funding your real life",
      "hard",
      "Careers",
      "Is passion a trap or the only reason to get up?",
    ],
    [
      "'Do what you love and you will never work a day in your life' is bad advice",
      "easy",
      "Careers",
      "Passion does not pay the bills on time.",
    ],
    [
      "The best career move is sometimes learning to want less",
      "hard",
      "Work-Life Balance",
      "Ambition is expensive; peace is priceless.",
    ],
    [
      "University degrees are overrated in today's job market",
      "medium",
      "Education & Careers",
      "Skills or certificates: what actually gets you hired?",
    ],
    [
      "Coding should be taught as a core literacy subject in every school",
      "medium",
      "Education & Careers",
      "The new reading, writing and arithmetic?",
    ],
    [
      "Financial literacy should be taught in secondary school before graduation",
      "easy",
      "Education & Careers",
      "Compound interest beats most exam topics.",
    ],
    [
      "Freelancing gives more real freedom than a permanent job",
      "medium",
      "Modern Hustles",
      "No boss, no benefits, no ceiling.",
    ],
    [
      "Top influencers work just as hard as traditional professionals",
      "medium",
      "Modern Hustles",
      "Editing, filming, posting, panicking — is that labour?",
    ],

    // Remote Work & Office Life
    [
      "Remote work is better than office work in almost every way",
      "easy",
      "Remote Work",
      "Pyjama chic and no commute, or is the banter worth missing?",
    ],
    [
      "Meetings longer than 30 minutes should require a signed justification",
      "easy",
      "Office Life",
      "This could have been an email, and you know it.",
    ],
    [
      "If your boss measures hours instead of outcomes, the job is already broken",
      "medium",
      "Office Life",
      "Warm chair time is not the same as work.",
    ],
    [
      "Coworkers can never truly be your real friends",
      "medium",
      "Office Life",
      "Lunch buddies or future competition?",
    ],

    // Hustle Culture & Money
    [
      "Hustle culture is just burnout wearing a fancy suit",
      "easy",
      "Hustle Culture",
      "Grind at 5 a.m. or rest at 5 a.m.?",
    ],
    [
      "A side hustle should stay a side hustle if it starts stealing your weekends",
      "medium",
      "Hustle Culture",
      "Rest is a business expense too.",
    ],
    [
      "Tipping culture has gone completely out of control",
      "easy",
      "Money & Tipping",
      "Why am I tipping the self-checkout machine?",
    ],
    [
      "Loyalty to a company is rarely rewarded as well as switching jobs",
      "medium",
      "Salary & Negotiation",
      "The only way up is out?",
    ],
    [
      "Salary ranges should be public on every job listing",
      "easy",
      "Salary & Negotiation",
      "Secrecy only helps the employer.",
    ],
    [
      "Your salary matters more than your job title",
      "easy",
      "Salary & Negotiation",
      "Call me 'Assistant to the Regional Manager' with a raise.",
    ],
    [
      "Negotiating your first offer is part of the job, not bad manners",
      "easy",
      "Salary & Negotiation",
      "Ask once, earn forever.",
    ],
    [
      "Passion is often just a nice word for a smaller salary",
      "medium",
      "Salary & Negotiation",
      "They said they would pay in exposure.",
    ],

    // AI, Salaries & Job Comparisons
    [
      "AI will replace more than half of white-collar jobs within 10 years",
      "hard",
      "AI & Automation",
      "Is it coming for your job, or just your emails?",
    ],
    [
      "AI should replace busywork before it replaces people",
      "medium",
      "AI & Automation",
      "Let the robot do the spreadsheet, not the strategy.",
    ],
    [
      "Surgeons and teachers deserve to earn more than pro athletes",
      "medium",
      "Salaries & Value",
      "Who actually changes lives, and who gets the shoe deal?",
    ],
    [
      "Teachers should be paid like top engineers",
      "hard",
      "Salaries & Value",
      "We trust them with the future, we pay them like babysitters.",
    ],
    [
      "Doctors have a harder job than pilots",
      "hard",
      "Job Comparisons",
      "High stakes in both cockpits, but who is on call?",
    ],
    [
      "Being a chef is more stressful than being a lawyer",
      "hard",
      "Job Comparisons",
      "Both cut deep, but one is literally on fire.",
    ],
    [
      "Being a nurse is harder than being a professional athlete",
      "hard",
      "Job Comparisons",
      "12-hour shifts versus 90-minute games.",
    ],
    [
      "The four-day workweek should be the global standard",
      "easy",
      "Work-Life Balance",
      "Three-day weekends forever, or just a productivity fantasy?",
    ],
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. Naija & Pop Culture                                                     */
/* -------------------------------------------------------------------------- */

const NAIJA_POP_PACK = buildPack(
  "builtin-debate-naija-pop",
  "Naija & Pop Culture",
  "Jollof wars, Lagos vs Abuja, Afrobeats, Nollywood, movies, and sports GOAT debates.",
  "Naija Debates & Pop Culture",
  [
    // Jollof & Food Wars
    [
      "Nigerian Jollof is objectively superior to Ghanaian Jollof",
      "easy",
      "Jollof Wars",
      "The smoke knows the truth.",
    ],
    [
      "Ghanaian Jollof is actually the original and still the best",
      "hard",
      "Jollof Wars",
      "The oldest debate gets a brand new twist.",
    ],
    [
      "Pounded yam beats amala every single day of the week",
      "easy",
      "Swallow & Soups",
      "Smooth, stretchy, or dark and delicious?",
    ],
    [
      "Plantain (dodo) makes every single meal better",
      "easy",
      "Swallow & Soups",
      "Add dodo to anything and watch it win.",
    ],
    [
      "Egusi and pounded yam beat every other Nigerian food pairing",
      "easy",
      "Swallow & Soups",
      "The classic, the champion, the argument.",
    ],

    // Street Food
    [
      "Suya at night tastes ten times better than suya during the day",
      "easy",
      "Street Food",
      "Darkness adds pepper and mystery.",
    ],
    [
      "Shawarma beats suya as the ultimate late-night street food",
      "easy",
      "Street Food",
      "Wrapped, saucy, and dangerously reliable.",
    ],

    // Lagos vs Abuja
    [
      "Living in Abuja is better than living in Lagos",
      "medium",
      "Lagos vs Abuja",
      "Peace of mind versus the hustle that never sleeps.",
    ],
    [
      "Lagos traffic builds superhuman patience",
      "easy",
      "Lagos vs Abuja",
      "Character development, one go-slow at a time.",
    ],
    [
      "Abuja is a better place to raise a family than Lagos",
      "medium",
      "Lagos vs Abuja",
      "Calm streets versus opportunities on every corner.",
    ],

    // Afrobeats
    [
      "Afrobeats is currently the most exciting global music genre",
      "easy",
      "Afrobeats",
      "From Lagos to the world stage — is this the peak?",
    ],
    [
      "Old-school Afrobeat (the Fela era) beats modern Afrobeats",
      "hard",
      "Afrobeats",
      "Saxophone solos versus club anthems.",
    ],
    [
      "Davido makes better party anthems than Wizkid",
      "medium",
      "Afrobeats",
      "Two giants, one dance floor.",
    ],
    [
      "Burna Boy is Afrobeats' biggest global ambassador",
      "medium",
      "Afrobeats",
      "Grammys, stadiums, and that unmistakable voice.",
    ],

    // Nollywood & Film
    [
      "Classic 2000s Nollywood was more entertaining than modern cinema Nollywood",
      "medium",
      "Nollywood",
      "Low budget, high drama, zero dull moments.",
    ],
    [
      "Nigerian comedy skits are funnier than Nollywood comedies",
      "medium",
      "Nollywood & Film",
      "The skit makers are winning the room.",
    ],
    [
      "Nollywood romances are better than Hollywood romances",
      "hard",
      "Nollywood & Film",
      "More spice, fewer predictable endings.",
    ],
    [
      "Movies today rely too much on sequels and remakes",
      "easy",
      "Nollywood & Film",
      "Creativity is already on its third prequel.",
    ],

    // Owambe & Parties
    [
      "Owambe parties are really about the food, not the celebration",
      "medium",
      "Owambe & Parties",
      "Aso-ebi fine, but the small chops are the main event.",
    ],
    [
      "A live band beats a DJ at any party",
      "medium",
      "Owambe & Parties",
      "Shoulder-to-shoulder or back-to-back?",
    ],
    [
      "The best party songs are the ones everyone knows by heart",
      "easy",
      "Owambe & Parties",
      "No lyrics, no dance floor.",
    ],
    [
      "Owambe food should be packed for guests to take home without asking",
      "medium",
      "Owambe & Parties",
      "The party pack is a human right.",
    ],
    [
      "Detty December in Lagos is the best end-of-year experience on Earth",
      "hard",
      "Owambe & Parties",
      "Traffic, concerts, and no sleep in sight.",
    ],

    // Sports GOATs
    [
      "Messi permanently settled the football GOAT debate at the 2022 World Cup",
      "medium",
      "Sports GOATs",
      "One trophy to silence a million arguments.",
    ],
    [
      "Ronaldo is the real GOAT because he did it in three different leagues",
      "hard",
      "Sports GOATs",
      "Consistency versus destiny.",
    ],

    // Global Pop Culture
    [
      "Anime has better storytelling than most live-action TV shows",
      "medium",
      "Global Pop Culture",
      "Animation has no special-effects budget limit.",
    ],
    [
      "Streaming killed the magic of going to the cinema",
      "medium",
      "Global Pop Culture",
      "Big screen aura versus sofa convenience.",
    ],
    [
      "90s and 2000s R&B and hip-hop will never be topped",
      "hard",
      "Global Pop Culture",
      "They do not make hooks like that anymore.",
    ],
    [
      "Reality TV is more entertaining than scripted drama",
      "easy",
      "Global Pop Culture",
      "You cannot write the chaos that just happened.",
    ],
    [
      "A great soundtrack can save an average movie",
      "easy",
      "Global Pop Culture",
      "Turn the music up and suddenly everything works.",
    ],
  ],
);

/* -------------------------------------------------------------------------- */
/* Export                                                                     */
/* -------------------------------------------------------------------------- */

export const DEBATE_BUILTIN_PACK_IDS = [
  "builtin-debate-controversial",
  "builtin-debate-conspiracy",
  "builtin-debate-occupations",
  "builtin-debate-naija-pop",
] as const;

export const DEBATE_BUILTIN_PACKS: ContentPackFull<DebateTopic>[] = [
  CONTROVERSIAL_PACK,
  CONSPIRACY_PACK,
  OCCUPATIONS_PACK,
  NAIJA_POP_PACK,
];
