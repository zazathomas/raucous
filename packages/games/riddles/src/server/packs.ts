import type { ContentPackFull, RiddleItem } from "@raucous/shared";

import { RIDDLES_GAME_ID } from "../shared";

/* -------------------------------------------------------------------------- */
/* Pack helper                                                                */
/* -------------------------------------------------------------------------- */

function defineRiddlePack(
  meta: {
    id: string;
    title: string;
    description: string;
    category: string;
  },
  items: RiddleItem[],
): ContentPackFull<RiddleItem> {
  return {
    id: meta.id,
    gameId: RIDDLES_GAME_ID,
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
/* 1. Classic Brainteasers (Global)                                           */
/* -------------------------------------------------------------------------- */

const CLASSIC_ITEMS: RiddleItem[] = [
  {
    id: "classic-shadow",
    riddle:
      "I follow you all day long, copying every move you make, yet I vanish completely when the lights go out. What am I?",
    answer: "shadow",
    aliases: ["shadows", "a shadow", "my shadow"],
    hint: "Dark shape on the ground that copies every move you make.",
    explanation: "A shadow is cast whenever an object blocks light.",
    category: "Classic",
    difficulty: "easy",
  },
  {
    id: "classic-echo",
    riddle:
      "I have no voice of my own, yet I repeat every word you shout into the valley. What am I?",
    answer: "echo",
    aliases: ["an echo", "echoes"],
    hint: "The valley throws your voice straight back at you.",
    explanation: "Sound waves bounce off surfaces and return to your ears.",
    category: "Classic",
    difficulty: "easy",
  },
  {
    id: "classic-map",
    riddle:
      "I show you every country, river, and road in the world, yet I have no legs and cannot move an inch. What am I?",
    answer: "map",
    aliases: ["maps", "a map", "world map", "atlas"],
    hint: "Fold me out on a road trip when you lose your way.",
    explanation: "A map is a flat drawing of places, rivers, and roads.",
    category: "Travel",
    difficulty: "easy",
  },
  {
    id: "classic-candle",
    riddle:
      "I grow shorter the more I work, and my bright crown melts away in the dark. What am I?",
    answer: "candle",
    aliases: ["a candle", "candles", "wax candle"],
    hint: "A little flame dances on my wick as my body melts away.",
    explanation: "A candle burns down as its wax melts.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "classic-sponge",
    riddle:
      "I soak up every drop I touch, yet I am always thirsty again after one good squeeze. What am I?",
    answer: "sponge",
    aliases: ["a sponge", "sponges", "bath sponge"],
    hint: "Full of tiny holes for washing dishes and soaking spills.",
    explanation: "A sponge holds water in its pores until squeezed.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "classic-towel",
    riddle:
      "I am always dry when I hang around, until you need me most — then I get soaked. What am I?",
    answer: "towel",
    aliases: ["a towel", "towels", "bath towel"],
    hint: "You grab me right after a shower to dry off.",
    explanation: "A bath towel dries you off and ends up wet.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "classic-clock",
    riddle:
      "I have hands but never clap, and I have a face but never smile — yet I tell you when to run. What am I?",
    answer: "clock",
    aliases: ["a clock", "clocks", "wall clock", "timepiece"],
    hint: "Its hands tick steadily around a circle all day.",
    explanation: "A clock has hands and a face and tells the time.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "classic-footsteps",
    riddle:
      "You can hear me coming before you see me, and I leave a trail of prints behind — but I only exist when someone walks. What am I?",
    answer: "footsteps",
    aliases: ["footstep", "steps", "footprints", "footprint"],
    hint: "The sound your shoes make on the pavement as you walk.",
    explanation: "Each step makes a sound and a mark behind you.",
    category: "Nature",
    difficulty: "easy",
  },
  {
    id: "classic-piano",
    riddle:
      "I have many keys but not a single lock, and I have lots of notes but no money. What am I?",
    answer: "piano",
    aliases: ["a piano", "pianos", "grand piano", "keyboard"],
    hint: "Sit on my bench and let your fingers dance over ivory and black.",
    explanation: "A piano has keys that play musical notes.",
    category: "Music",
    difficulty: "easy",
  },
  {
    id: "classic-stamp",
    riddle:
      "I travel across the world stuck in a corner, licked on one side and covered in pictures on the other. What am I?",
    answer: "stamp",
    aliases: ["postage stamp", "a stamp", "stamps", "postage stamps"],
    hint: "Stick me in the corner of a letter to pay for mail.",
    explanation: "A postage stamp pays for mail and sticks to the envelope corner.",
    category: "Travel",
    difficulty: "easy",
  },
  {
    id: "classic-silence",
    riddle:
      "I can fill an entire room without making a single sound, and loud voices run away when I arrive. What am I?",
    answer: "silence",
    aliases: ["quiet", "quietness", "stillness"],
    hint: "The sound of nothing at all filling the room.",
    explanation: "Silence is the complete absence of sound.",
    category: "Classic",
    difficulty: "easy",
  },
  {
    id: "classic-breath",
    riddle:
      "I come in and out of you thousands of times a day, though you rarely notice me until you run. What am I?",
    answer: "breath",
    aliases: ["breathing", "my breath", "air"],
    hint: "It fills your lungs in and out all day long.",
    explanation: "Breathing moves air in and out of your lungs.",
    category: "Body",
    difficulty: "easy",
  },
  {
    id: "classic-fire",
    riddle:
      "Give me food and I will grow tall and bright; give me water and I will die at once. What am I?",
    answer: "fire",
    aliases: ["flame", "flames", "a fire", "campfire"],
    hint: "The bright orange dancer that feeds on logs.",
    explanation: "Fire feeds on wood and is put out by water.",
    category: "Nature",
    difficulty: "easy",
  },
  {
    id: "classic-promise",
    riddle:
      "I weigh nothing, yet I can hold two people together across an ocean — and breaking me hurts more than any fall. What am I?",
    answer: "promise",
    aliases: ["a promise", "promises", "oath", "vow", "word of honour", "word of honor"],
    hint: "A solemn pledge you give your word to keep.",
    explanation: "A promise is a commitment held by trust.",
    category: "Classic",
    difficulty: "medium",
  },
  {
    id: "classic-mirror",
    riddle:
      "I show you your closest friend the moment you look at me, but I never speak and never blink. What am I?",
    answer: "mirror",
    aliases: ["a mirror", "mirrors", "looking glass"],
    hint: "You check your hair in me every morning before leaving.",
    explanation: "A mirror reflects your own face back at you.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "classic-coin",
    riddle:
      "I have a head and a tail, but no body and no legs — yet people toss me to settle a bet. What am I?",
    answer: "coin",
    aliases: ["a coin", "coins", "penny"],
    hint: "Flip me in the air and call heads or tails.",
    explanation: "A coin has heads and tails and is tossed to decide things.",
    category: "Classic",
    difficulty: "easy",
  },
  {
    id: "classic-river",
    riddle:
      "I have a mouth but never speak, a bed but never sleep, and I run without legs all day long. What am I?",
    answer: "river",
    aliases: ["a river", "rivers", "stream", "streams"],
    hint: "A winding ribbon of water flowing down to the sea.",
    explanation: "A river has a mouth where it meets the sea and a bed beneath it.",
    category: "Nature",
    difficulty: "medium",
  },
  {
    id: "classic-bottle",
    riddle:
      "I have a neck but no head, a belly but no legs, and people pour me out when they are thirsty. What am I?",
    answer: "bottle",
    aliases: ["a bottle", "bottles", "water bottle"],
    hint: "A glass container with a narrow neck for drinks.",
    explanation: "A bottle has a neck and a flat base and holds liquid.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "classic-envelope",
    riddle:
      "I wear my address on my back and keep my secrets sealed under a tongue of glue. What am I?",
    answer: "envelope",
    aliases: ["an envelope", "envelopes"],
    hint: "Fold me shut around a letter and drop me in the post box.",
    explanation: "An envelope wraps a letter and carries it in the mail.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "classic-tomorrow",
    riddle:
      "I am always coming, yet I never actually arrive — because when I do, people call me today. What am I?",
    answer: "tomorrow",
    aliases: ["the future", "future"],
    hint: "The day right after today.",
    explanation: "Tomorrow is always one day away.",
    category: "Classic",
    difficulty: "medium",
  },
  {
    id: "classic-secret",
    riddle:
      "I am harder to keep the more people you tell me to, and once I leave your lips I cannot be taken back. What am I?",
    answer: "secret",
    aliases: ["a secret", "secrets"],
    hint: "Something you know but hide from everyone else.",
    explanation: "A secret is private information kept hidden.",
    category: "Classic",
    difficulty: "easy",
  },
  {
    id: "classic-hourglass",
    riddle:
      "I have two glass chambers and no mouth, yet sand runs through me like time slipping away. What am I?",
    answer: "hourglass",
    aliases: ["sand timer", "sandglass", "an hourglass", "hourglasses"],
    hint: "Flip me over and grains fall from top to bottom.",
    explanation: "An hourglass measures time as sand falls between two bulbs.",
    category: "Classic",
    difficulty: "medium",
  },
];

/* -------------------------------------------------------------------------- */
/* 2. Naija Alo & Street Wit (Nigeria)                                        */
/* -------------------------------------------------------------------------- */

const NAIJA_FOLKTALE_ITEMS: RiddleItem[] = [
  {
    id: "naija-egg",
    riddle:
      "I am a white house with no door and no window, yet everyone breaks into me before breakfast. What am I?",
    answer: "egg",
    aliases: ["eggs", "a fowl egg", "hen egg", "chicken egg", "boiled egg", "fried egg"],
    hint: "Crack my thin shell to see the yellow yolk inside.",
    explanation: "The classic Alo riddle — a white oval with no opening until cracked.",
    category: "Alo & Folktale",
    difficulty: "easy",
  },
  {
    id: "naija-matchstick",
    riddle:
      "A tiny soldier wearing a bright red cap stands in the corner; when you strike his foot, he lights up the whole room. What is it?",
    answer: "matchstick",
    aliases: ["match", "matches", "match stick", "matchsticks", "a match"],
    hint: "Wooden stick with a red tip that sparks when struck.",
    explanation: "A matchstick has a red head that sparks when struck.",
    category: "Alo & Folktale",
    difficulty: "easy",
  },
  {
    id: "naija-thunder",
    riddle:
      "The king's drum has no drummer, yet nobody can beat it — when it sounds, every window in the compound shivers. What is it?",
    answer: "thunder",
    aliases: ["thunderstorm", "thunderclap"],
    hint: "The loud boom that follows lightning in the rainy season.",
    explanation: "Thunder is the booming sound that follows lightning.",
    category: "Alo & Folktale",
    difficulty: "easy",
  },
  {
    id: "naija-coconut",
    riddle:
      "A hairy brown pot full of sweet water hangs up high on the tree; you need a strong cutlass to drink from it. What is it?",
    answer: "coconut",
    aliases: ["coconuts", "coco", "coconut fruit"],
    hint: "Hard brown shell with sweet water and white flesh inside.",
    explanation: "A coconut is a brown shell filled with sweet water and white meat.",
    category: "Alo & Folktale",
    difficulty: "easy",
  },
  {
    id: "naija-broom",
    riddle:
      "A mother holds one hundred children tied tightly together in one wrapper; they can only sweep the compound when they stick together. What is it?",
    answer: "broom",
    aliases: ["brooms", "sweeping broom", "broomstick"],
    hint: "Dried palm fronds tied in a bundle for sweeping the floor.",
    explanation: "A broom binds many strands together to sweep clean.",
    category: "Alo & Folktale",
    difficulty: "easy",
  },
  {
    id: "naija-pestle",
    riddle:
      "A tireless dancer stands on one leg and pounds all day long inside a wooden room, yet she never gets tired. What is it?",
    answer: "pestle",
    aliases: ["the pestle", "mortar and pestle", "pounding stick", "pestle stick"],
    hint: "The wooden worker that pounds yam inside a heavy bowl.",
    explanation: "A pestle pounds food inside a mortar with a steady rhythm.",
    category: "Alo & Folktale",
    difficulty: "medium",
  },
  {
    id: "naija-danfo",
    riddle:
      "A yellow-and-black painted bus screams 'Oshodi! Yaba! CMS!' down the highway, packed with passengers and conductors hanging out the door. What is it?",
    answer: "danfo",
    aliases: ["danfo bus", "yellow bus", "lagos danfo", "commercial bus"],
    hint: "Lagos's famous yellow-striped commuter van with a shouting conductor.",
    explanation: "A danfo is the iconic yellow-and-black minibus of Lagos.",
    category: "Lagos Life",
    difficulty: "easy",
  },
  {
    id: "naija-electricity",
    riddle:
      "It disappears without warning, and the moment it goes the whole street shouts 'Up NEPA!' and starts their generators. What is it?",
    answer: "electricity",
    aliases: ["light", "power", "nepa", "nepa light", "current", "electric power"],
    hint: "It runs your fan and bulbs when the grid is kind.",
    explanation: "NEPA was Nigeria's power company, so the name became slang for electricity.",
    category: "Lagos Life",
    difficulty: "medium",
  },
  {
    id: "naija-plantain",
    riddle:
      "I am a green banana's plump cousin that never tastes good raw — slice and fry me for a golden street snack. What am I?",
    answer: "plantain",
    aliases: ["plantains", "fried plantain", "dodo", "unripe plantain", "ripe plantain"],
    hint: "A starchy cousin of banana that turns sweet when fried golden.",
    explanation: "Plantain is a starchy relative of banana, eaten boiled or fried as dodo.",
    category: "Naija Kitchen",
    difficulty: "easy",
  },
  {
    id: "naija-garri",
    riddle:
      "I start as white cassava tubers, get grated, squeezed, and roasted — then I swell up in cold water into a bubbling street lunch. What am I?",
    answer: "garri",
    aliases: ["gari", "cassava flakes", "eba", "garri flakes"],
    hint: "White cassava granules mixed with cold water and sugar.",
    explanation: "Garri is roasted grated cassava eaten as a snack or turned into eba.",
    category: "Naija Kitchen",
    difficulty: "easy",
  },
  {
    id: "naija-generator",
    riddle:
      "I sit outside the compound and cough to life whenever the street goes dark, eating petrol and annoying the neighbours. What am I?",
    answer: "generator",
    aliases: ["generators", "gen", "plant", "i better pass my neighbour"],
    hint: "A noisy petrol engine that keeps the lights on during a power cut.",
    explanation: "A generator supplies backup power during outages.",
    category: "Lagos Life",
    difficulty: "easy",
  },
  {
    id: "naija-suya",
    riddle:
      "A smoky northern favourite: thin beef slices rubbed in yaji spice and grilled over glowing coals, sold wrapped in old newspaper at night. What is it?",
    answer: "suya",
    aliases: ["beef suya", "chicken suya", "tsire", "mai suya", "grilled beef skewers"],
    hint: "Spicy roasted meat skewers sold hot from the grill.",
    explanation: "Suya is spiced roasted meat sold by mai suya vendors.",
    category: "Naija Kitchen",
    difficulty: "easy",
  },
  {
    id: "naija-okra",
    riddle:
      "My green fingers are slimy when sliced, and when I drop into soup I make the whole pot stretchy and delicious. What am I?",
    answer: "okra",
    aliases: ["okro", "lady finger", "lady fingers", "gumbo"],
    hint: "A green vegetable that makes draw soup slippery and stretchy.",
    explanation: "Okra is a green pod that thickens soup and makes it draw.",
    category: "Naija Kitchen",
    difficulty: "easy",
  },
  {
    id: "naija-mosquito",
    riddle:
      "I am tiny with a needle for a mouth; I sing in your ear at midnight and leave itchy bumps where I land. What am I?",
    answer: "mosquito",
    aliases: ["mosquitoes", "mosquitos", "malaria insect", "mozzie"],
    hint: "A tiny buzzing insect that feeds on blood and spreads malaria.",
    explanation: "Mosquitoes bite and leave itchy bumps.",
    category: "Alo & Folktale",
    difficulty: "easy",
  },
  {
    id: "naija-lagos-traffic",
    riddle:
      "A giant metal snake with a thousand horns, crawling so slowly on the expressway that you can finish a whole novel inside it. What is it?",
    answer: "lagos traffic",
    aliases: ["traffic", "go slow", "traffic jam", "go-slow", "gridlock", "lagos gridlock"],
    hint: "The famous morning crawl on Third Mainland Bridge.",
    explanation: "Lagos traffic, locally called go slow, is legendary gridlock.",
    category: "Lagos Life",
    difficulty: "medium",
  },
  {
    id: "naija-palm-tree",
    riddle:
      "I have a tall slim trunk and a crown of feathery green leaves — wine, oil, broom, and shade all come from me. What am I?",
    answer: "palm tree",
    aliases: ["palm", "palm trees", "coconut tree", "oil palm", "palm wine tree"],
    hint: "Its fronds make brooms and its sap makes wine.",
    explanation: "The palm tree provides palm oil, palm wine, brooms, and shade.",
    category: "Alo & Folktale",
    difficulty: "easy",
  },
  {
    id: "naija-kolanut",
    riddle:
      "I look like a wrinkled pebble with two round cheeks inside; break me open for guests and elders at a ceremony. What am I?",
    answer: "kolanut",
    aliases: ["kola nut", "kola", "cola nut", "obi", "kola nuts", "kolanuts"],
    hint: "A bitter ceremonial seed shared to welcome visitors.",
    explanation: "Kolanuts are ceremonial seeds broken to welcome guests and mark ceremonies.",
    category: "Alo & Folktale",
    difficulty: "easy",
  },
  {
    id: "naija-rain",
    riddle:
      "I fall down in silver threads from the sky, drum on zinc roofs, and leave puddles for children to splash. What am I?",
    answer: "rain",
    aliases: ["rainfall", "rains", "downpour", "rain water", "rainwater"],
    hint: "Dark clouds send drops of water down from the sky.",
    explanation: "Rain is water vapour condensed into falling droplets.",
    category: "Nature",
    difficulty: "easy",
  },
  {
    id: "naija-moon",
    riddle:
      "I hang in the night sky with a changing shape, and my gentle glow lets village children play late. What am I?",
    answer: "moon",
    aliases: ["the moon", "full moon", "moons"],
    hint: "The bright round night light that follows the sun.",
    explanation: "The moon reflects sunlight at night and cycles through its phases.",
    category: "Nature",
    difficulty: "easy",
  },
  {
    id: "naija-tongue",
    riddle:
      "I live behind the fence of your teeth, never touch the roof of your mouth, and taste everything that passes. What am I?",
    answer: "tongue",
    aliases: ["my tongue", "tongues"],
    hint: "The pink muscle inside your mouth that helps you taste and speak.",
    explanation: "The tongue is a muscle in the mouth that tastes and helps form words.",
    category: "Body",
    difficulty: "easy",
  },
];

/* -------------------------------------------------------------------------- */
/* 3. Wordplay & Puns (Global)                                                */
/* -------------------------------------------------------------------------- */

const WORDPLAY_ITEMS: RiddleItem[] = [
  {
    id: "wp-letter-m",
    riddle:
      "What comes once in a minute, twice in a moment, but never in a thousand years?",
    answer: "letter m",
    aliases: ["m", "the letter m", "m letter", "letter em"],
    hint: "The thirteenth character of the alphabet.",
    explanation: "The letter M appears once in 'minute', twice in 'moment', and never in 'a thousand years'.",
    category: "Letter Play",
    difficulty: "medium",
  },
  {
    id: "wp-short",
    riddle: "What five-letter word becomes shorter when you add two letters to it?",
    answer: "short",
    aliases: ["shorter", "the word short"],
    hint: "Add two letters and this five-letter adjective means less long.",
    explanation: "'Short' plus 'er' becomes 'shorter'.",
    category: "Word Play",
    difficulty: "medium",
  },
  {
    id: "wp-ton",
    riddle:
      "I am a heavy unit of weight in three letters; add an E at the end and I turn into a sound. What word am I?",
    answer: "ton",
    aliases: ["tons", "the word ton"],
    hint: "A metric measure of weight equal to 1,000 kilograms.",
    explanation: "'Ton' is a weight unit; adding E gives 'tone', a musical sound.",
    category: "Word Play",
    difficulty: "medium",
  },
  {
    id: "wp-alphabet",
    riddle:
      "I contain all twenty-six letters, yet my own name has only eight. What am I?",
    answer: "alphabet",
    aliases: ["the alphabet", "alphabets"],
    hint: "A to Z packed inside one eight-letter word.",
    explanation: "'Alphabet' is an eight-letter word that names all twenty-six letters.",
    category: "Word Play",
    difficulty: "easy",
  },
  {
    id: "wp-dictionary",
    riddle:
      "I hold thousands of words in alphabetical order, yet I never say a single one of them myself. What am I?",
    answer: "dictionary",
    aliases: ["a dictionary", "dictionaries", "wordbook"],
    hint: "Flip through my pages to check spelling or meaning.",
    explanation: "A dictionary lists words, their spellings, and their meanings.",
    category: "Word Play",
    difficulty: "easy",
  },
  {
    id: "wp-wrong",
    riddle: "What word is always spelled incorrectly in every dictionary?",
    answer: "wrong",
    aliases: ["the word wrong", "wrongly"],
    hint: "The opposite of right, and the joke is in its spelling.",
    explanation: "The word 'wrong' is always spelled 'wrong'.",
    category: "Puns",
    difficulty: "easy",
  },
  {
    id: "wp-envelope",
    riddle: "What begins with E, ends with E, yet usually holds only one letter?",
    answer: "envelope",
    aliases: ["an envelope", "envelopes", "postal envelope"],
    hint: "Seal a message inside me and stick a postage stamp on me.",
    explanation: "An envelope begins and ends with E and holds a letter.",
    category: "Letter Play",
    difficulty: "easy",
  },
  {
    id: "wp-queue",
    riddle:
      "I am five letters long, but remove my last four and I sound exactly the same. What word am I?",
    answer: "queue",
    aliases: ["a queue", "queues", "the word queue"],
    hint: "A line of people waiting, and it sounds just like a single letter.",
    explanation: "Queue has five letters but sounds like the letter Q.",
    category: "Letter Play",
    difficulty: "medium",
  },
  {
    id: "wp-swims",
    riddle:
      "In capital letters I read the same whether right-way up or upside down — and I happen to describe splashing in a pool. What word am I?",
    answer: "swims",
    aliases: ["swim", "the word swims"],
    hint: "A word of splashing that stays identical when rotated 180 degrees in capitals.",
    explanation: "SWIMS reads as SWIMS when rotated 180 degrees.",
    category: "Letter Play",
    difficulty: "medium",
  },
  {
    id: "wp-darkness",
    riddle:
      "The more lights you switch off, the more of me fills the room — yet I weigh nothing at all. What am I?",
    answer: "darkness",
    aliases: ["dark", "the dark", "shadows"],
    hint: "What fills a room when every lamp is switched off.",
    explanation: "Darkness is simply the absence of light.",
    category: "Word Play",
    difficulty: "easy",
  },
  {
    id: "wp-secret",
    riddle: "What is yours only until you tell someone else?",
    answer: "secret",
    aliases: ["a secret", "secrets"],
    hint: "Something you tell only one person and ask them to keep quiet about.",
    explanation: "A secret shared stops being a secret.",
    category: "Word Play",
    difficulty: "easy",
  },
  {
    id: "wp-age",
    riddle: "What goes up by one every year, yet you never see it move?",
    answer: "age",
    aliases: ["your age", "ages", "birthday number"],
    hint: "The number of candles on your birthday cake.",
    explanation: "Your age increases by one each birthday.",
    category: "Word Play",
    difficulty: "easy",
  },
  {
    id: "wp-hole",
    riddle: "What gets bigger the more you take away from it?",
    answer: "hole",
    aliases: ["a hole", "holes", "pit"],
    hint: "Dig deeper and it only gets larger.",
    explanation: "Removing dirt from a hole makes the hole bigger.",
    category: "Word Play",
    difficulty: "easy",
  },
  {
    id: "wp-name",
    riddle: "What belongs to you, but everyone else uses it far more than you do?",
    answer: "name",
    aliases: ["your name", "names", "my name"],
    hint: "People call you by it every single day.",
    explanation: "Your name belongs to you but others say it most.",
    category: "Word Play",
    difficulty: "easy",
  },
  {
    id: "wp-memory",
    riddle:
      "I hold onto yesterday inside your head, yet I can vanish the moment you try too hard to find me. What am I?",
    answer: "memory",
    aliases: ["memories", "your memory", "remembrance"],
    hint: "The mental scrapbook of things you did and learned.",
    explanation: "Memory is the mind's storage of past experiences.",
    category: "Word Play",
    difficulty: "medium",
  },
  {
    id: "wp-bank",
    riddle:
      "I have branches everywhere but no leaves, and a river runs past me while I keep everyone's money safe. What am I?",
    answer: "bank",
    aliases: ["a bank", "banks", "commercial bank"],
    hint: "You visit me to deposit cash or withdraw savings.",
    explanation: "A bank has branches, keeps money safe, and often sits by rivers.",
    category: "Word Play",
    difficulty: "medium",
  },
  {
    id: "wp-cold",
    riddle:
      "You can catch me but never throw me, and you usually catch me from a sneezing friend. What am I?",
    answer: "cold",
    aliases: ["a cold", "common cold", "the cold", "flu"],
    hint: "The sniffly bug that makes you sneeze and stay in bed.",
    explanation: "You 'catch a cold' rather than throw it.",
    category: "Puns",
    difficulty: "easy",
  },
  {
    id: "wp-joke",
    riddle:
      "I have a setup and a punchline, but I never fight — yet I can still knock you down laughing. What am I?",
    answer: "joke",
    aliases: ["a joke", "jokes", "funny joke"],
    hint: "People laugh after the punchline is delivered.",
    explanation: "A joke is a funny story built around a punchline.",
    category: "Puns",
    difficulty: "easy",
  },
  {
    id: "wp-coin",
    riddle:
      "I am a small metal disc with two sides — one called heads, the other tails — and people toss me to decide a bet. What am I?",
    answer: "coin",
    aliases: ["a coin", "coins", "penny"],
    hint: "Flip me in the air and call heads or tails.",
    explanation: "A coin has heads and tails and settles bets.",
    category: "Word Play",
    difficulty: "easy",
  },
  {
    id: "wp-racecar",
    riddle:
      "What word spells the exact same thing forwards and backwards, and zooms around a track?",
    answer: "racecar",
    aliases: ["race car", "racecars", "race cars"],
    hint: "A fast vehicle whose spelling is a perfect palindrome.",
    explanation: "Racecar is a palindrome — the same forwards and backwards.",
    category: "Letter Play",
    difficulty: "easy",
  },
];

/* -------------------------------------------------------------------------- */
/* 4. Jester's Trick & Lateral (Global)                                       */
/* -------------------------------------------------------------------------- */

const LATERAL_ITEMS: RiddleItem[] = [
  {
    id: "lat-coffin",
    riddle:
      "A carpenter builds me with great care, people weep when they see me, yet I am bought for someone who will never complain inside. What am I?",
    answer: "coffin",
    aliases: ["casket", "a coffin", "coffins"],
    hint: "A wooden box lowered into the ground at a funeral.",
    explanation: "A coffin is built for the deceased, never used by the buyer.",
    category: "Trick",
    difficulty: "medium",
  },
  {
    id: "lat-barber",
    riddle:
      "I cut and trim every head in town except for one: my own — someone else handles mine. Who am I?",
    answer: "barber",
    aliases: ["a barber", "hairdresser", "hairstylist", "the barber"],
    hint: "The person who wields scissors behind a spinning pole.",
    explanation: "Every barber needs another barber to cut their own hair.",
    category: "Lateral",
    difficulty: "easy",
  },
  {
    id: "lat-friday",
    riddle:
      "A cowboy rode into town on Friday, stayed three nights, and left on Friday. How is that possible?",
    answer: "friday",
    aliases: [
      "his horse friday",
      "friday is the horse",
      "friday was the horse",
      "the horse",
      "horse named friday",
      "horse",
    ],
    hint: "It was the name of his trusty steed, not the day of the week.",
    explanation: "Friday was the cowboy's horse.",
    category: "Trick",
    difficulty: "medium",
  },
  {
    id: "lat-months",
    riddle: "How many months of the year have 28 days?",
    answer: "all of them",
    aliases: [
      "all 12 months",
      "all twelve months",
      "all of them",
      "every month",
      "each month",
      "12",
      "twelve",
      "all 12",
    ],
    hint: "Think about the calendar — even February is not the only page with a 28th day.",
    explanation: "Every month has at least 28 days; February is just the only one that ends there.",
    category: "Trick",
    difficulty: "medium",
  },
  {
    id: "lat-cards",
    riddle:
      "I have fifty-two followers, four masters, and plenty of tricks up my sleeve — yet I ride only in your pocket. What am I?",
    answer: "deck of cards",
    aliases: ["cards", "a deck of cards", "playing cards", "card deck", "deck", "pack of cards"],
    hint: "Fifty-two playing pieces split into four suits.",
    explanation: "A standard deck holds 52 cards across four suits.",
    category: "Lateral",
    difficulty: "easy",
  },
  {
    id: "lat-chessboard",
    riddle:
      "I have sixty-four squares in black and white and armies line up on my edges, yet I have no walls. What am I?",
    answer: "chessboard",
    aliases: ["chess board", "chessboards", "checkerboard", "chess set board", "board"],
    hint: "Checkered battle square where knights and rooks play.",
    explanation: "A chessboard has 64 alternating dark and light squares.",
    category: "Lateral",
    difficulty: "easy",
  },
  {
    id: "lat-photograph",
    riddle:
      "I catch people and hold them still forever, yet I never lay a hand on anyone. What am I?",
    answer: "photograph",
    aliases: ["photo", "picture", "camera photo", "snapshot", "photos", "pictures"],
    hint: "A printed memory snapped by a camera in a flash.",
    explanation: "A photograph captures a moment forever.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-rainbow",
    riddle:
      "You can see me only after the storm, I touch the ground at both ends, but I never let you find my treasure. What am I?",
    answer: "rainbow",
    aliases: ["rainbows", "a rainbow", "arch of colours", "arch of colors"],
    hint: "Seven colours arching through the sky after a storm.",
    explanation: "A rainbow is sunlight bent through raindrops into a coloured arc.",
    category: "Nature",
    difficulty: "easy",
  },
  {
    id: "lat-match",
    riddle:
      "I have a head but no brain, a body but no bones; strike me on the box and I burst into flame. What am I?",
    answer: "match",
    aliases: ["matchstick", "a match", "matches", "match stick"],
    hint: "Tiny wooden stick with a red tip in a small box.",
    explanation: "A match has a striking tip that ignites with friction.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-umbrella",
    riddle:
      "The more it pours, the more useful I become — yet I only go out when it rains, and I'm left in the corner when the sun returns. What am I?",
    answer: "umbrella",
    aliases: ["umbrellas", "an umbrella", "parasol", "rain umbrella"],
    hint: "Hold me open over your head to stay dry in a downpour.",
    explanation: "An umbrella keeps you dry in the rain.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-stairs",
    riddle:
      "I go up and down all day without ever moving an inch, and I have steps but no feet. What am I?",
    answer: "stairs",
    aliases: ["staircase", "stairway", "steps", "a staircase", "stair"],
    hint: "Climb me from floor to floor in a building.",
    explanation: "Stairs connect floors and are climbed rather than moving.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-comb",
    riddle:
      "I have dozens of teeth but never eat a bite, and every morning I glide through your hair. What am I?",
    answer: "comb",
    aliases: ["a comb", "combs", "hair comb"],
    hint: "Many narrow teeth in a row for detangling your hair.",
    explanation: "A comb straightens hair with rows of narrow teeth.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-needle",
    riddle:
      "I am tiny, sharp, and have a single eye, yet I cannot see a thing — I only chase thread through cloth. What am I?",
    answer: "needle",
    aliases: ["a needle", "needles", "sewing needle"],
    hint: "The sharp tool with an eye for thread in a sewing kit.",
    explanation: "A needle has an eye that holds thread, not light.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-onion",
    riddle:
      "I have layers like a book, yet no pages; cut me open and I make the whole kitchen cry. What am I?",
    answer: "onion",
    aliases: ["an onion", "onions", "red onion", "bulb onion"],
    hint: "A rounded vegetable with papery skin that brings tears when sliced.",
    explanation: "Slicing onions releases a gas that stings the eyes.",
    category: "Kitchen",
    difficulty: "easy",
  },
  {
    id: "lat-glove",
    riddle:
      "I have four fingers and a thumb, but no bones, no blood, and no pulse — and I only work when someone slips inside me. What am I?",
    answer: "glove",
    aliases: ["a glove", "gloves", "mitten", "pair of gloves"],
    hint: "Wear me on your palm to keep cozy on cold mornings.",
    explanation: "A glove has fingers and a thumb but only comes alive when worn.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-stamp",
    riddle:
      "I have teeth on my edges but never bite, and I stick to letters after a lick. What am I?",
    answer: "stamp",
    aliases: ["postage stamp", "stamps", "a stamp", "postage stamps"],
    hint: "A small perforated sticker that pays for your mail.",
    explanation: "A postage stamp has perforated edges and sticks once licked.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-library",
    riddle:
      "I have thousands of voices locked in silence, floors full of shelves, and all the knowledge in the world — yet you must be quiet inside me. What am I?",
    answer: "library",
    aliases: ["a library", "libraries", "public library", "reading room"],
    hint: "Borrow a novel here and return it in two weeks.",
    explanation: "A library stores books for borrowing and quiet reading.",
    category: "Lateral",
    difficulty: "easy",
  },
  {
    id: "lat-hand",
    riddle:
      "I have five fingers and a thumb, a palm but no face, and I can wave, clap, and write — all without a mind of my own. What am I?",
    answer: "hand",
    aliases: ["a hand", "hands", "your hand", "my hand"],
    hint: "The body part at the end of your arm with five digits.",
    explanation: "A hand has five digits and can wave, clap, and write.",
    category: "Body",
    difficulty: "easy",
  },
  {
    id: "lat-sponge",
    riddle:
      "I am full of holes yet I hold water; squeeze me and I dry up until the next bath. What am I?",
    answer: "sponge",
    aliases: ["a sponge", "sponges", "bath sponge"],
    hint: "Bubbly yellow square that soaks up soapy water in the tub.",
    explanation: "A sponge is porous, holding liquid until squeezed.",
    category: "Everyday",
    difficulty: "easy",
  },
  {
    id: "lat-anchor",
    riddle:
      "I have a heavy fluke and one curved arm, and I bite into the seabed so the ship stays put. What am I?",
    answer: "anchor",
    aliases: ["an anchor", "anchors", "ship anchor", "boat anchor"],
    hint: "Heavy iron hook dropped overboard to hold a vessel still.",
    explanation: "An anchor grips the seabed to keep a ship from drifting.",
    category: "Lateral",
    difficulty: "easy",
  },
];

/* -------------------------------------------------------------------------- */
/* 5. Everyday Objects (Global)                                               */
/* -------------------------------------------------------------------------- */

const EVERYDAY_ITEMS: RiddleItem[] = [
  {
    id: "everyday-toothbrush",
    riddle:
      "I have a small head full of bristles and a long handle, and I work twice a day with a dollop of mint paste. What am I?",
    answer: "toothbrush",
    aliases: ["tooth brush", "toothbrushes", "a toothbrush"],
    hint: "Scrub your pearly whites with me every morning and night.",
    explanation: "A toothbrush cleans teeth with bristles and toothpaste.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-zipper",
    riddle:
      "I have two rows of tiny interlocking teeth and one metal pull-tab; I close your jacket with a single zip. What am I?",
    answer: "zipper",
    aliases: ["zip", "a zipper", "zippers", "zip fastener"],
    hint: "Pull the little metal tab to join two rows of jacket teeth.",
    explanation: "A zipper fastens clothes with interlocking teeth.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-scissors",
    riddle:
      "I have two sharp blades for legs and a pair of rings for ears — I walk along paper and leave a neat cut behind. What am I?",
    answer: "scissors",
    aliases: ["pair of scissors", "scissor", "shears", "a pair of scissors"],
    hint: "Put your fingers through my handles to snip wrapping paper.",
    explanation: "Scissors cut paper using two pivoting blades.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-shoe",
    riddle:
      "I have a tongue but never speak, laces but never tie myself, and a sole without a soul. What am I?",
    answer: "shoe",
    aliases: ["a shoe", "shoes", "sneaker", "sneakers", "trainers"],
    hint: "You put me on your foot before heading outside.",
    explanation: "A shoe has a tongue, laces, and a sole for your foot.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-book",
    riddle:
      "I have a spine but no bones, pages but no wings, and I can take you on an adventure without moving an inch. What am I?",
    answer: "book",
    aliases: ["a book", "books", "novel", "paperback"],
    hint: "Flip through my chapters to read a story.",
    explanation: "A book carries stories across pages bound at the spine.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-teapot",
    riddle: "What starts with T, ends with T, and has T inside it?",
    answer: "teapot",
    aliases: ["tea pot", "teapots", "a teapot"],
    hint: "Pour hot water over leaves in me and watch me spout.",
    explanation: "Teapot starts with T, ends with T, and has T inside.",
    category: "Kitchen",
    difficulty: "medium",
  },
  {
    id: "everyday-compass",
    riddle:
      "I have a magnetic needle that always points north, yet I never take a single step myself — hikers follow me when lost. What am I?",
    answer: "compass",
    aliases: ["a compass", "compasses", "magnetic compass", "direction compass"],
    hint: "My wavering needle settles on N to guide you out of the woods.",
    explanation: "A compass needle aligns with Earth's magnetic field to point north.",
    category: "Travel",
    difficulty: "medium",
  },
  {
    id: "everyday-kite",
    riddle:
      "I fly high on the wind at the end of a long string, held by a child running across the beach. What am I?",
    answer: "kite",
    aliases: ["a kite", "kites", "paper kite"],
    hint: "A diamond of paper that dances in the breeze while you hold its string.",
    explanation: "A kite is tethered by a string and lifted by wind.",
    category: "Play",
    difficulty: "easy",
  },
  {
    id: "everyday-balloon",
    riddle:
      "I am round and light and full of air; prick me with a pin and I go BANG! What am I?",
    answer: "balloon",
    aliases: ["a balloon", "balloons", "party balloon"],
    hint: "Blow me up for a birthday party and try not to pop me.",
    explanation: "A balloon is an air-filled rubber bag.",
    category: "Play",
    difficulty: "easy",
  },
  {
    id: "everyday-key",
    riddle:
      "I am small and metal with jagged teeth, and I live to open one special lock — turn me and the door swings wide. What am I?",
    answer: "key",
    aliases: ["a key", "keys", "door key", "house key"],
    hint: "Fit me into a lock and twist to enter your home.",
    explanation: "A key turns a lock to open it.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-window",
    riddle:
      "I am a pane of glass that lets the sun in but keeps the rain out; open me for fresh air on a warm night. What am I?",
    answer: "window",
    aliases: ["a window", "windows", "glass window"],
    hint: "Look through me to see the street outside your room.",
    explanation: "A window lets light in and air through when opened.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-calendar",
    riddle:
      "I have twelve pages of dates and a new picture every month, and I hang on the wall reminding you of birthdays. What am I?",
    answer: "calendar",
    aliases: ["a calendar", "calendars", "wall calendar", "almanac"],
    hint: "Cross off each passing day until the holidays arrive.",
    explanation: "A calendar displays the days and months of the year.",
    category: "Home",
    difficulty: "medium",
  },
  {
    id: "everyday-soap",
    riddle:
      "I slip out of your hands in the bath, smell fresh, and shrink every time I wash away dirt and bubbles. What am I?",
    answer: "soap",
    aliases: ["a bar of soap", "soap bar", "body soap", "bath soap"],
    hint: "Lather me with water to wash your hands and make bubbles.",
    explanation: "Soap washes away dirt and shrinks as it is used.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-pencil",
    riddle:
      "I have a wooden body, a graphite heart, and an eraser hat — write a mistake and flip me around to fix it. What am I?",
    answer: "pencil",
    aliases: ["a pencil", "pencils", "lead pencil", "graphite pencil"],
    hint: "Sharpen me and scribble notes before an exam.",
    explanation: "A pencil writes with graphite and has an eraser on top.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-pillow",
    riddle:
      "I am soft and fluffy and hold your head all night long, yet I never sleep a wink. What am I?",
    answer: "pillow",
    aliases: ["a pillow", "pillows", "bed pillow", "cushion"],
    hint: "Fluff me up and lay your head on me in bed.",
    explanation: "A pillow supports your head while you sleep.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-bell",
    riddle:
      "I have a round metal mouth and a small clapper tongue; shake me and my voice rings out across the room or schoolyard. What am I?",
    answer: "bell",
    aliases: ["a bell", "bells", "school bell", "ring bell"],
    hint: "Strike me at the start of class and hear the ding-dong.",
    explanation: "A bell rings when its clapper strikes the metal.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-fridge",
    riddle:
      "I live in the kitchen and keep milk, eggs, and leftovers fresh and frosty with my humming heart. What am I?",
    answer: "fridge",
    aliases: ["refrigerator", "a fridge", "fridges", "fridge freezer", "icebox"],
    hint: "Open my cold door whenever you need a chilled drink.",
    explanation: "A fridge keeps food cold and fresh.",
    category: "Kitchen",
    difficulty: "medium",
  },
  {
    id: "everyday-chair",
    riddle:
      "I have four legs, a seat, and a back, yet I never walk and never complain when you sit on me. What am I?",
    answer: "chair",
    aliases: ["a chair", "chairs", "dining chair", "seat"],
    hint: "Pull me up to the dining table and take a load off your feet.",
    explanation: "A chair has legs, a seat, and a back for sitting.",
    category: "Home",
    difficulty: "easy",
  },
  {
    id: "everyday-fork",
    riddle:
      "I have four tiny prongs and a handle, and I pick up your spaghetti and yam without any fingers. What am I?",
    answer: "fork",
    aliases: ["a fork", "forks", "dinner fork", "table fork"],
    hint: "The four-pronged utensil that sits beside your knife and spoon.",
    explanation: "A fork spears food with its prongs.",
    category: "Kitchen",
    difficulty: "easy",
  },
  {
    id: "everyday-watch",
    riddle:
      "I have a round face and two straps for arms, and I tell you the time while sitting on your wrist. What am I?",
    answer: "watch",
    aliases: ["a watch", "wristwatch", "wrist watch", "watches"],
    hint: "Strapping me on your wrist keeps the hour close at hand.",
    explanation: "A wristwatch tells the time on your wrist.",
    category: "Home",
    difficulty: "medium",
  },
];

/* -------------------------------------------------------------------------- */
/* 6. Naija Brainbusters (Nigeria)                                            */
/* -------------------------------------------------------------------------- */

const NAIJA_BRAINBUSTERS_ITEMS: RiddleItem[] = [
  {
    id: "nbb-zobo",
    riddle:
      "I am a deep red drink brewed from dried hibiscus petals, spiced with ginger and pineapple, poured at every Owambe party. What am I?",
    answer: "zobo",
    aliases: ["zobo drink", "hibiscus drink", "sobo"],
    hint: "A chilled crimson drink brewed from hibiscus flowers.",
    explanation: "Zobo is a tart red Nigerian drink made from hibiscus petals.",
    category: "Owambe & Food",
    difficulty: "medium",
  },
  {
    id: "nbb-moi-moi",
    riddle:
      "I am steamed from peeled beans, wrapped in leaves, and often eaten with pap or bread for breakfast. What am I?",
    answer: "moi moi",
    aliases: ["moimoi", "moi-moi", "moyin moyin", "bean pudding", "beans pudding"],
    hint: "A savoury steamed wrap of blended peeled beans, often paired with pap.",
    explanation: "Moi moi is a steamed bean pudding wrapped in leaves.",
    category: "Owambe & Food",
    difficulty: "medium",
  },
  {
    id: "nbb-akara",
    riddle:
      "I am made from peeled beans whipped into a fluffy batter, scooped with a spoon and deep-fried golden brown. What am I?",
    answer: "akara",
    aliases: ["akara balls", "bean cake", "bean fritters", "kosai", "akara ball"],
    hint: "A deep-fried golden ball of whipped peeled beans, often eaten with pap or bread.",
    explanation: "Akara is a fried bean fritter popular across West Africa.",
    category: "Owambe & Food",
    difficulty: "hard",
  },
  {
    id: "nbb-owambe",
    riddle:
      "I am a lavish Nigerian party where aso-ebi cloths match, jollof flows, and money is sprayed on dancing guests. What am I?",
    answer: "owambe",
    aliases: ["owambe party", "nigerian party", "aso ebi party"],
    hint: "A glamorous all-night celebration with matching lace outfits and money spraying.",
    explanation: "Owambe is a grand Nigerian celebration with food, music, and spraying.",
    category: "Culture",
    difficulty: "medium",
  },
  {
    id: "nbb-aso-ebi",
    riddle:
      "What is the matching fabric worn by family and friends at a Nigerian party to show they belong to the same celebration?",
    answer: "aso ebi",
    aliases: ["asoebi", "aso-ebi", "matched lace", "party uniform"],
    hint: "The coordinating lace or Ankara outfits worn by guests to honour a host.",
    explanation: "Aso ebi is the matching outfit worn by guests of a Nigerian celebration.",
    category: "Culture",
    difficulty: "medium",
  },
  {
    id: "nbb-gele",
    riddle:
      "I am the stiff, beautifully tied head-tie that crowns a Yoruba woman's lace outfit at a ceremony. What am I?",
    answer: "gele",
    aliases: ["head tie", "headtie", "head wrap", "gele headtie", "headgear"],
    hint: "The sculpted fabric crown tied on a woman's hair for special occasions.",
    explanation: "Gele is an elaborate head-tie worn with lace outfits.",
    category: "Culture",
    difficulty: "hard",
  },
  {
    id: "nbb-bukka",
    riddle:
      "I am a small roadside eatery where you grab a plastic chair, a plate of rice and amala, and eat under a wooden shed. What is it?",
    answer: "bukka",
    aliases: ["buka", "buka joint", "roadside eatery", "mama put", "local restaurant", "canteen"],
    hint: "A humble open-air spot serving amala, eba, and pepper soup under a wooden shed.",
    explanation: "A bukka is a humble Nigerian roadside food joint.",
    category: "Lagos Life",
    difficulty: "medium",
  },
  {
    id: "nbb-keke-napep",
    riddle:
      "I am a noisy three-wheeled tricycle that weaves through potholes and tight Lagos streets with a yellow body and striped canopy. What am I?",
    answer: "keke napep",
    aliases: ["keke", "tricycle", "auto rickshaw", "keke napep tricycle", "maruwa"],
    hint: "A three-wheeled yellow street ride that beats the hold-up in tight lanes.",
    explanation: "Keke napep is a three-wheeled tricycle taxi common in Nigerian cities.",
    category: "Lagos Life",
    difficulty: "medium",
  },
  {
    id: "nbb-okada",
    riddle:
      "I am a motorbike taxi that swoops between cars with a passenger clinging on — famously banned on major expressways but still seen on side streets. What am I?",
    answer: "okada",
    aliases: ["motorcycle taxi", "bike taxi", "okada rider bike", "motorcycle"],
    hint: "A two-wheeled commercial ride that darts through traffic for a quick fare.",
    explanation: "Okada is a commercial motorcycle taxi in Nigeria.",
    category: "Lagos Life",
    difficulty: "medium",
  },
  {
    id: "nbb-abeg",
    riddle:
      "I am a two-syllable Nigerian plea that can mean 'please', 'sorry', or 'move out of my way' depending on how loudly I am said. What am I?",
    answer: "abeg",
    aliases: ["beg", "abeg o", "biko"],
    hint: "A very Nigerian way to say 'please' when you really want a favour.",
    explanation: "Abeg is Nigerian pidgin for 'please' or 'I beg'.",
    category: "Naija Slang",
    difficulty: "easy",
  },
  {
    id: "nbb-wahala",
    riddle:
      "I am the three-syllable pidgin word for trouble and drama, often shouted when plans scatter. What am I?",
    answer: "wahala",
    aliases: ["wahala dey", "wahalla", "whaala"],
    hint: "The pidgin word for trouble and drama that every Lagosian knows.",
    explanation: "Wahala means trouble or drama in Nigerian pidgin.",
    category: "Naija Slang",
    difficulty: "medium",
  },
  {
    id: "nbb-jollof",
    riddle:
      "I am the star of every Nigerian party: long-grain rice cooked in a rich tomato and pepper sauce, and my smoky bottom pot is fiercely debated against Ghana's. What am I?",
    answer: "jollof",
    aliases: ["jollof rice", "smoky jollof", "party jollof", "nigerian jollof"],
    hint: "The beloved orange-red party rice served with fried chicken and dodo.",
    explanation: "Jollof rice is West Africa's famous tomato-and-pepper one-pot rice.",
    category: "Owambe & Food",
    difficulty: "medium",
  },
  {
    id: "nbb-egusi",
    riddle:
      "I am a thick soup made from ground melon seeds, eaten with pounded yam or eba and bubbling with ugu leaves and assorted meat. What am I?",
    answer: "egusi",
    aliases: ["egusi soup", "melon seed soup", "agusi"],
    hint: "A rich soup of ground melon seeds served with swallow.",
    explanation: "Egusi soup is made from ground melon seeds and leafy greens.",
    category: "Owambe & Food",
    difficulty: "hard",
  },
  {
    id: "nbb-ajala",
    riddle:
      "I am a famous Nigerian travel movie where a young man journeys around the world on a shoestring, and my title also describes someone who roams far and wide. What am I?",
    answer: "ajala",
    aliases: ["ajala the traveler", "ajala movie", "ajala travel"],
    hint: "A 1980s Nollywood road-trip classic about a restless traveller.",
    explanation: "Ajala the Traveller is a classic Nigerian film and a byword for wanderlust.",
    category: "Afro Pop Culture",
    difficulty: "hard",
  },
  {
    id: "nbb-super-eagles",
    riddle:
      "I am the Nigeria national football team named after the mighty bird on our crest, and when I soar the whole country paints itself green and white. What am I?",
    answer: "super eagles",
    aliases: ["super eagle", "eagles", "nigerian football team", "super eagles fc", "the super eagles"],
    hint: "Nigeria's national football squad that wears green and white at the World Cup.",
    explanation: "The Super Eagles are Nigeria's men's national football team.",
    category: "Naija Pride",
    difficulty: "medium",
  },
  {
    id: "nbb-nollywood",
    riddle:
      "I am the booming film industry born in Lagos and named with an N, famous for releasing thousands of movies a year and dramatic part-two endings. What am I?",
    answer: "nollywood",
    aliases: ["nollywood movies", "nigerian film industry", "naija film industry"],
    hint: "Nigeria's giant movie industry, one of the world's biggest by output.",
    explanation: "Nollywood is Nigeria's prolific film industry.",
    category: "Afro Pop Culture",
    difficulty: "medium",
  },
  {
    id: "nbb-afrobeats",
    riddle:
      "I am the pulsing Afro-pop sound that flew from Lagos to global charts, and I make every wedding guest move their shoulders. What am I?",
    answer: "afrobeats",
    aliases: ["afro beats", "afro-pop", "afro pop", "naija beats"],
    hint: "The modern West African pop sound exported from Lagos to global stages.",
    explanation: "Afrobeats is the modern West African pop genre that went global.",
    category: "Afro Pop Culture",
    difficulty: "medium",
  },
  {
    id: "nbb-third-mainland-bridge",
    riddle:
      "I stretch across the lagoon for over ten kilometres, linking Lagos Island to the mainland while cars crawl across me every morning. What am I?",
    answer: "third mainland bridge",
    aliases: ["third mainland", "3rd mainland bridge", "mainland bridge", "lagoon bridge", "the bridge"],
    hint: "Lagos's longest span, where morning traffic crawls over the water.",
    explanation: "Third Mainland Bridge is Lagos's longest bridge across the lagoon.",
    category: "Lagos Life",
    difficulty: "hard",
  },
];

/* -------------------------------------------------------------------------- */
/* Exported built-in packs                                                    */
/* -------------------------------------------------------------------------- */

export const RIDDLES_BUILTIN_PACKS: ContentPackFull<RiddleItem>[] = [
  defineRiddlePack(
    {
      id: "riddles-classic-global",
      title: "Classic Brainteasers",
      description:
        "22 timeless riddles about shadows, echoes, maps, and everyday mysteries — perfect for any crowd.",
      category: "Global",
    },
    CLASSIC_ITEMS,
  ),
  defineRiddlePack(
    {
      id: "riddles-naija-folktale",
      title: "Naija Alo & Street Wit",
      description:
        "20 authentic Nigerian Alo, folktale classics, and Lagos street wit — from egg and thunder to danfo and suya.",
      category: "Nigeria",
    },
    NAIJA_FOLKTALE_ITEMS,
  ),
  defineRiddlePack(
    {
      id: "riddles-wordplay-puns",
      title: "Wordplay & Puns",
      description:
        "20 sly letter and word riddles where the English language itself is the punchline.",
      category: "Global",
    },
    WORDPLAY_ITEMS,
  ),
  defineRiddlePack(
    {
      id: "riddles-lateral-trick",
      title: "Jester's Trick & Lateral",
      description:
        "20 mischievous misdirection and lateral-thinking riddles that reward reading twice.",
      category: "Global",
    },
    LATERAL_ITEMS,
  ),
  defineRiddlePack(
    {
      id: "riddles-everyday-objects",
      title: "Everyday Objects",
      description:
        "20 snappy, fast-fire object riddles built for Free-for-All speed rounds.",
      category: "Global",
    },
    EVERYDAY_ITEMS,
  ),
  defineRiddlePack(
    {
      id: "riddles-naija-brainbusters",
      title: "Naija Brainbusters",
      description:
        "18 clever medium-to-hard Naija culture and Afro-modern brainteasers for true riddle champions.",
      category: "Nigeria",
    },
    NAIJA_BRAINBUSTERS_ITEMS,
  ),
];
