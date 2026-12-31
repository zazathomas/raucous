import type { ContentPackFull, DoodleDriftPromptItem } from "@raucous/shared";

import { DOODLEDRIFT_GAME_ID } from "../shared";

/* -------------------------------------------------------------------------- */
/* Pack helper                                                                */
/* -------------------------------------------------------------------------- */

function definePromptPack(
  meta: {
    id: string;
    title: string;
    description: string;
    category: string;
  },
  items: DoodleDriftPromptItem[],
): ContentPackFull<DoodleDriftPromptItem> {
  return {
    id: meta.id,
    gameId: DOODLEDRIFT_GAME_ID,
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
/* 1. Naija Sketch Chaos (Nigerian Edition)                                   */
/* -------------------------------------------------------------------------- */

const NAIJA_PROMPT_ITEMS: DoodleDriftPromptItem[] = [
  {
    id: "dd-ng-01",
    prompt: "A goat driving a yellow danfo",
    decoys: [
      "A goat riding a bicycle to market",
      "A ram driving a keke napep",
      "A goat blowing a traffic whistle",
    ],
    difficulty: "easy",
    tag: "Lagos Chaos",
  },
  {
    id: "dd-ng-02",
    prompt: "A wedding MC fighting for the last plate of jollof",
    decoys: [
      "A wedding MC eating jollof rice on stage",
      "An auntie guarding a steaming pot of jollof",
      "Two groomsmen wrestling over puff-puff",
    ],
    difficulty: "medium",
    tag: "Owambe",
  },
  {
    id: "dd-ng-03",
    prompt: "A goalkeeper carrying a tray of puff-puff",
    decoys: [
      "A goalkeeper eating puff-puff mid-match",
      "A striker balancing a tray of boiled eggs",
      "A bus conductor carrying a tray of bread",
    ],
    difficulty: "medium",
    tag: "Sports",
  },
  {
    id: "dd-ng-04",
    prompt: "A masquerade taking a passport photograph",
    decoys: [
      "A masquerade chasing a taxi down the road",
      "A masquerade getting a haircut in a barbing salon",
      "An auntie posing for a passport photo",
    ],
    difficulty: "easy",
    tag: "Culture",
  },
  {
    id: "dd-ng-05",
    prompt: "A chicken running a POS stand",
    decoys: [
      "A chicken swiping a debit card",
      "A goat running a roadside suya stand",
      "A parrot counting bundles of naira notes",
    ],
    difficulty: "easy",
    tag: "Lagos Chaos",
  },
  {
    id: "dd-ng-06",
    prompt: "An auntie hiding takeaway meat inside her handbag",
    decoys: [
      "An auntie sneaking a plate of rice into a cooler",
      "A dog stealing meat from an owambe table",
      "An auntie eating meat inside her parked car",
    ],
    difficulty: "medium",
    tag: "Owambe",
  },
  {
    id: "dd-ng-07",
    prompt: "A generator refusing to start in the rain",
    decoys: [
      "A generator covered with a torn tarpaulin",
      "A man kicking a rusty old generator",
      "A cat hiding under a humming generator",
    ],
    difficulty: "easy",
    tag: "Everyday",
  },
  {
    id: "dd-ng-08",
    prompt: "A cat roasting suya by the roadside",
    decoys: [
      "A cat nibbling suya on a wooden bench",
      "A dog turning meat over a charcoal grill",
      "A chicken threading suya skewers",
    ],
    difficulty: "medium",
    tag: "Food",
  },
  {
    id: "dd-ng-09",
    prompt: "A tailor measuring a giraffe for agbada",
    decoys: [
      "A tailor sewing a giant flowing gown",
      "A giraffe wearing an oversized colourful agbada",
      "A sheep getting measured with a tape rule",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-ng-10",
    prompt: "A parrot arguing with a bus conductor over change",
    decoys: [
      "A parrot perched on the roof of a yellow bus",
      "A bus conductor counting coins in his palm",
      "A parrot screaming bus routes at a bus stop",
    ],
    difficulty: "hard",
    tag: "Lagos Chaos",
  },
  {
    id: "dd-ng-11",
    prompt: "A bride dancing while balancing a tray of small chops",
    decoys: [
      "A bride tossing a bouquet over her shoulder",
      "An aunty dancing with a bowl of rice on her head",
      "A small boy carrying a tray of samosa",
    ],
    difficulty: "medium",
    tag: "Owambe",
  },
  {
    id: "dd-ng-12",
    prompt: "A dog sitting proudly in the front seat of a keke napep",
    decoys: [
      "A dog hanging out of the window of a yellow danfo",
      "A goat squeezed between two passengers in a keke",
      "A child driving a toy keke napep",
    ],
    difficulty: "easy",
    tag: "Lagos Chaos",
  },
  {
    id: "dd-ng-13",
    prompt: "A traffic warden directing a herd of cows across a junction",
    decoys: [
      "A traffic warden holding a broken traffic light",
      "A cowboy chasing cattle down a dirt road",
      "A man waving down a speeding yellow bus",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-ng-14",
    prompt: "A barber cutting a lion's mane",
    decoys: [
      "A barber shaving a goat with clippers",
      "A lion wearing a barber's apron",
      "A man getting a haircut while asleep",
    ],
    difficulty: "easy",
    tag: "Everyday",
  },
  {
    id: "dd-ng-15",
    prompt: "An okada rider carrying a live goat on the back seat",
    decoys: [
      "An okada rider carrying a basket of yams",
      "A goat riding a motorcycle all by itself",
      "A cyclist pedalling with a chicken on his shoulder",
    ],
    difficulty: "hard",
    tag: "Lagos Chaos",
  },
  {
    id: "dd-ng-16",
    prompt: "A grandmother climbing a mango tree with a basket",
    decoys: [
      "A grandmother picking mangoes from the ground",
      "A boy throwing stones at a mango tree",
      "A grandmother buying mangoes at the market",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-ng-17",
    prompt: "A frog selling recharge cards in traffic",
    decoys: [
      "A frog wearing a hawker's tray on its head",
      "A man selling recharge cards at a junction",
      "A cat holding a bundle of phone cards",
    ],
    difficulty: "medium",
    tag: "Lagos Chaos",
  },
  {
    id: "dd-ng-18",
    prompt: "Two masquerades taking a selfie with a long stick",
    decoys: [
      "Two masquerades waving at a crowd",
      "A masquerade holding a wooden gong",
      "Two children wearing paper masks",
    ],
    difficulty: "easy",
    tag: "Culture",
  },
  {
    id: "dd-ng-19",
    prompt: "A snake coiled around a bowl of egusi soup",
    decoys: [
      "A lizard sitting on a bowl of jollof rice",
      "A woman stirring a pot of egusi soup",
      "A snake swallowing a boiled egg",
    ],
    difficulty: "medium",
    tag: "Food",
  },
  {
    id: "dd-ng-20",
    prompt: "A monkey pouring garri into a bag of cold water",
    decoys: [
      "A monkey stealing a bag of garri",
      "A child drinking garri from a plastic cup",
      "A monkey digging into a plate of rice",
    ],
    difficulty: "hard",
    tag: "Food",
  },
  {
    id: "dd-ng-21",
    prompt: "A rainstorm flipping a market umbrella inside out",
    decoys: [
      "A vendor hiding under a leaking wood stall",
      "A man chasing his umbrella in the wind",
      "A child splashing through a flooded street",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-ng-22",
    prompt: "A pepper seller fanning her charcoal grill",
    decoys: [
      "A fish seller grilling mackerel on the street",
      "A man wheeling a cart full of fresh tomatoes",
      "A woman shading a tray of red peppers",
    ],
    difficulty: "easy",
    tag: "Market",
  },
  {
    id: "dd-ng-23",
    prompt: "A baby chewing a giant remote control",
    decoys: [
      "A baby pressing buttons on a television set",
      "A toddler holding a giant television remote",
      "A puppy chewing slippers by the sofa",
    ],
    difficulty: "easy",
    tag: "Everyday",
  },
  {
    id: "dd-ng-24",
    prompt: "A security guard sleeping while a goat eats his lunch",
    decoys: [
      "A security guard dozing in a wooden chair",
      "A goat digging through a waste bin",
      "A hungry dog stealing food from a plate",
    ],
    difficulty: "hard",
    tag: "Everyday",
  },
  {
    id: "dd-ng-25",
    prompt: "A woman carrying a bucket of garri on her head while texting",
    decoys: [
      "A woman balancing a basin of oranges on her head",
      "A man carrying a bag of rice on one shoulder",
      "A woman selling garri at a busy market table",
    ],
    difficulty: "hard",
    tag: "Everyday",
  },
  {
    id: "dd-ng-26",
    prompt: "A lizard doing press-ups on a wall",
    decoys: [
      "A lizard chasing a fly up a wall",
      "A frog jumping off a concrete wall",
      "A cat stretching lazily on a wall",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-ng-27",
    prompt: "A mechanic fixing a bicycle with a spoon",
    decoys: [
      "A mechanic hammering a car tyre with a shoe",
      "A boy riding a bicycle with one wheel",
      "A mechanic changing a flat car tyre",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-ng-28",
    prompt: "A little boy flying a kite made from a plastic bag",
    decoys: [
      "A little boy chasing a rolling football",
      "Two children playing in a sandy street",
      "A little girl holding a bundle of balloons",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-ng-29",
    prompt: "A church choir singing while a duck waddles across the stage",
    decoys: [
      "A choir conductor waving both hands at the crowd",
      "A duck chasing a stray chicken in a hall",
      "A man sweeping a church aisle with a broom",
    ],
    difficulty: "medium",
    tag: "Church",
  },
  {
    id: "dd-ng-30",
    prompt: "A party bus stuck behind a herd of cows",
    decoys: [
      "A danfo driver honking at a crossing goat",
      "A herd of goats blocking a narrow market road",
      "Passengers pushing a broken yellow bus",
    ],
    difficulty: "medium",
    tag: "Owambe",
  },
];

export const NAIJA_PROMPTS_PACK: ContentPackFull<DoodleDriftPromptItem> = definePromptPack(
  {
    id: "doodledrift-naija-prompts",
    title: "Naija Sketch Chaos",
    description:
      "30 hilarious Nigerian party scenarios — danfos, jollof, aunties, generators & owambe drama — built to draw fast and drift wildly.",
    category: "Nigerian",
  },
  NAIJA_PROMPT_ITEMS,
);

/* -------------------------------------------------------------------------- */
/* 2. Global Sketch Chaos (Global Edition)                                    */
/* -------------------------------------------------------------------------- */

const GLOBAL_PROMPT_ITEMS: DoodleDriftPromptItem[] = [
  {
    id: "dd-gl-01",
    prompt: "A penguin driving a yellow taxi",
    decoys: [
      "A penguin riding a sled down a hill",
      "A polar bear driving a snowplough",
      "A penguin waiting at a snowy bus stop",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-gl-02",
    prompt: "A wedding DJ stealing the giant cake",
    decoys: [
      "A wedding DJ spinning records under lights",
      "A bride carrying a giant wedding cake",
      "A guest hiding a slice of cake in a napkin",
    ],
    difficulty: "medium",
    tag: "Weddings",
  },
  {
    id: "dd-gl-03",
    prompt: "A knight taking a bathroom mirror selfie",
    decoys: [
      "A knight brushing his teeth in a bathroom",
      "A knight riding past a shiny lake",
      "A knight wearing a helmet in front of a mirror",
    ],
    difficulty: "medium",
    tag: "Fantasy",
  },
  {
    id: "dd-gl-04",
    prompt: "A chicken running a bank vault",
    decoys: [
      "A chicken stuffing cash into a suitcase",
      "A robber opening a round bank vault door",
      "A security guard guarding a stack of gold bars",
    ],
    difficulty: "medium",
    tag: "Heist",
  },
  {
    id: "dd-gl-05",
    prompt: "An octopus juggling three pizzas",
    decoys: [
      "An octopus holding eight slices of pizza",
      "A chef spinning pizza dough in the air",
      "An octopus tangled in a pizza delivery bag",
    ],
    difficulty: "easy",
    tag: "Food",
  },
  {
    id: "dd-gl-06",
    prompt: "A dinosaur riding a tiny skateboard",
    decoys: [
      "A boy jumping on a skateboard in the park",
      "A dinosaur stomping through a small city",
      "A dinosaur wearing a helmet",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-gl-07",
    prompt: "A shark crying at a dentist appointment",
    decoys: [
      "A shark brushing giant teeth in the ocean",
      "A dentist peeking into a shark's mouth",
      "A shark surfing a curling wave",
    ],
    difficulty: "medium",
    tag: "Animals",
  },
  {
    id: "dd-gl-08",
    prompt: "A grandma winning a breakdance battle",
    decoys: [
      "A grandma knitting a scarf on a bench",
      "A boy spinning on his head on a mat",
      "A grandma yelling at a loud speaker",
    ],
    difficulty: "medium",
    tag: "Sports",
  },
  {
    id: "dd-gl-09",
    prompt: "A raccoon stealing a laptop on a train",
    decoys: [
      "A raccoon digging inside a trash can",
      "A man working on a laptop on a train",
      "A squirrel holding a computer mouse",
    ],
    difficulty: "medium",
    tag: "Animals",
  },
  {
    id: "dd-gl-10",
    prompt: "A bear trying to assemble flat-pack furniture",
    decoys: [
      "A bear hammering a wooden table",
      "A man lost in a pile of furniture boxes",
      "A bear sitting on a pile of broken shelves",
    ],
    difficulty: "hard",
    tag: "Everyday",
  },
  {
    id: "dd-gl-11",
    prompt: "A robot walking a tiny dog in the rain",
    decoys: [
      "A robot holding a leaking umbrella",
      "A boy walking three dogs at once",
      "A robot vacuum chasing a cat",
    ],
    difficulty: "easy",
    tag: "Everyday",
  },
  {
    id: "dd-gl-12",
    prompt: "A duck wearing a helmet on a scooter",
    decoys: [
      "A duck floating quietly on a pond",
      "A child riding a scooter down a pavement",
      "A duck wearing sunglasses on a beach",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-gl-13",
    prompt: "A pirate baking a birthday cake",
    decoys: [
      "A pirate digging for hidden treasure",
      "A baker frosting a tall birthday cake",
      "A pirate wearing a birthday party hat",
    ],
    difficulty: "medium",
    tag: "Food",
  },
  {
    id: "dd-gl-14",
    prompt: "A ghost stuck in a washing machine",
    decoys: [
      "A ghost floating out of a dark cupboard",
      "A sock spinning inside a washing machine",
      "A cat hiding inside a laundry basket",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-gl-15",
    prompt: "A cow riding an elevator with a suitcase",
    decoys: [
      "A cow standing in a green field",
      "A man dragging a suitcase up the stairs",
      "A cow wearing a business tie",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-gl-16",
    prompt: "An astronaut teaching a cat to swim",
    decoys: [
      "An astronaut floating above the earth",
      "A cat curled up inside a space helmet",
      "A child holding a cat in a swimming pool",
    ],
    difficulty: "hard",
    tag: "Space",
  },
  {
    id: "dd-gl-17",
    prompt: "A hamster running on a wheel while wearing a tie",
    decoys: [
      "A hamster stuffing sunflower seeds in its cheeks",
      "A man jogging on a treadmill at the gym",
      "A hamster sitting inside a tiny cage",
    ],
    difficulty: "hard",
    tag: "Everyday",
  },
  {
    id: "dd-gl-18",
    prompt: "A dragon burning a slice of toast",
    decoys: [
      "A dragon guarding a pile of gold",
      "A man dropping toast from a toaster",
      "A dragon lighting birthday candles",
    ],
    difficulty: "medium",
    tag: "Fantasy",
  },
  {
    id: "dd-gl-19",
    prompt: "A crocodile brushing its teeth with a broom",
    decoys: [
      "A crocodile lurking with its mouth open",
      "A boy mopping a kitchen floor",
      "A crocodile washing its snout in a river",
    ],
    difficulty: "medium",
    tag: "Animals",
  },
  {
    id: "dd-gl-20",
    prompt: "A squirrel stealing a slice of pizza",
    decoys: [
      "A squirrel burying nuts in the park",
      "A boy eating pizza on a bench",
      "A pigeon pecking at dropped chips",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-gl-21",
    prompt: "A giraffe trying on a tiny hat",
    decoys: [
      "A giraffe eating leaves from a tall tree",
      "A man wearing a ridiculously tall top hat",
      "A giraffe taking a photo with a child",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-gl-22",
    prompt: "A walrus driving a tiny car",
    decoys: [
      "A walrus lounging on a floating ice floe",
      "A dog barking out of a car window",
      "A walrus wearing driving goggles",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-gl-23",
    prompt: "A robot waiter dropping a tray of soup",
    decoys: [
      "A robot pouring soup from a ladle",
      "A waiter balancing three plates of food",
      "A chef slipping on the kitchen floor",
    ],
    difficulty: "medium",
    tag: "Food",
  },
  {
    id: "dd-gl-24",
    prompt: "A horse riding a bicycle through a supermarket",
    decoys: [
      "A horse jumping over a wooden fence",
      "A shopper pushing a squeaky trolley",
      "A horse wearing a shopping basket as a hat",
    ],
    difficulty: "hard",
    tag: "Animals",
  },
  {
    id: "dd-gl-25",
    prompt: "A pigeon eating a sandwich at a bus stop",
    decoys: [
      "A pigeon perched on a telephone wire",
      "A man devouring a sandwich on a bench",
      "A flock of pigeons pecking at crumbs",
    ],
    difficulty: "easy",
    tag: "Everyday",
  },
  {
    id: "dd-gl-26",
    prompt: "A cat chasing a laser pointer up the wall",
    decoys: [
      "A cat sleeping on top of a sofa",
      "A boy shining a torch on a wall",
      "A kitten pouncing on a ball of yarn",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-gl-27",
    prompt: "A flamingo hula-hooping on one leg",
    decoys: [
      "A flamingo standing in a shallow pond",
      "A girl spinning three hula hoops",
      "A flamingo bending down to tie a shoe",
    ],
    difficulty: "easy",
    tag: "Animals",
  },
  {
    id: "dd-gl-28",
    prompt: "A sheet ghost crossing a busy street",
    decoys: [
      "A child wearing a ghost costume on Halloween",
      "A ghost washing dishes in a kitchen",
      "A pedestrian dashing between speeding cars",
    ],
    difficulty: "medium",
    tag: "Everyday",
  },
  {
    id: "dd-gl-29",
    prompt: "A koala clinging to a firefighter's ladder",
    decoys: [
      "A koala chewing leaves in a tree",
      "A firefighter sliding down a fire pole",
      "A cat stuck at the top of a tree",
    ],
    difficulty: "medium",
    tag: "Animals",
  },
  {
    id: "dd-gl-30",
    prompt: "A monkey reading a book in a bubble bath",
    decoys: [
      "A monkey swinging from a jungle vine",
      "A child splashing bubbles onto the floor",
      "A duck floating inside a bathtub",
    ],
    difficulty: "hard",
    tag: "Everyday",
  },
];

export const GLOBAL_PROMPTS_PACK: ContentPackFull<DoodleDriftPromptItem> = definePromptPack(
  {
    id: "doodledrift-global-prompts",
    title: "Global Sketch Chaos",
    description:
      "30 universal visual comedy prompts — chaotic animals, absurd jobs & dramatic mishaps anyone can doodle in 25 seconds.",
    category: "Global",
  },
  GLOBAL_PROMPT_ITEMS,
);

/* -------------------------------------------------------------------------- */
/* Exports                                                                    */
/* -------------------------------------------------------------------------- */

export const DOODLEDRIFT_BUILTIN_PACKS: ContentPackFull<DoodleDriftPromptItem>[] = [
  NAIJA_PROMPTS_PACK,
  GLOBAL_PROMPTS_PACK,
];

export const DOODLEDRIFT_DEFAULT_PACK_IDS: string[] = [
  "doodledrift-naija-prompts",
  "doodledrift-global-prompts",
];

export const DOODLEDRIFT_FALLBACK_PROMPTS: DoodleDriftPromptItem[] = [
  ...NAIJA_PROMPT_ITEMS.slice(0, 6),
  ...GLOBAL_PROMPT_ITEMS.slice(0, 6),
];
