import type { ContentPackFull, Difficulty, TabooCard } from "@raucous/shared";

import { TABOO_BUILTIN_PACK_IDS, TABOO_GAME_ID } from "../shared/index.js";

/** Fixed timestamp so built-in pack metadata stays deterministic across runs. */
const BUILTIN_PACK_CREATED_AT = Date.UTC(2025, 0, 1);

type PackEntry = readonly [word: string, difficulty: Difficulty, category: string, forbidden: readonly string[]];

function buildPack(
  id: string,
  title: string,
  description: string,
  category: string,
  entries: readonly PackEntry[],
): ContentPackFull<TabooCard> {
  return {
    id,
    gameId: TABOO_GAME_ID,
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
      forbidden: [...entry[3]],
      category: entry[2],
      difficulty: entry[1],
    })),
  };
}

/** Guard used by both built-in verification and custom-pack loading. */
export function isPlayableTabooCard(card: TabooCard): boolean {
  const word = card.word.trim();
  if (word.length === 0) return false;
  if (card.category.trim().length === 0) return false;
  if (card.forbidden.length < 3 || card.forbidden.length > 6) return false;

  const target = word.toLowerCase();
  const seen = new Set<string>();
  for (const raw of card.forbidden) {
    const forbidden = raw.trim();
    if (forbidden.length === 0) return false;
    const key = forbidden.toLowerCase();
    if (key === target) return false;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/* 1. Lagos Street & Everyday Naija                                           */
/* -------------------------------------------------------------------------- */

const LAGOS_PACK = buildPack(
  TABOO_BUILTIN_PACK_IDS[0],
  "Lagos Street & Everyday Naija",
  "Danfo conductors, third mainland traffic, NEPA light and every hustle in between.",
  "No Talk Am! (Naija)",
  [
    ["Danfo", "easy", "Street Transport", ["Yellow", "Bus", "Conductor", "Route", "Shout"]],
    ["Agbero", "medium", "Street Life", ["Motor Park", "Conductor", "Load", "Bus Stop", "Tout"]],
    ["Okada", "easy", "Transport", ["Motorcycle", "Ride", "Driver", "Traffic", "Helmet"]],
    ["Keke Napep", "easy", "Transport", ["Tricycle", "Three Wheels", "Yellow", "Rickshaw", "Driver"]],
    ["Go-Slow", "easy", "Traffic", ["Traffic", "Jam", "Hold-up", "Delay", "Lagos"]],
    ["Up NEPA", "easy", "Everyday", ["Electricity", "Power", "Light", "Generator", "Blackout"]],
    ["Sapa", "medium", "Slang", ["Broke", "Money", "Empty Account", "Debt", "Hustle"]],
    ["Japa", "medium", "Slang", ["Relocate", "Visa", "Passport", "Leave", "Abroad"]],
    ["Third Mainland Bridge", "medium", "Landmark", ["Lagos", "Bridge", "Lagoon", "Traffic", "Mainland"]],
    ["Balogun Market", "medium", "Landmark", ["Lagos Island", "Market", "Fabric", "Shopping", "Trade"]],
    ["Generator", "easy", "Everyday", ["Petrol", "Noise", "Power", "Fumes", "Igen"]],
    ["Fuel Queue", "easy", "Everyday", ["Petrol", "Station", "Long Line", "Pump", "Waiting"]],
    ["Lekki Toll Gate", "hard", "Landmark", ["Lekki", "Bridge", "Toll", "Payment", "Epe"]],
    ["Pure Water", "easy", "Everyday", ["Sachet", "Nylon", "Water", "Cold", "Fifty Naira"]],
    ["Shine Your Eye", "medium", "Slang", ["Look", "Careful", "Alert", "Watch", "Wise"]],
    ["Bolt Driver", "easy", "Transport", ["Taxi", "Car", "App", "Ride", "Pickup"]],
    ["Area Boy", "medium", "Street Life", ["Street", "Gang", "Touting", "Corner", "Hustler"]],
    ["Ajebutter", "medium", "Slang", ["Soft", "Spoiled", "Posh", "Rich", "Daddy"]],
    ["Ajepako", "medium", "Slang", ["Local", "Hustle", "Village", "Street", "Rough"]],
    ["Landlord", "easy", "Everyday", ["Rent", "House", "Tenant", "Quit Notice", "Property"]],
    ["House Agent", "medium", "Everyday", ["Rent", "Commission", "Flat", "Property", "Tenant"]],
    ["Bus Conductor", "easy", "Transport", ["Danfo", "Change", "Shout", "Stop", "Route"]],
    ["Lastma", "medium", "Street Life", ["Traffic", "Officer", "Yellow", "Road", "Fine"]],
    ["Computer Village", "medium", "Landmark", ["Ikeja", "Phone", "Gadget", "Repair", "Technician"]],
    ["Victoria Island", "medium", "Landmark", ["Lagos", "Island", "Business", "Office", "VI"]],
    ["Oshodi", "hard", "Landmark", ["Lagos", "Market", "Transport", "Interchange", "Crowd"]],
    ["Yaba", "medium", "Landmark", ["Lagos", "Tech", "Students", "Mainland", "Market"]],
    ["Obalende", "hard", "Landmark", ["Lagos", "Bus Stop", "Island", "Traffic", "Garage"]],
    ["Molue", "easy", "Street Transport", ["Bus", "Yellow", "Lagos", "Conductor", "Old"]],
    ["Ferry", "medium", "Transport", ["Boat", "Water", "Lagoon", "Jetty", "Third Mainland"]],
    ["Mr Biggs", "medium", "Everyday", ["Pastry", "Meat Pie", "Fast Food", "Restaurant", "Lagos"]],
    ["Buka", "easy", "Everyday", ["Food", "Rice", "Stew", "Roadside", "Cheap"]],
    ["Lagos Airport", "medium", "Landmark", ["Plane", "Ikeja", "Travel", "Abroad", "Terminal"]],
    ["Peckham", "hard", "Diaspora", ["London", "Diaspora", "Market", "Bus", "Nigerians"]],
    ["Care Package", "medium", "Diaspora", ["Box", "Mummy", "Garri", "Abroad", "Egusi"]],
    ["Harmattan", "medium", "Everyday", ["Dust", "Dry", "December", "Lotion", "Cold"]],
    ["Rent", "easy", "Everyday", ["Landlord", "House", "Payment", "Yearly", "Advance"]],
    ["Face-Me-I-Face-You", "medium", "Home", ["Compound", "Neighbour", "Shared", "Corridor", "Room"]],
    ["Self-Contained", "medium", "Home", ["Flat", "Kitchen", "Toilet", "Apartment", "One Room"]],
    ["Street Hawker", "easy", "Street Life", ["Goods", "Head", "Sell", "Road", "Traffic"]],
    ["Bus Stop", "easy", "Transport", ["Bus", "Danfo", "Wait", "Passenger", "Queue"]],
    ["Fuel Subsidy", "hard", "Everyday", ["Petrol", "Government", "Pump", "Price", "Remove"]],
    ["NYSC", "medium", "Everyday", ["Corper", "Uniform", "Camp", "Youth", "Service"]],
    ["Aso Rock", "hard", "Landmark", ["Abuja", "President", "Government", "Rock", "Villa"]],
  ],
);

/* -------------------------------------------------------------------------- */
/* 2. Owambe, Food & Slang                                                    */
/* -------------------------------------------------------------------------- */

const FOOD_PACK = buildPack(
  TABOO_BUILTIN_PACK_IDS[1],
  "Owambe, Food & Slang",
  "Party jollof, small chops, aso-ebi and the Naija slang that goes with every plate.",
  "No Talk Am! (Naija)",
  [
    ["Owambe", "easy", "Owambe", ["Party", "Wedding", "Jollof", "Celebration", "Aso-Ebi"]],
    ["Party Jollof", "easy", "Rice", ["Rice", "Smoky", "Pot", "Tomato", "Firewood"]],
    ["Suya", "easy", "Street Food", ["Beef", "Spicy", "Skewer", "Pepper", "Yaji"]],
    ["Small Chops", "easy", "Party Food", ["Samosa", "Snack", "Bite-size", "Appetizer", "Platter"]],
    ["Aso-Ebi", "medium", "Owambe", ["Uniform", "Fabric", "Cloth", "Family", "Matching"]],
    ["Amala & Ewedu", "hard", "Swallow", ["Yoruba", "Swallow", "Draw Soup", "Bitterleaf", "Brown"]],
    ["Pounded Yam", "easy", "Swallow", ["Mortar", "Pestle", "Swallow", "White", "Mash"]],
    ["Egusi Soup", "medium", "Soup", ["Melon", "Seeds", "Soup", "Vegetable", "Stockfish"]],
    ["Moi Moi", "easy", "Beans", ["Beans", "Steamed", "Leaf", "Pudding", "Ewa"]],
    ["Akara", "easy", "Beans", ["Beans", "Fried", "Breakfast", "Ball", "Pap"]],
    ["Puff-Puff", "easy", "Snack", ["Dough", "Fried", "Sweet", "Ball", "Snack"]],
    ["Chin-Chin", "easy", "Snack", ["Flour", "Crunchy", "Cube", "Snack", "Baked"]],
    ["Zobo", "easy", "Drink", ["Hibiscus", "Red", "Chilled", "Leaves", "Drink"]],
    ["Chapman", "medium", "Drink", ["Bitters", "Cucumber", "Red", "Lagos", "Glass"]],
    ["Asun", "medium", "Meat", ["Goat", "Pepper", "Roast", "Spicy", "Smoky"]],
    ["Nkwobi", "hard", "Meat", ["Cow Foot", "Palm Oil", "Spicy", "Igbo", "Wooden Bowl"]],
    ["Pepper Soup", "easy", "Soup", ["Spicy", "Broth", "Catfish", "Goat", "Hot"]],
    ["Ewa Agoyin", "medium", "Beans", ["Beans", "Mashed", "Pepper Sauce", "Bread", "Mama"]],
    ["Boli & Groundnut", "medium", "Street Food", ["Plantain", "Roasted", "Peanut", "Charcoal", "Street"]],
    ["Ijebu Garri", "easy", "Swallow", ["Cassava", "Crispy", "Soak", "Cold Water", "Ogun"]],
    ["Detty December", "medium", "Slang", ["December", "Lagos", "Outing", "Concert", "Party"]],
    ["Soft Life", "easy", "Slang", ["Comfort", "Money", "Luxury", "Relax", "Enjoy"]],
    ["Aproko", "easy", "Slang", ["Gossip", "Talk", "News", "Amebo", "Neighbor"]],
    ["Wahala", "easy", "Slang", ["Trouble", "Problem", "Drama", "Noise", "Headache"]],
    ["Shege", "medium", "Slang", ["Suffering", "Hardship", "Struggle", "Pain", "Hustle"]],
    ["E Choke", "easy", "Slang", ["Surprise", "Shock", "Overwhelming", "Wow", "Too Much"]],
    ["Cruise", "medium", "Slang", ["Fun", "Enjoy", "Vibe", "Hangout", "Joke"]],
    ["Gbedu", "medium", "Slang", ["Music", "Beat", "Loud", "Speaker", "Party"]],
    ["Ofada Rice", "medium", "Rice", ["Local", "Leaf", "Ayamase", "Ogun", "Brown"]],
    ["Ayamase", "hard", "Stew", ["Green Pepper", "Stew", "Ofada", "Spicy", "Designer"]],
    ["Ogbono Soup", "medium", "Soup", ["Draw", "Seed", "Swallow", "Mango", "Sticky"]],
    ["Edikang Ikong", "hard", "Soup", ["Calabar", "Vegetable", "Waterleaf", "Ugu", "Soup"]],
    ["Kilishi", "medium", "Meat", ["Beef", "Dried", "Spicy", "Northern", "Peanut"]],
    ["Fried Plantain", "easy", "Side", ["Dodo", "Ripe", "Yellow", "Oil", "Sweet"]],
    ["Abacha", "medium", "Street Food", ["Cassava", "Salad", "Ugba", "Garden Egg", "Igbo"]],
    ["Indomie", "easy", "Noodles", ["Noodles", "Packet", "Boil", "Egg", "Seasoning"]],
    ["Palm Wine", "easy", "Drink", ["Tree", "Tapper", "White", "Gourd", "Drink"]],
    ["Spraying", "medium", "Owambe", ["Money", "Naira", "Forehead", "Dance", "Party"]],
    ["Gele", "easy", "Fashion", ["Head", "Tie", "Wrap", "Women", "Party"]],
    ["Aso-Oke", "medium", "Fabric", ["Fabric", "Yoruba", "Weave", "Cap", "Cloth"]],
    ["Souvenir", "medium", "Owambe", ["Gift", "Mug", "Take Home", "Print", "Bag"]],
    ["Abeg", "easy", "Slang", ["Please", "Beg", "Help", "Excuse", "Naija"]],
    ["Tokunbo", "medium", "Slang", ["Second-hand", "Abroad", "Car", "Used", "Toyota"]],
    ["No Gree For Anybody", "hard", "Slang", ["Stubborn", "2024", "Motto", "Refuse", "Trend"]],
  ],
);

/* -------------------------------------------------------------------------- */
/* 3. Afrobeats, Nollywood & Icons                                            */
/* -------------------------------------------------------------------------- */

const CULTURE_PACK = buildPack(
  TABOO_BUILTIN_PACK_IDS[2],
  "Afrobeats, Nollywood & Icons",
  "Chart-topping artists, Nollywood legends, national heroes and cultural touchstones.",
  "No Talk Am! (Naija)",
  [
    ["Burna Boy", "easy", "Afrobeats", ["Grammy", "Odogwu", "Last Last", "Port Harcourt", "Singer"]],
    ["Wizkid", "easy", "Afrobeats", ["Starboy", "Joro", "Ojuelegba", "Grammy", "Singer"]],
    ["Davido", "easy", "Afrobeats", ["OBO", "Assurance", "Fall", "DMW", "Singer"]],
    ["Asake", "medium", "Afrobeats", ["Mr Money", "Fuji", "Terminator", "Sungba", "Lagos"]],
    ["Rema", "medium", "Afrobeats", ["Calm Down", "Benin", "Selena", "Rave", "Singer"]],
    ["Fela Kuti", "easy", "Legend", ["Afrobeat", "Saxophone", "Abami Eda", "Shrine", "Kalakuta"]],
    ["2Baba", "medium", "Music", ["Tuface", "African Queen", "Benue", "Plantashun", "Singer"]],
    ["D'banj", "medium", "Music", ["Koko", "Harmonica", "Entertainer", "Mo Hits", "Oliver"]],
    ["P-Square", "easy", "Music", ["Twins", "Dance", "Personally", "Ejeajo", "Brothers"]],
    ["Tiwa Savage", "medium", "Afrobeats", ["Mama Jam", "Female", "Somebody's Son", "Lagos", "Singer"]],
    ["Genevieve Nnaji", "medium", "Nollywood", ["Actress", "Lionheart", "Face", "Movie", "Director"]],
    ["Pete Edochie", "easy", "Nollywood", ["Okonkwo", "Actor", "Igbo", "Eze", "Legend"]],
    ["Nkem Owoh", "medium", "Nollywood", ["Osuofia", "Actor", "Comedy", "Gozie", "Legend"]],
    ["Funke Akindele", "medium", "Nollywood", ["Jenifa", "Actress", "Comedy", "Omo Ghetto", "Producer"]],
    ["Patience Ozokwor", "medium", "Nollywood", ["Mama G", "Actress", "Villain", "Wicked", "Legend"]],
    ["Aki & Pawpaw", "medium", "Nollywood", ["Comedy", "Duo", "Chinedu", "Osita", "Actors"]],
    ["Super Eagles", "easy", "Sports", ["Football", "Green", "AFCON", "Team", "Striker"]],
    ["BBNaija", "easy", "TV", ["Reality TV", "Housemate", "Vote", "Big Brother", "Show"]],
    ["Zanku", "medium", "Dance", ["Legwork", "Zlatan", "Move", "Beat", "Dance"]],
    ["The Wedding Party", "hard", "Nollywood", ["Movie", "Nollywood", "Banky", "Comedy", "Reception"]],
    ["Things Fall Apart", "medium", "Literature", ["Chinua Achebe", "Okonkwo", "Novel", "Book", "Umuofia"]],
    ["Super Story", "medium", "TV", ["TV Show", "Wale Adenuga", "Drama", "Family", "Sunday"]],
    ["King Sunny Adé", "hard", "Music", ["Juju", "Guitar", "Legend", "Ondo", "Band"]],
    ["Tafawa Balewa Square", "hard", "Landmark", ["Lagos", "Square", "Monument", "TBS", "Events"]],
    ["Naira", "easy", "Money", ["Money", "Currency", "CBN", "Notes", "Kobo"]],
    ["Afrobeats", "medium", "Music", ["Genre", "Naija", "Global", "Beat", "Dance"]],
    ["Nollywood", "easy", "Film", ["Actors", "Movies", "Industry", "Lagos", "Cinema"]],
    ["Agbada", "easy", "Fashion", ["Robe", "Yoruba", "Traditional", "Embroidery", "Flowing"]],
    ["Olamide", "medium", "Afrobeats", ["Baddo", "YBNL", "Rapper", "Wo", "Lagos"]],
    ["Ayra Starr", "medium", "Afrobeats", ["Celestial", "Sabi", "Rush", "Benin", "Singer"]],
    ["Tems", "medium", "Afrobeats", ["Essence", "Wizkid", "Grammy", "Singer", "Free Mind"]],
    ["Kizz Daniel", "medium", "Afrobeats", ["Buga", "Woju", "Singer", "Yeba", "Lagos"]],
    ["Living In Bondage", "hard", "Nollywood", ["Nollywood", "VHS", "Movie", "Ritual", "1992"]],
    ["Gangs of Lagos", "hard", "Nollywood", ["Amazon", "Prime", "Isale Eko", "Movie", "Lagos"]],
    ["Kunle Afolayan", "medium", "Nollywood", ["Director", "Anikulapo", "September", "Actor", "Film"]],
    ["O2 Brixton", "hard", "Music", ["London", "Concert", "Afrobeats", "Brixton", "Stage"]],
    ["Notting Hill Carnival", "medium", "Diaspora", ["London", "August", "Parade", "Costume", "Caribbean"]],
    ["Sadio Mané", "medium", "Sports", ["Senegal", "Liverpool", "Winger", "Forward", "Lions"]],
    ["Mohamed Salah", "medium", "Sports", ["Egypt", "Liverpool", "Pharaoh", "Winger", "Goal"]],
    ["Victor Osimhen", "medium", "Sports", ["Striker", "Napoli", "Galatasaray", "Super Eagles", "Mask"]],
    ["Jay-Jay Okocha", "medium", "Sports", ["Midfielder", "Skills", "Bolton", "Captain", "Number 10"]],
    ["AFCON", "medium", "Sports", ["Africa", "Cup", "Nations", "Football", "Trophy"]],
    ["Ngozi Okonjo-Iweala", "hard", "Icons", ["WTO", "Economist", "Trade", "Director", "Nigeria"]],
    ["Chimamanda Adichie", "hard", "Literature", ["Author", "Americanah", "Feminist", "Yellow Sun", "Novel"]],
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. Global Party Mix                                                        */
/* -------------------------------------------------------------------------- */

const GLOBAL_PACK = buildPack(
  TABOO_BUILTIN_PACK_IDS[3],
  "Global Party Mix",
  "Universal pop-culture, travel and party classics for a mixed crowd.",
  "Global Party",
  [
    ["Karaoke", "easy", "Party", ["Sing", "Microphone", "Song", "Lyrics", "Stage"]],
    ["Selfie", "easy", "Everyday", ["Camera", "Phone", "Pose", "Picture", "Smile"]],
    ["Birthday Cake", "easy", "Party", ["Candle", "Icing", "Wish", "Slice", "Balloons"]],
    ["Roller Coaster", "medium", "Fun", ["Theme Park", "Scream", "Track", "Loop", "Ride"]],
    ["Emoji", "medium", "Tech", ["Smiley", "Text", "Icon", "Face", "Phone"]],
    ["Wi-Fi", "easy", "Tech", ["Internet", "Signal", "Router", "Password", "Connect"]],
    ["Passport", "medium", "Travel", ["Border", "Stamp", "Airport", "Photo", "Visa"]],
    ["Elevator", "easy", "Everyday", ["Lift", "Floor", "Button", "Building", "Up"]],
    ["Traffic Light", "easy", "Everyday", ["Red", "Green", "Amber", "Stop", "Road"]],
    ["Netflix", "easy", "Entertainment", ["Streaming", "Series", "Movie", "Binge", "Screen"]],
    ["Popcorn", "easy", "Snack", ["Cinema", "Butter", "Kernel", "Snack", "Movie"]],
    ["Eiffel Tower", "medium", "Travel", ["Paris", "France", "Iron", "Landmark", "Tall"]],
    ["Statue of Liberty", "medium", "Travel", ["New York", "Torch", "Copper", "Green", "Landmark"]],
    ["Great Wall", "hard", "Travel", ["China", "Stone", "Fortress", "Beijing", "Ancient"]],
    ["Pyramid", "medium", "History", ["Egypt", "Pharaoh", "Desert", "Triangle", "Ancient"]],
    ["Pizza", "easy", "Food", ["Italy", "Cheese", "Slice", "Dough", "Topping"]],
    ["Sushi", "medium", "Food", ["Japan", "Rice", "Fish", "Roll", "Seaweed"]],
    ["Ice Cream", "easy", "Dessert", ["Cold", "Cone", "Scoop", "Vanilla", "Melt"]],
    ["Football", "medium", "Sports", ["Soccer", "Goal", "Ball", "Pitch", "Kick"]],
    ["Medal", "medium", "Sports", ["Gold", "Silver", "Bronze", "Winner", "Olympics"]],
    ["Fireworks", "easy", "Celebration", ["Sky", "Sparkle", "Explosion", "New Year", "Color"]],
    ["Road Trip", "medium", "Travel", ["Car", "Highway", "Snacks", "Playlist", "Drive"]],
    ["Photo Bomb", "medium", "Party", ["Camera", "Background", "Surprise", "Picture", "Jump In"]],
    ["Truth or Dare", "medium", "Party", ["Game", "Question", "Challenge", "Secret", "Spin"]],
    ["Musical Chairs", "medium", "Party", ["Chairs", "Music", "Circle", "Sit", "Elimination"]],
    ["TikTok", "medium", "Tech", ["Video", "App", "Viral", "Trend", "Dance"]],
    ["Superhero", "easy", "Pop Culture", ["Cape", "Mask", "Rescue", "Power", "Comic"]],
    ["Snowball Fight", "medium", "Fun", ["Winter", "Snow", "Throw", "Team", "Cold"]],
    ["Cricket", "medium", "Sports", ["Bat", "Ball", "Wicket", "England", "India"]],
    ["Penalty Shootout", "medium", "Sports", ["Goal", "Keeper", "Spot", "Miss", "Football"]],
    ["Gym", "easy", "Everyday", ["Weights", "Treadmill", "Sweat", "Fitness", "Muscle"]],
    ["AI Chatbot", "medium", "Tech", ["Prompt", "Robot", "Answer", "ChatGPT", "Typing"]],
    ["QR Code", "easy", "Tech", ["Scan", "Square", "Camera", "Link", "Phone"]],
    ["Black Friday", "medium", "Shopping", ["Sale", "Discount", "Deals", "Shopping", "November"]],
    ["Boarding Pass", "medium", "Travel", ["Flight", "Gate", "Seat", "Plane", "Check-in"]],
    ["IKEA", "medium", "Everyday", ["Furniture", "Sweden", "Flatpack", "Meatballs", "Warehouse"]],
    ["Group Chat", "easy", "Everyday", ["Friends", "Messages", "Mute", "Admin", "Phone"]],
    ["Voice Note", "easy", "Tech", ["Audio", "WhatsApp", "Record", "Listen", "Speak"]],
    ["Spoiler", "easy", "Entertainment", ["Ending", "Ruin", "Tell", "Surprise", "Movie"]],
    ["Fridge Magnet", "easy", "Travel", ["Fridge", "Souvenir", "Tourist", "Gift", "Door"]],
    ["Queue", "easy", "Everyday", ["Line", "Wait", "Tickets", "People", "Patience"]],
    ["Meme", "medium", "Pop Culture", ["Funny", "Picture", "Share", "Viral", "Joke"]],
    ["Game Night", "medium", "Party", ["Board", "Dice", "Friends", "Cards", "Winner"]],
    ["Costume Party", "easy", "Party", ["Halloween", "Dress Up", "Mask", "Wig", "Theme"]],
  ],
);

export const TABOO_BUILTIN_PACKS: ContentPackFull<TabooCard>[] = [
  LAGOS_PACK,
  FOOD_PACK,
  CULTURE_PACK,
  GLOBAL_PACK,
];

export function getBuiltinTabooPack(packId: string): ContentPackFull<TabooCard> | null {
  return TABOO_BUILTIN_PACKS.find((pack) => pack.id === packId) ?? null;
}
