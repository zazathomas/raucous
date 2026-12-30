import type { ContentPackFull, Difficulty, ImposterWord } from "@raucous/shared";

import { IMPOSTER_BUILTIN_PACK_IDS, IMPOSTER_GAME_ID } from "../shared/index.js";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

type PackEntry = readonly [
  word: string,
  difficulty: Difficulty,
  category: string,
  hint: string,
];

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  entries: readonly PackEntry[],
): ContentPackFull<ImposterWord> {
  return {
    id,
    gameId: IMPOSTER_GAME_ID,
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
      word: entry[0],
      category: entry[2],
      difficulty: entry[1],
      hint: entry[3],
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Naija Table                                                             */
/* -------------------------------------------------------------------------- */

const NIGERIA_PACK = buildPack(
  IMPOSTER_BUILTIN_PACK_IDS[0],
  "Naija Table",
  "Jollof, Danfo, Owambe, Afrobeats, Lagos landmarks, and iconic Naija culture.",
  "Nigerian / Naija Edition",
  [
    // Nigerian Food
    ["Jollof Rice", "easy", "Nigerian Food", "Smoky party rice in tomato-pepper sauce"],
    ["Egusi Soup", "easy", "Nigerian Food", "Melon-seed soup with leafy greens"],
    ["Pounded Yam", "easy", "Nigerian Food", "Smooth white swallow for dipping soup"],
    ["Suya", "easy", "Nigerian Food", "Spicy grilled beef skewers wrapped in paper"],
    ["Puff-Puff", "easy", "Nigerian Food", "Golden fried dough balls"],
    ["Akara", "easy", "Nigerian Food", "Fried bean cakes eaten with pap"],
    ["Moi Moi", "medium", "Nigerian Food", "Steamed bean pudding wrapped in leaves"],
    ["Pepper Soup", "medium", "Nigerian Food", "Fiery aromatic clear broth"],
    ["Ofada Rice", "hard", "Nigerian Food", "Local unpolished rice with green pepper stew"],
    ["Asun", "hard", "Nigerian Food", "Smoked peppered goat meat"],
    ["Eba", "easy", "Nigerian Food", "Cassava swallow rolled into a smooth ball"],
    ["Plantain Chips", "easy", "Nigerian Food", "Thin crispy slices sold in traffic"],

    // Lagos & Cities
    ["Lagos", "easy", "Cities & Landmarks", "Commercial megacity on the lagoon"],
    ["Lekki", "medium", "Cities & Landmarks", "Lagos peninsula with toll gate and beaches"],
    ["Abuja", "easy", "Cities & Landmarks", "Capital city below a giant monolith"],
    ["Ibadan", "medium", "Cities & Landmarks", "Oyo State city of brown roofs"],
    ["Port Harcourt", "medium", "Cities & Landmarks", "Oil-rich Garden City"],
    ["Kano", "hard", "Cities & Landmarks", "Northern walled city of ancient trade"],
    ["Calabar", "medium", "Cities & Landmarks", "Carnival city by the Cross River"],
    [
      "Third Mainland Bridge",
      "hard",
      "Cities & Landmarks",
      "Long bridge linking Lagos Island and the mainland",
    ],

    // Afrobeats & Culture
    ["Afrobeats", "easy", "Entertainment & Culture", "Bouncy West African pop sound"],
    ["Burna Boy", "easy", "Entertainment & Culture", "African Giant hitmaker"],
    ["Wizkid", "easy", "Entertainment & Culture", "Starboy singer of Essence"],
    ["Davido", "easy", "Entertainment & Culture", "OBO singer with 30 Billion Gang"],
    ["Owambe", "medium", "Entertainment & Culture", "Big Yoruba party with aso-ebi and spraying"],
    ["Aso-Ebi", "medium", "Entertainment & Culture", "Matching family party fabric"],
    ["Nollywood", "easy", "Entertainment & Culture", "Booming Nigerian film industry"],
    [
      "Big Brother Naija",
      "medium",
      "Entertainment & Culture",
      "Reality show with Friday night evictions",
    ],
    ["Fuji Music", "hard", "Entertainment & Culture", "Upbeat Yoruba percussion genre"],
    ["Aki and Pawpaw", "hard", "Entertainment & Culture", "Classic Nollywood comedy duo"],

    // Naija Street & Life
    ["Danfo", "easy", "Naija Street & Life", "Yellow minibus with a conductor shouting"],
    ["Keke Napep", "easy", "Naija Street & Life", "Three-wheeled tricycle taxi"],
    ["Okada", "easy", "Naija Street & Life", "Motorcycle taxi weaving through traffic"],
    ["Molue", "hard", "Naija Street & Life", "Long yellow Lagos bus"],
    ["NEPA", "medium", "Naija Street & Life", "Power company behind \u201cup NEPA\u201d"],
    ["Gen Set", "medium", "Naija Street & Life", "Backup generator humming at night"],
    ["Ajo", "hard", "Naija Street & Life", "Savings circle with rotating payouts"],
    ["Agbero", "hard", "Naija Street & Life", "Bus park tout collecting levies"],
    ["NYSC", "medium", "Naija Street & Life", "National youth service year"],
    ["Aso Rock", "medium", "Naija Street & Life", "Monolithic rock in Abuja"],

    // Diaspora, UK & New Classics
    ["Zobo", "easy", "Nigerian Food", "Deep red hibiscus drink poured cold"],
    ["Palm Wine", "medium", "Nigerian Food", "Frothy drink tapped from a tree"],
    ["Boli", "easy", "Nigerian Food", "Roasted plantain sold at street corners"],
    ["Ogbono Soup", "medium", "Nigerian Food", "Drawy soup with assorted meat"],
    [
      "Balogun Market",
      "medium",
      "Cities & Landmarks",
      "Bustling Lagos Island fabric bazaar",
    ],
    ["Jos", "medium", "Cities & Landmarks", "Cool plateau city famous for tin mines"],
    ["Benin City", "hard", "Cities & Landmarks", "Home of ancient bronze artworks"],
    ["Tiwa Savage", "medium", "Entertainment & Culture", "Celebrated female Afrobeats star"],
    [
      "Detty December",
      "medium",
      "Entertainment & Culture",
      "Festive Lagos party season of concerts",
    ],
    [
      "Asake",
      "hard",
      "Entertainment & Culture",
      "Afrobeats singer behind 'Lonely at the Top'",
    ],
    ["Japa", "medium", "Naija Street & Life", "Jetting abroad for a better life"],
    ["Pure Water", "easy", "Naija Street & Life", "Sachet water sold in traffic"],
    [
      "Naming Ceremony",
      "medium",
      "Weddings & Traditions",
      "Baby's first outdoor celebration",
    ],
    [
      "Aunty in London",
      "medium",
      "UK & Diaspora",
      "Relative abroad with a spare room and gifts",
    ],
    [
      "Peckham",
      "hard",
      "UK & Diaspora",
      "South London area with a huge Naija community",
    ],
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Everyday & Pop Culture                                                  */
/* -------------------------------------------------------------------------- */

const EVERYDAY_PACK = buildPack(
  IMPOSTER_BUILTIN_PACK_IDS[1],
  "Everyday & Pop Culture",
  "Crowd-pleasing places, foods, movies, animals, and everyday life.",
  "Everyday & Pop Culture",
  [
    // Food & Drink
    ["Pizza", "easy", "Food & Drink", "Sliced baked pie with cheese and toppings"],
    ["Ice Cream", "easy", "Food & Drink", "Cold scoop in a cone or bowl"],
    ["Coffee", "easy", "Food & Drink", "Morning cup brewed from roasted beans"],
    ["Popcorn", "easy", "Food & Drink", "Movie snack that pops in the microwave"],
    ["Pancakes", "easy", "Food & Drink", "Stacked round breakfast with syrup"],
    ["Chocolate", "easy", "Food & Drink", "Sweet cocoa treat broken from a bar"],
    ["Noodles", "easy", "Food & Drink", "Instant snack made with boiling water"],
    ["Smoothie", "medium", "Food & Drink", "Blended fruit drink in a tall glass"],
    ["Barbecue", "medium", "Food & Drink", "Backyard grill with smoke and sauce"],
    ["Birthday Cake", "easy", "Food & Drink", "Candles on top, everyone sings"],

    // Places
    ["Beach", "easy", "Places", "Sand, waves and sunscreen"],
    ["Airport", "easy", "Places", "Security queues and departure gates"],
    ["Library", "easy", "Places", "Quiet shelves and borrowed books"],
    ["Cinema", "easy", "Places", "Dark room with a giant screen"],
    ["Gym", "easy", "Places", "Weights, treadmills and sweat"],
    ["Hospital", "easy", "Places", "Ward rounds and waiting rooms"],
    ["Supermarket", "easy", "Places", "Trolleys and checkout queues"],
    ["Amusement Park", "hard", "Places", "Roller coasters and cotton candy"],
    ["Museum", "medium", "Places", "Glass cases and old artifacts"],
    ["Wedding", "easy", "Places", "Ceremony, vows and a big reception"],

    // Movies & Shows
    ["Titanic", "easy", "Movies & Shows", "Ocean liner, big iceberg"],
    ["Harry Potter", "easy", "Movies & Shows", "Wizard school and round glasses"],
    ["The Lion King", "easy", "Movies & Shows", "Circle of life on the savanna"],
    ["The Avengers", "easy", "Movies & Shows", "Superhero squad assembles"],
    ["Squid Game", "medium", "Movies & Shows", "Red light, green light"],
    ["Stranger Things", "hard", "Movies & Shows", "Upside Down and walkie-talkies"],
    ["Fast & Furious", "medium", "Movies & Shows", "Street racing and family"],
    ["Black Panther", "easy", "Movies & Shows", "Hidden kingdom of Wakanda"],

    // Animals
    ["Elephant", "easy", "Animals", "Huge ears and a long trunk"],
    ["Penguin", "easy", "Animals", "Tuxedo bird that slides on ice"],
    ["Octopus", "medium", "Animals", "Eight arms and three hearts"],
    ["Cheetah", "medium", "Animals", "Fastest land sprinter"],
    ["Owl", "easy", "Animals", "Wide-eyed night hunter"],
    ["Dolphin", "easy", "Animals", "Clever, clicking ocean acrobat"],

    // Everyday Life
    ["Umbrella", "easy", "Everyday Life", "Folded canopy for rain"],
    ["Alarm Clock", "easy", "Everyday Life", "Snooze button enemy"],
    ["Passport", "medium", "Everyday Life", "Stamped booklet for travel"],
    ["Smartphone", "easy", "Everyday Life", "Pocket screen with endless notifications"],
    ["Toothbrush", "easy", "Everyday Life", "Twice-daily bristle routine"],
    ["Shopping Cart", "easy", "Everyday Life", "Wobbly wheeled basket in a store"],

    // 2020s Trends & Modern Staples
    ["Bubble Tea", "medium", "Food & Drink", "Chewy pearls sucked through a wide straw"],
    ["Avocado Toast", "medium", "Food & Drink", "Mashed green brunch on sourdough"],
    ["Tacos", "easy", "Food & Drink", "Folded tortilla with a spicy filling"],
    ["Rooftop Bar", "medium", "Places", "Skyline drinks high above the city"],
    ["Train Station", "medium", "Places", "Platforms, departure board and delays"],
    ["Night Market", "hard", "Places", "Lantern-lit stalls selling street food"],
    ["TikTok", "easy", "Pop Culture", "Short vertical videos and viral dances"],
    ["Podcast", "medium", "Pop Culture", "Two hosts talking into big microphones"],
    ["Streaming Binge", "medium", "Pop Culture", "Watching a whole season in one night"],
    ["AI Chatbot", "hard", "Pop Culture", "Answers typed instantly from a prompt"],
    ["Food Delivery", "easy", "Everyday Life", "Rider at the door with a warm bag"],
    ["QR Code", "medium", "Everyday Life", "Black-and-white square you scan to pay"],
    ["Wireless Earbuds", "easy", "Everyday Life", "Tiny buds that fall out on the bus"],
    ["Barbie", "easy", "Movies & Shows", "Pink doll's dreamhouse world"],
    ["Wednesday", "medium", "Movies & Shows", "Braids, deadpan stare and finger snaps"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. Jobs, Sports & Hobbies                                                  */
/* -------------------------------------------------------------------------- */

const OCCUPATIONS_PACK = buildPack(
  IMPOSTER_BUILTIN_PACK_IDS[2],
  "Jobs, Sports & Hobbies",
  "Professions, sports, games, instruments, and skills.",
  "Occupations & Sports",
  [
    // Professions
    ["Firefighter", "easy", "Professions", "Hose, ladder and siren"],
    ["Pilot", "easy", "Professions", "Cockpit and runway takeoff"],
    ["Chef", "easy", "Professions", "Flames and a tasting spoon"],
    ["Teacher", "easy", "Professions", "Whiteboard and homework"],
    ["Doctor", "easy", "Professions", "Stethoscope and prescriptions"],
    ["Barber", "easy", "Professions", "Fade, clippers and mirror"],
    ["Farmer", "easy", "Professions", "Tractor, seeds and harvest"],
    ["Detective", "medium", "Professions", "Magnifying glass and suspects"],
    ["Journalist", "medium", "Professions", "Notebook, mic and deadlines"],
    ["Tailor", "medium", "Professions", "Tape measure and sewing machine"],
    ["Astronaut", "easy", "Professions", "Spacewalk and zero gravity"],
    ["Auctioneer", "hard", "Professions", "Fast-talking bids at a podium"],

    // Sports
    ["Football", "easy", "Sports", "Ninety minutes and a penalty box"],
    ["Basketball", "easy", "Sports", "Hoops and a three-point arc"],
    ["Tennis", "easy", "Sports", "Serve, volley and love"],
    ["Boxing", "easy", "Sports", "Gloves and twelve rounds"],
    ["Swimming", "easy", "Sports", "Laps in a lane"],
    ["Marathon", "medium", "Sports", "26.2 miles of running"],
    ["Table Tennis", "easy", "Sports", "Paddles across a small net"],
    ["Athletics", "medium", "Sports", "Track, field and a starting gun"],
    ["Cricket", "medium", "Sports", "Wickets and six-run overs"],
    ["Golf", "medium", "Sports", "Clubs, fairways and a tiny hole"],
    ["Wrestling", "medium", "Sports", "Grapple on a mat"],
    ["Skiing", "medium", "Sports", "Snow, poles and steep slopes"],

    // Games & Hobbies
    ["Chess", "easy", "Games & Hobbies", "King, queen and checkmate"],
    ["Hide and Seek", "easy", "Games & Hobbies", "Count to ten and go find"],
    ["Video Games", "easy", "Pastimes & Hobbies", "Controllers and high scores"],
    ["Gardening", "medium", "Games & Hobbies", "Soil, watering can and blooms"],
    ["Photography", "medium", "Games & Hobbies", "Shutter, lens and golden hour"],
    ["Karaoke", "easy", "Games & Hobbies", "Grab the mic and sing along"],
    ["Board Game", "medium", "Games & Hobbies", "Dice, pieces and a cardboard box"],
    ["Jigsaw Puzzle", "medium", "Games & Hobbies", "Thousand pieces on a table"],

    // Music & Instruments
    ["Guitar", "easy", "Music & Instruments", "Six strings and chords"],
    ["Drum Kit", "easy", "Music & Instruments", "Cymbals and a steady beat"],
    ["Piano", "easy", "Music & Instruments", "Black and white keys"],
    ["Violin", "medium", "Music & Instruments", "Bow across four strings"],
    ["Saxophone", "medium", "Music & Instruments", "Curved brass horn with a reed"],
    ["DJ", "medium", "Music & Instruments", "Turntables and a packed dance floor"],
    ["Flute", "medium", "Music & Instruments", "Blowing across a silver tube"],
    ["Trumpet", "medium", "Music & Instruments", "Brassy horn in jazz bands"],

    // New Professions, Sports & Hobbies
    ["Barista", "easy", "Professions", "Latte art and a long espresso line"],
    ["Plumber", "medium", "Professions", "Leaky pipe and a heavy wrench"],
    ["Tattoo Artist", "hard", "Professions", "Ink needle and very steady hands"],
    ["Flight Attendant", "medium", "Professions", "Safety demo before takeoff"],
    ["Surfing", "medium", "Sports", "Balancing on a board on a wave"],
    ["Archery", "medium", "Sports", "Bow, arrow and a bullseye"],
    ["Volleyball", "easy", "Sports", "Spike over a high net on sand"],
    ["Skateboarding", "medium", "Sports", "Kickflip and grinding rails"],
    ["Poker", "easy", "Games & Hobbies", "Bluffing with cards and hidden hands"],
    ["Sudoku", "medium", "Games & Hobbies", "Nine boxes filled with numbers"],
    ["Pottery", "medium", "Games & Hobbies", "Clay spinning on a wheel"],
    ["Birdwatching", "hard", "Games & Hobbies", "Binoculars up, notebook out, quiet"],
    ["Cello", "medium", "Music & Instruments", "Big bowed instrument between the knees"],
    ["Harmonica", "medium", "Music & Instruments", "Small mouth harp cupped in two hands"],
    ["Conductor", "hard", "Music & Instruments", "Baton waved at a full orchestra"],
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. Tricky Club Curveballs                                                  */
/* -------------------------------------------------------------------------- */

const TRICKY_PACK = buildPack(
  IMPOSTER_BUILTIN_PACK_IDS[3],
  "Tricky Club Curveballs",
  "Clever concepts, social moments, and subtle curveballs for sharp bluffers.",
  "Tricky Club Curveballs",
  [
    // Social Moments
    ["Group Chat", "easy", "Social Moments", "Dozens of unread messages and memes"],
    ["Inside Joke", "medium", "Social Moments", "Only the squad laughs at the reference"],
    ["Awkward Silence", "medium", "Social Moments", "Nobody knows what to say next"],
    ["Small Talk", "medium", "Social Moments", "Safe chatter about the weather"],
    ["Eye Contact", "medium", "Social Moments", "Looking straight into someone\u2019s gaze"],
    [
      "First Impression",
      "medium",
      "Social Moments",
      "The snap judgment on meeting someone",
    ],
    ["Missed Call", "easy", "Social Moments", "A blinking notification to call back"],
    ["Group Photo", "easy", "Social Moments", "Squeeze together and say cheese"],
    ["Standing in Line", "easy", "Social Moments", "Shuffling forward one spot at a time"],
    [
      "Saying Goodbye at the Door",
      "hard",
      "Social Moments",
      "Five more stories before actually leaving",
    ],

    // Everyday Concepts
    ["Traffic Jam", "easy", "Everyday Concepts", "Bumper to bumper and going nowhere"],
    ["Deadline", "medium", "Everyday Concepts", "The clock that makes everyone hurry"],
    ["Procrastination", "medium", "Everyday Concepts", "Doing anything but the task"],
    ["Brain Freeze", "medium", "Everyday Concepts", "Too much ice cream too fast"],
    ["Sunburn", "easy", "Everyday Concepts", "Red skin after a day at the beach"],
    ["Jet Lag", "medium", "Everyday Concepts", "Body clock in the wrong time zone"],
    ["Loose Change", "medium", "Everyday Concepts", "Coins rattling at the bottom of a bag"],
    ["Lost Keys", "easy", "Everyday Concepts", "Patting every pocket in a panic"],
    ["Midnight Snack", "easy", "Everyday Concepts", "Fridge raid after lights out"],
    ["Housewarming", "medium", "Everyday Concepts", "New place, first guests and gifts"],

    // Tricky Curveballs
    [
      "Deja Vu",
      "medium",
      "Tricky Curveballs",
      "The strange feeling you have lived this before",
    ],
    ["Peer Pressure", "medium", "Tricky Curveballs", "Everyone else is doing it"],
    ["FOMO", "medium", "Tricky Curveballs", "Anxiety about missing out on the fun"],
    ["Gossip", "medium", "Tricky Curveballs", "Whispered news about someone else"],
    ["White Lie", "medium", "Tricky Curveballs", "A tiny harmless fib to keep the peace"],
    ["Double Booking", "hard", "Tricky Curveballs", "Two plans landed on the same hour"],
    [
      "Sunk Cost",
      "hard",
      "Tricky Curveballs",
      "Staying because you already invested so much",
    ],
    [
      "Reverse Psychology",
      "hard",
      "Tricky Curveballs",
      "Tricking someone by asking for the opposite",
    ],
    ["Plot Twist", "medium", "Tricky Curveballs", "The story flips when you least expect it"],
    ["Cliffhanger", "medium", "Tricky Curveballs", "Ending an episode on a burning question"],

    // Club Curveballs
    [
      "Secondhand Embarrassment",
      "hard",
      "Club Curveballs",
      "Cringing at someone else\u2019s blunder",
    ],
    ["Payday", "easy", "Club Curveballs", "Bank alert and instant spending"],
    ["Cold Shower", "medium", "Club Curveballs", "A shocking wake-up splash"],
    ["Sunday Scaries", "hard", "Club Curveballs", "Dread creeping in before Monday"],
    ["Spicy Food", "medium", "Club Curveballs", "Water is not the cure"],
    ["Hiccups", "easy", "Club Curveballs", "Involuntary squeaks you cannot stop"],
    ["Alarm Snooze", "easy", "Club Curveballs", "Five more minutes, over and over"],
    [
      "Voice Note",
      "medium",
      "Club Curveballs",
      "A long recorded message instead of typing",
    ],
    ["Wi-Fi Password", "medium", "Club Curveballs", "The sacred string everyone asks for"],
    ["Last Slice", "easy", "Club Curveballs", "The final piece everyone eyes quietly"],

    // Extra Social Tension
    ["Read Receipt", "medium", "Social Moments", "Two blue ticks that say everything"],
    ["Plus One", "easy", "Social Moments", "The guest you bring to somebody else's party"],
    ["Third Wheel", "medium", "Social Moments", "The extra friend tagging along on a date"],

    // Extra Everyday Concepts
    ["Low Battery", "easy", "Everyday Concepts", "One red percent and a hunt for a plug"],
    ["Muscle Memory", "medium", "Everyday Concepts", "Hands doing it without asking your brain"],
    ["Earworm", "medium", "Everyday Concepts", "A song looping in your head all day"],
    ["Speed Bump", "easy", "Everyday Concepts", "Raised hump that makes drivers slow down"],

    // Extra Tricky Curveballs
    ["Murphy's Law", "medium", "Tricky Curveballs", "Anything that can go wrong, does"],
    ["Placebo Effect", "hard", "Tricky Curveballs", "The sugar pill that somehow still works"],
    ["Mandela Effect", "hard", "Tricky Curveballs", "Everyone swears they remember it differently"],
    ["Lucky Streak", "easy", "Tricky Curveballs", "Everything keeps going your way for once"],

    // Extra Club Curveballs
    ["Hot Seat", "medium", "Club Curveballs", "Everyone fires questions at one person"],
    ["Split Bill", "medium", "Club Curveballs", "Who ordered what? Out comes the calculator"],
    ["Awkward Hug", "medium", "Club Curveballs", "Half-armed lean that lasts too long"],
    ["Unspoken Rule", "hard", "Club Curveballs", "Everyone knows it, nobody wrote it down"],
  ],
);

/* -------------------------------------------------------------------------- */
/* Export                                                                     */
/* -------------------------------------------------------------------------- */

export const IMPOSTER_BUILTIN_PACKS: ContentPackFull<ImposterWord>[] = [
  NIGERIA_PACK,
  EVERYDAY_PACK,
  OCCUPATIONS_PACK,
  TRICKY_PACK,
];
