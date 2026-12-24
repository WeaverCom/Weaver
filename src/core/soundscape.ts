/**
 * Sound for the table: scenes a GM mixes from background sounds and music. Each sound in a scene has an
 * amount (how many people talk, how often thunder rolls) and a volume. This file is the data and the
 * arithmetic; src/ui/sound/engine.ts plays it.
 *
 * To add a sound: put its recording in src/assets/sounds (mono MP3), add it to SOUNDS and to CREDITS, and to
 * THIRD_PARTY_NOTICES.md, which says what we accept: CC0, public domain or CC BY, and only when the person who made
 * the recording (or the public body it belongs to) says so. Not when someone else passes it on.
 */
import { z } from "zod";
import { msg } from "../i18n";
import { defineFormat, NEWER, upgrade } from "./versions";

/** How much of a sound there is, from the least to the most. */
export type Amount = 1 | 2 | 3 | 4;
export const AMOUNTS: Amount[] = [1, 2, 3, 4];

export interface SoundDef {
  name: string;
  group: "people" | "food" | "town" | "crafts" | "road" | "sea" | "battle" | "farm" | "wild" | "weather" | "nature" | "rooms" | "dungeon" | "magic" | "monsters";
  /**
   * bed: goes on without a break, several takes over each other (more of them the higher the amount).
   * event: comes now and then, at random (more often the higher the amount).
   * loop: a rhythm that repeats exactly, so it has no amount.
   */
  kind: "bed" | "event" | "loop";
  /** Files in src/assets/sounds, without extension; an event picks one at random each time. */
  files: string[];
  /** Events: seconds between two, on average, for each amount. */
  every?: [number, number, number, number];
  /** What the four amounts are called; by kind when unset. */
  words?: "people";
}

export const SOUNDS: Record<string, SoundDef> = {
  // People
  pub: { name: msg("Tavern guests"), group: "people", kind: "bed", files: ["pub"], words: "people" },
  crowd: { name: msg("Crowd in the street"), group: "people", kind: "bed", files: ["crowd"], words: "people" },
  stalls: { name: msg("Market stalls"), group: "people", kind: "bed", files: ["stalls"], words: "people" },
  hall: { name: msg("Steps in a great hall"), group: "people", kind: "bed", files: ["hall"], words: "people" },
  laugh: { name: msg("Laughter"), group: "people", kind: "event", files: ["laugh-1", "laugh-2", "laugh-3", "laugh-4"], every: [40, 18, 8, 3] },
  applause: { name: msg("Applause"), group: "people", kind: "event", files: ["applause"], every: [120, 60, 30, 14] },
  cheer: { name: msg("Cheering"), group: "people", kind: "event", files: ["cheer-1", "cheer-2", "cheer-3"], every: [60, 30, 14, 6] },
  cough: { name: msg("Coughing"), group: "people", kind: "event", files: ["cough-1", "cough-2", "cough-3"], every: [40, 18, 8, 3] },
  snore: { name: msg("Snoring"), group: "people", kind: "event", files: ["snore-1", "snore-2", "snore-3"], every: [20, 10, 6, 4] },
  // Food and drink
  dishes: { name: msg("Plates and cutlery"), group: "food", kind: "event", files: ["dishes-1", "dishes-2", "dishes-3"], every: [20, 9, 4, 1.5] },
  clearing: { name: msg("Clearing the table"), group: "food", kind: "bed", files: ["clearing"] },
  pour: { name: msg("Pouring drinks"), group: "food", kind: "event", files: ["pour"], every: [60, 30, 14, 6] },
  cauldron: { name: msg("Bubbling cauldron"), group: "food", kind: "bed", files: ["cauldron"] },
  chopping: { name: msg("Chopping vegetables"), group: "food", kind: "bed", files: ["chopping"] },
  frying: { name: msg("Frying pan"), group: "food", kind: "bed", files: ["frying"] },
  grinder: { name: msg("Grinding spices"), group: "food", kind: "bed", files: ["grinder"] },
  nuts: { name: msg("Cracking nuts"), group: "food", kind: "bed", files: ["nuts"] },
  eating: { name: msg("Noisy eaters"), group: "food", kind: "event", files: ["eating-1", "eating-2", "eating-3"], every: [20, 10, 5, 2] },
  burp: { name: msg("Burps"), group: "food", kind: "event", files: ["burp"], every: [120, 60, 30, 12] },
  // Town
  bells: { name: msg("Church bells"), group: "town", kind: "bed", files: ["bells"] },
  handbell: { name: msg("Hand bell"), group: "town", kind: "event", files: ["handbell"], every: [90, 45, 22, 12] },
  fountain: { name: msg("Fountain"), group: "town", kind: "bed", files: ["fountain"] },
  coins: { name: msg("Coins"), group: "town", kind: "event", files: ["coins-1", "coins-2", "coins-3", "coins-4"], every: [40, 18, 8, 3] },
  // Crafts
  smith: { name: msg("Blacksmith"), group: "crafts", kind: "event", files: ["smith"], every: [12, 5, 2, 0.9] },
  twosmiths: { name: msg("Two smiths at work"), group: "crafts", kind: "bed", files: ["twosmiths"] },
  bellows: { name: msg("Bellows"), group: "crafts", kind: "bed", files: ["bellows"] },
  shovel: { name: msg("Shovelling coal"), group: "crafts", kind: "bed", files: ["shovel"] },
  grindstone: { name: msg("Grindstone"), group: "crafts", kind: "bed", files: ["grindstone"] },
  saw: { name: msg("Sawing wood"), group: "crafts", kind: "bed", files: ["saw"] },
  loom: { name: msg("Loom"), group: "crafts", kind: "bed", files: ["loom"] },
  millstones: { name: msg("Millstones"), group: "crafts", kind: "bed", files: ["millstones"] },
  waterwheel: { name: msg("Water wheel"), group: "crafts", kind: "bed", files: ["waterwheel"] },
  // On the road
  horse: { name: msg("Horses passing"), group: "road", kind: "event", files: ["horse"], every: [60, 30, 14, 6] },
  neigh: { name: msg("Horses neighing"), group: "road", kind: "event", files: ["neigh"], every: [60, 30, 14, 6] },
  leaves: { name: msg("Steps in dry leaves"), group: "road", kind: "bed", files: ["leaves"] },
  snow: { name: msg("Steps in snow"), group: "road", kind: "bed", files: ["snow"] },
  gravel: { name: msg("Loose stones"), group: "road", kind: "bed", files: ["gravel"] },
  twig: { name: msg("Snapping twigs"), group: "road", kind: "event", files: ["twig-1", "twig-2", "twig-3"], every: [40, 18, 8, 3] },
  // At sea
  sea: { name: msg("Waves"), group: "sea", kind: "bed", files: ["sea"] },
  quay: { name: msg("Boat at the quay"), group: "sea", kind: "bed", files: ["quay"] },
  gull: { name: msg("Seagulls"), group: "sea", kind: "event", files: ["gull-1", "gull-2", "gull-3"], every: [40, 18, 8, 3] },
  creak: { name: msg("Creaking wood"), group: "sea", kind: "event", files: ["creak-1", "creak-2", "creak-3", "creak-4"], every: [40, 18, 8, 4] },
  splash: { name: msg("Splashes"), group: "sea", kind: "event", files: ["splash-1", "splash-2", "splash-3", "splash-4"], every: [30, 14, 6, 2.5] },
  shipwreck: { name: msg("Breaking ships"), group: "sea", kind: "event", files: ["shipwreck-1", "shipwreck-2"], every: [120, 60, 30, 14] },
  // Battle
  swords: { name: msg("Clashing swords"), group: "battle", kind: "event", files: ["swords-1", "swords-2", "swords-3", "swords-4", "swords-5"], every: [8, 3, 1.2, 0.5] },
  shield: { name: msg("Shield blocks"), group: "battle", kind: "event", files: ["shield-1", "shield-2", "shield-3", "shield-4", "shield-5"], every: [8, 3, 1.2, 0.5] },
  bow: { name: msg("Bows"), group: "battle", kind: "event", files: ["bow-1", "bow-2", "bow-3"], every: [12, 5, 2, 0.8] },
  swish: { name: msg("Swinging blades"), group: "battle", kind: "event", files: ["swish-1", "swish-2", "swish-3"], every: [8, 3, 1.2, 0.5] },
  drums: { name: msg("War drums"), group: "battle", kind: "loop", files: ["drums"] },
  cannon: { name: msg("Cannons"), group: "battle", kind: "event", files: ["cannon-1", "cannon-2", "cannon-3"], every: [30, 14, 6, 2.5] },
  pain: { name: msg("Cries of pain"), group: "battle", kind: "event", files: ["pain-1", "pain-2", "pain-3", "pain-4"], every: [20, 9, 4, 1.5] },
  bones: { name: msg("Breaking bones"), group: "battle", kind: "event", files: ["bones-1", "bones-2", "bones-3", "bones-4", "bones-5"], every: [30, 14, 6, 2] },
  // Farm
  rooster: { name: msg("Roosters"), group: "farm", kind: "event", files: ["rooster-1", "rooster-2"], every: [60, 30, 14, 6] },
  hens: { name: msg("Hens"), group: "farm", kind: "bed", files: ["hens"] },
  turkey: { name: msg("Turkeys"), group: "farm", kind: "event", files: ["turkey"], every: [60, 30, 14, 6] },
  dove: { name: msg("Doves"), group: "farm", kind: "event", files: ["dove"], every: [40, 24, 14, 9] },
  cattle: { name: msg("Cattle"), group: "farm", kind: "event", files: ["cattle"], every: [40, 18, 8, 3] },
  sheep: { name: msg("Sheep"), group: "farm", kind: "event", files: ["sheep-1", "sheep-2", "sheep-3", "sheep-4"], every: [30, 14, 6, 2.5] },
  goats: { name: msg("Goats"), group: "farm", kind: "event", files: ["goats-1", "goats-2"], every: [40, 20, 10, 5] },
  donkey: { name: msg("Donkeys"), group: "farm", kind: "event", files: ["donkey"], every: [60, 30, 14, 6] },
  dog: { name: msg("Dogs barking"), group: "farm", kind: "event", files: ["dog-1", "dog-2"], every: [40, 18, 8, 3] },
  cat: { name: msg("Cats"), group: "farm", kind: "event", files: ["cat-1", "cat-2", "cat-3"], every: [40, 18, 8, 3] },
  bees: { name: msg("Bees"), group: "farm", kind: "bed", files: ["bees"] },
  // Wild animals
  birds: { name: msg("Birdsong"), group: "wild", kind: "bed", files: ["birds"] },
  crow: { name: msg("Crows"), group: "wild", kind: "event", files: ["crow-1"], every: [40, 18, 8, 3] },
  raven: { name: msg("Ravens"), group: "wild", kind: "event", files: ["raven-1", "raven-2"], every: [40, 18, 8, 3] },
  nightbird: { name: msg("Owl"), group: "wild", kind: "event", files: ["nightbird"], every: [90, 45, 22, 12] },
  crane: { name: msg("Cranes"), group: "wild", kind: "event", files: ["crane"], every: [60, 30, 14, 6] },
  loon: { name: msg("Loons"), group: "wild", kind: "event", files: ["loon"], every: [60, 30, 14, 6] },
  wolf: { name: msg("Wolves"), group: "wild", kind: "event", files: ["wolf-1", "wolf-2"], every: [120, 60, 28, 12] },
  coyote: { name: msg("Coyotes"), group: "wild", kind: "event", files: ["coyote-1", "coyote-2"], every: [120, 60, 30, 14] },
  fox: { name: msg("Foxes"), group: "wild", kind: "event", files: ["fox-1", "fox-2"], every: [60, 30, 14, 6] },
  elk: { name: msg("Elk calls"), group: "wild", kind: "event", files: ["elk-1", "elk-2", "elk-3"], every: [60, 30, 14, 6] },
  frogs: { name: msg("Frogs"), group: "wild", kind: "bed", files: ["frogs"] },
  cricket: { name: msg("Night insects"), group: "wild", kind: "bed", files: ["cricket"] },
  // Weather
  rain: { name: msg("Rain"), group: "weather", kind: "bed", files: ["rain"] },
  rainwindow: { name: msg("Rain on a window"), group: "weather", kind: "bed", files: ["rainwindow"] },
  gutter: { name: msg("Rain in the gutter"), group: "weather", kind: "bed", files: ["gutter"] },
  veranda: { name: msg("Rain on a roof"), group: "weather", kind: "bed", files: ["veranda"] },
  thunder: { name: msg("Thunder"), group: "weather", kind: "event", files: ["thunder-1", "thunder-2", "thunder-3"], every: [90, 45, 22, 10] },
  wind: { name: msg("Wind"), group: "weather", kind: "bed", files: ["wind"] },
  // Nature
  river: { name: msg("River"), group: "nature", kind: "bed", files: ["river"] },
  treewind: { name: msg("Wind in the trees"), group: "nature", kind: "bed", files: ["treewind"] },
  ice: { name: msg("Groaning ice"), group: "nature", kind: "event", files: ["ice-1", "ice-2", "ice-3", "ice-4"], every: [40, 18, 8, 3] },
  mud: { name: msg("Bubbling mud"), group: "nature", kind: "bed", files: ["mud"] },
  steam: { name: msg("Hot springs"), group: "nature", kind: "bed", files: ["steam"] },
  quake: { name: msg("Earthquake"), group: "nature", kind: "bed", files: ["quake"] },
  // Rooms
  fire: { name: msg("Fire"), group: "rooms", kind: "bed", files: ["fire"] },
  clock: { name: msg("Ticking clock"), group: "rooms", kind: "loop", files: ["clock"] },
  page: { name: msg("Turning pages"), group: "rooms", kind: "event", files: ["page-1", "page-2", "page-3", "page-4"], every: [40, 20, 10, 5] },
  quill: { name: msg("Writing by hand"), group: "rooms", kind: "bed", files: ["quill"] },
  drawer: { name: msg("Drawers"), group: "rooms", kind: "event", files: ["drawer-1", "drawer-2"], every: [60, 30, 14, 6] },
  knock: { name: msg("Knocking"), group: "rooms", kind: "event", files: ["knock-1", "knock-2", "knock-3"], every: [60, 30, 14, 6] },
  musicbox: { name: msg("Music box"), group: "rooms", kind: "event", files: ["musicbox"], every: [120, 90, 60, 45] },
  chimes: { name: msg("Wind chimes"), group: "rooms", kind: "bed", files: ["chimes"] },
  gong: { name: msg("Gong"), group: "rooms", kind: "event", files: ["gong"], every: [120, 60, 30, 15] },
  // Dungeon
  dungeon: { name: msg("Deep underground"), group: "dungeon", kind: "bed", files: ["dungeon"] },
  drip: { name: msg("Dripping water"), group: "dungeon", kind: "bed", files: ["drip"] },
  door: { name: msg("Old doors"), group: "dungeon", kind: "event", files: ["door-1", "door-2", "door-3"], every: [120, 60, 30, 14] },
  hinge: { name: msg("Rusty hinges"), group: "dungeon", kind: "event", files: ["hinge-1", "hinge-2", "hinge-3", "hinge-4", "hinge-5", "hinge-6"], every: [40, 18, 8, 4] },
  lock: { name: msg("Locks"), group: "dungeon", kind: "event", files: ["lock-1", "lock-2", "lock-3"], every: [60, 30, 14, 6] },
  lockpick: { name: msg("Picking a lock"), group: "dungeon", kind: "event", files: ["lockpick-1", "lockpick-2"], every: [30, 14, 7, 3] },
  chain: { name: msg("Chains"), group: "dungeon", kind: "event", files: ["chain-1", "chain-2", "chain-3"], every: [40, 18, 8, 3] },
  cage: { name: msg("Rattling cages"), group: "dungeon", kind: "event", files: ["cage-1", "cage-2"], every: [40, 18, 8, 3] },
  stones: { name: msg("Grinding stones"), group: "dungeon", kind: "bed", files: ["stones"] },
  // Magic
  sparkles: { name: msg("Sparkles"), group: "magic", kind: "bed", files: ["sparkles"] },
  jingle: { name: msg("Fairy bells"), group: "magic", kind: "bed", files: ["jingle"] },
  conjure: { name: msg("Spells"), group: "magic", kind: "event", files: ["conjure-1", "conjure-2", "conjure-3", "conjure-4", "conjure-5", "conjure-6", "conjure-7"], every: [30, 14, 6, 2.5] },
  summon: { name: msg("Summoning"), group: "magic", kind: "event", files: ["summon-1", "summon-2"], every: [60, 30, 14, 6] },
  portal: { name: msg("Portal"), group: "magic", kind: "bed", files: ["portal"] },
  chant: { name: msg("Ritual chanting"), group: "magic", kind: "event", files: ["chant-1", "chant-2", "chant-3", "chant-4"], every: [40, 20, 9, 4] },
  heart: { name: msg("Heartbeat"), group: "magic", kind: "loop", files: ["heart"] },
  // Monsters
  growl: { name: msg("Growls"), group: "monsters", kind: "event", files: ["growl-1", "growl-2", "growl-3", "growl-4", "growl-5"], every: [40, 18, 8, 3] },
  goblin: { name: msg("Goblin laughter"), group: "monsters", kind: "event", files: ["goblin-1", "goblin-2", "goblin-3", "goblin-4"], every: [40, 18, 8, 3] },
  undead: { name: msg("The undead"), group: "monsters", kind: "event", files: ["undead-1", "undead-2", "undead-3", "undead-4", "undead-5", "undead-6"], every: [30, 14, 6, 2] },
  ghost: { name: msg("Ghosts"), group: "monsters", kind: "event", files: ["ghost-1", "ghost-2"], every: [60, 30, 14, 6] },
  villain: { name: msg("Evil laughter"), group: "monsters", kind: "event", files: ["villain-1", "villain-2"], every: [120, 60, 30, 12] },
  slime: { name: msg("Slimes"), group: "monsters", kind: "bed", files: ["slime"] },
  beast: { name: msg("Huge beasts"), group: "monsters", kind: "event", files: ["beast-1", "beast-2", "beast-3", "beast-4", "beast-5"], every: [40, 18, 8, 3] },
  wings: { name: msg("Dragon wings"), group: "monsters", kind: "event", files: ["wings"], every: [40, 18, 7, 2.5] },
  breath: { name: msg("Dragon breath"), group: "monsters", kind: "event", files: ["breath"], every: [40, 18, 7, 3] },
  lair: { name: msg("Dragon's lair"), group: "monsters", kind: "bed", files: ["lair"] },
};
export const GROUPS: [SoundDef["group"], string][] = [
  ["people", msg("People")],
  ["food", msg("Food and drink")],
  ["town", msg("Town")],
  ["crafts", msg("Crafts")],
  ["road", msg("On the road")],
  ["sea", msg("At sea")],
  ["battle", msg("Battle")],
  ["farm", msg("Farm")],
  ["wild", msg("Wild animals")],
  ["weather", msg("Weather")],
  ["nature", msg("Nature")],
  ["rooms", msg("Rooms")],
  ["dungeon", msg("Dungeon")],
  ["magic", msg("Magic")],
  ["monsters", msg("Monsters")],
];

/** Music that comes with Weaver (src/assets/music). */
export const TRACKS: Record<string, string> = {
  inn: "The Old Tower Inn",
  minstrel: "Minstrel Dance",
  bard: "The Bard's Tale",
  market: "Market Day",
  rejoicing: "Rejoicing",
  exploration: "Exploration",
  battle: "Battle",
  victory: "Victory Theme",
  defeat: "Defeat Theme",
};

const oga = (page: string) => `https://opengameart.org/content/${page}`;
const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;
/** The sound library of Yellowstone National Park. */
const nps = (page: string) => `https://www.nps.gov/yell/learn/photosmultimedia/sounds-${page}.htm`;
/** Where each license is written out. Public domain has none. */
export const LICENSES = { CC0: "https://creativecommons.org/publicdomain/zero/1.0/", "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/", "Public domain": undefined };
/** Who made each recording, where it's from, and what it's under. CC BY asks for this credit; everyone else gets it all the same. */
export const CREDITS: { title: string; by: string; url: string; license: keyof typeof LICENSES; used: string[] }[] = [
  { title: "Crowd Shouting/Speaking Ambience", by: "StarNinjas", url: oga("crowd-shoutingspeaking-ambience"), license: "CC0", used: ["crowd"] },
  {
    title: "20 Sword Sound Effects (Attacks and Clashes)",
    by: "StarNinjas",
    url: oga("20-sword-sound-effects-attacks-and-clashes"),
    license: "CC0",
    used: ["swords-1", "swords-2", "swords-3", "swords-4", "swords-5"],
  },
  { title: "16 Monster Growls", by: "StarNinjas", url: oga("16-monster-growls"), license: "CC0", used: ["growl-1", "growl-2", "growl-3", "growl-4", "growl-5"] },
  { title: "10 Book Page Flips", by: "StarNinjas", url: oga("10-book-page-flips"), license: "CC0", used: ["page-1", "page-2", "page-3", "page-4"] },
  { title: "Blacksmith's Hammer", by: "VishwaJai", url: oga("blacksmiths-hammer"), license: "CC0", used: ["smith"] },
  { title: "Dragon Flap", by: "VishwaJai", url: oga("dragon-flap-0"), license: "CC0", used: ["wings"] },
  { title: "Horse Trotting", by: "EZduzziteh", url: oga("horse-trotting"), license: "CC0", used: ["horse"] },
  { title: "Horde War Drums loop", by: "William Hector", url: oga("horde-war-drums-loop"), license: "CC0", used: ["drums"] },
  { title: "Park ambiences", by: "Thimras", url: oga("park-ambiences"), license: "CC0", used: ["birds", "river", "wind"] },
  { title: "Cannon fire", by: "Thimras", url: oga("cannon-fire"), license: "CC0", used: ["cannon-1"] },
  { title: "Battle at sea", by: "Thimras", url: oga("battle-at-sea"), license: "CC0", used: ["cannon-2", "cannon-3", "shipwreck-1", "shipwreck-2"] },
  { title: "Crow caw", by: "zeroisnotnull", url: oga("crow-caw"), license: "CC0", used: ["crow-1"] },
  { title: "Rain (loopable)", by: "Ylmir", url: oga("rain-loopable"), license: "CC0", used: ["rain"] },
  { title: "Dog barking mono", by: "Brandon Morris", url: oga("dog-barking-mono"), license: "CC0", used: ["dog-1", "dog-2"] },
  { title: "Cat Purr & Meow", by: "Kerzoven", url: oga("cat-purr-meow"), license: "CC0", used: ["cat-1", "cat-2", "cat-3"] },
  { title: "boiling water loops", by: "TinyWorlds", url: oga("boiling-water-loops"), license: "CC0", used: ["cauldron"] },
  { title: "Zombie moans", by: "Darsycho", url: oga("zombie-moans"), license: "CC0", used: ["undead-1", "undead-2", "undead-3", "undead-4"] },
  { title: "Undead Moans", by: "AntumDeluge", url: oga("undead-moans"), license: "CC0", used: ["undead-5", "undead-6"] },
  { title: "Evil Laugh", by: "AntumDeluge", url: oga("evil-laugh"), license: "CC0", used: ["villain-1"] },
  { title: "Witch Cackle", by: "AntumDeluge", url: oga("witch-cackle"), license: "CC0", used: ["villain-2"] },
  { title: "Ghost breath", by: "qubodup", url: oga("ghost-breath"), license: "CC0", used: ["ghost-2"] },
  { title: "Creepy Incoherent Chanting", by: "OwlishMedia", url: oga("creepy-incoherent-chanting"), license: "CC0", used: ["chant-1", "chant-2", "chant-3", "chant-4"] },
  { title: "Sea and river wave sounds", by: "RandomMind", url: oga("sea-and-river-wave-sounds"), license: "CC0", used: ["sea"] },
  { title: "Medieval: The Old Tower Inn", by: "RandomMind", url: oga("medieval-the-old-tower-inn"), license: "CC0", used: ["inn"] },
  { title: "Medieval: Minstrel Dance", by: "RandomMind", url: oga("medieval-minstrel-dance"), license: "CC0", used: ["minstrel"] },
  { title: "Medieval: The Bard's Tale", by: "RandomMind", url: oga("medieval-the-bards-tale"), license: "CC0", used: ["bard"] },
  { title: "Medieval: Market Day", by: "RandomMind", url: oga("medieval-market-day"), license: "CC0", used: ["market"] },
  { title: "Medieval: Rejoicing", by: "RandomMind", url: oga("medieval-rejoicing"), license: "CC0", used: ["rejoicing"] },
  { title: "Medieval: Exploration", by: "RandomMind", url: oga("medieval-exploration"), license: "CC0", used: ["exploration"] },
  { title: "Medieval: Battle", by: "RandomMind", url: oga("medieval-battle"), license: "CC0", used: ["battle"] },
  { title: "Medieval: Victory Theme", by: "RandomMind", url: oga("medieval-victory-theme"), license: "CC0", used: ["victory"] },
  { title: "Medieval: Defeat Theme", by: "RandomMind", url: oga("medieval-defeat-theme"), license: "CC0", used: ["defeat"] },
  { title: "Fire of the forge", by: "Work With Sounds / La Fonderie", url: commons("WWS_Fireoftheforge.ogg"), license: "CC BY 4.0", used: ["fire"] },
  { title: "Smithy: blacksmith bellows", by: "Work With Sounds / Museum of Municipal Engineering", url: commons("WWS_Smithyblacksmithbellows1.ogg"), license: "CC BY 4.0", used: ["bellows"] },
  { title: "Wheelwright: wood saw", by: "Work With Sounds / Museum of Municipal Engineering", url: commons("WWS_Wheelwrightwoodsaw.ogg"), license: "CC BY 4.0", used: ["saw"] },
  {
    title: "Floating mill: grinding stones, Island of Love",
    by: "Work With Sounds / Technical Museum of Slovenia",
    url: commons("WWS_FloatingmillgrindingstonesIslandofLove.ogg"),
    license: "CC BY 4.0",
    used: ["millstones"],
  },
  {
    title: "Floating mill: water wheel, Island of Love",
    by: "Work With Sounds / Technical Museum of Slovenia",
    url: commons("WWS_FloatingmillwaterwheelIslandofLove.ogg"),
    license: "CC BY 4.0",
    used: ["waterwheel"],
  },
  { title: "Pas dans les feuilles", by: "Joseph Sardin", url: commons("Joseph_Sardin_-_Pas_dans_les_feuilles.ogg"), license: "CC0", used: ["leaves"] },
  { title: "Ronflements", by: "Joseph Sardin", url: commons("Joseph_Sardin_-_Ronflements.oga"), license: "CC0", used: ["snore-1", "snore-2", "snore-3"] },
  { title: "Chouette hulotte 2", by: "Joseph Sardin", url: commons("Joseph_SARDIN_-_Chouette_hulotte_2.ogg"), license: "CC0", used: ["nightbird"] },
  { title: "Fantôme 1", by: "Joseph Sardin", url: commons("Joseph_SARDIN_-_Fantôme_1.oga"), license: "CC0", used: ["ghost-1"] },
  { title: "Restaurant ambience", by: "stephan (PDSounds)", url: commons("Restaurant_ambience.ogg"), license: "Public domain", used: ["pub"] },
  { title: "Le marche daligre", by: "aldor (PDSounds)", url: commons("Le_marche_daligre.ogg"), license: "Public domain", used: ["stalls"] },
  { title: "Church people walking steps with reverb", by: "stephan (PDSounds)", url: commons("Church_people_walking_steps_with_reverb.ogg"), license: "Public domain", used: ["hall"] },
  { title: "Bursting out laughing", by: "ezwa (PDSounds)", url: commons("Bursting_out_laughing.ogg"), license: "Public domain", used: ["laugh-1", "laugh-2"] },
  { title: "Laughter", by: "ezwa (PDSounds)", url: commons("Laughter.ogg"), license: "Public domain", used: ["laugh-3", "laugh-4"] },
  { title: "Applause i", by: "thore (PDSounds)", url: commons("Applause_i.ogg"), license: "Public domain", used: ["applause"] },
  { title: "Cough 1", by: "ezwa (PDSounds)", url: commons("Cough_1.ogg"), license: "Public domain", used: ["cough-1", "cough-2", "cough-3"] },
  { title: "Cutlery on table", by: "thore (PDSounds)", url: commons("Cutlery_on_table.ogg"), license: "Public domain", used: ["dishes-1", "dishes-2"] },
  { title: "Wood and cutlery", by: "thore (PDSounds)", url: commons("Wood_and_cutlery.ogg"), license: "Public domain", used: ["dishes-3"] },
  { title: "Pouring wine", by: "cori (PDSounds)", url: commons("Pouring_wine.ogg"), license: "Public domain", used: ["pour"] },
  { title: "Bag of coins", by: "cori (PDSounds)", url: commons("Bag_of_coins.ogg"), license: "Public domain", used: ["coins-1", "coins-2", "coins-3"] },
  { title: "Coins dropped on wooden floor", by: "ezwa (PDSounds)", url: commons("Coins_dropped_on_wooden_floor.ogg"), license: "Public domain", used: ["coins-4"] },
  { title: "Boat by a wharf 2", by: "ezwa (PDSounds)", url: commons("Boat_by_a_wharf_2.ogg"), license: "Public domain", used: ["quay"] },
  { title: "Churchbells", by: "Natalie (PDSounds)", url: commons("Churchbells.ogg"), license: "Public domain", used: ["bells"] },
  { title: "Fountain in toulouse", by: "aldor (PDSounds)", url: commons("Fountain_in_toulouse.ogg"), license: "Public domain", used: ["fountain"] },
  {
    title: "Bones breaking wood fire ice crackling",
    by: "stephan (PDSounds)",
    url: commons("Bones_breaking_wood_fire_ice_crackling.ogg"),
    license: "Public domain",
    used: ["bones-1", "bones-2", "bones-3", "bones-4", "bones-5"],
  },
  { title: "Gull 1", by: "avphillips (PDSounds)", url: commons("Gull_1.ogg"), license: "Public domain", used: ["gull-1", "gull-2"] },
  { title: "Gull 2", by: "avphillips (PDSounds)", url: commons("Gull_2.ogg"), license: "Public domain", used: ["gull-3"] },
  { title: "Medium rooster crowing", by: "alys (PDSounds)", url: commons("Medium_rooster_crowing.ogg"), license: "Public domain", used: ["rooster-1"] },
  { title: "Small rooster crowing", by: "alys (PDSounds)", url: commons("Small_rooster_crowing.ogg"), license: "Public domain", used: ["rooster-2"] },
  { title: "Chickens demanding food", by: "alys (PDSounds)", url: commons("Chickens_demanding_food.ogg"), license: "Public domain", used: ["hens"] },
  { title: "Sheep bleating", by: "earthcalling (PDSounds)", url: commons("Sheep_bleating.ogg"), license: "Public domain", used: ["sheep-1", "sheep-2"] },
  { title: "Corner of a sheep field in summer", by: "earthcalling (PDSounds)", url: commons("Corner_of_a_sheep_field_in_summer.ogg"), license: "Public domain", used: ["sheep-3", "sheep-4"] },
  { title: "Herd of goats bleating", by: "stephan (PDSounds)", url: commons("Herd_of_goats_bleating.ogg"), license: "Public domain", used: ["goats-1", "goats-2"] },
  { title: "Hummel bee", by: "soerena (PDSounds)", url: commons("Hummel_bee.ogg"), license: "Public domain", used: ["bees"] },
  { title: "Country night noise", by: "hc (PDSounds)", url: commons("Country_night_noise.ogg"), license: "Public domain", used: ["cricket"] },
  { title: "Rain against the window", by: "cori (PDSounds)", url: commons("Rain_against_the_window.ogg"), license: "Public domain", used: ["rainwindow"] },
  {
    title: "Thunderstorm after hot summer day 17 minutes 02 of 04",
    by: "stephan (PDSounds)",
    url: commons("Thunderstorm_after_hot_summer_day_17_minutes_02_of_04.ogg"),
    license: "Public domain",
    used: ["thunder-1", "thunder-2", "thunder-3"],
  },
  { title: "Creaky wooden swivel chair", by: "chocoholic (PDSounds)", url: commons("Creaky_wooden_swivel_chair.ogg"), license: "Public domain", used: ["creak-1", "creak-2", "creak-3"] },
  { title: "Creaky wooden casket", by: "stephan (PDSounds)", url: commons("Creaky_wooden_casket.ogg"), license: "Public domain", used: ["creak-4"] },
  { title: "Squeaky door", by: "leonmire (PDSounds)", url: commons("Squeaky_door.ogg"), license: "Public domain", used: ["door-1"] },
  { title: "Door handle creaking", by: "stephan (PDSounds)", url: commons("Door_handle_creaking.ogg"), license: "Public domain", used: ["door-2"] },
  { title: "Springlocked cellar door", by: "stephan (PDSounds)", url: commons("Springlocked_cellar_door.ogg"), license: "Public domain", used: ["door-3"] },
  { title: "Clock ticking", by: "natalie (PDSounds)", url: commons("Clock_ticking.ogg"), license: "Public domain", used: ["clock"] },
  { title: "Writing with inkpen", by: "stephan (PDSounds)", url: commons("Writing_with_inkpen.ogg"), license: "Public domain", used: ["quill"] },
  { title: "Windchime", by: "stephan (PDSounds)", url: commons("Windchime.ogg"), license: "Public domain", used: ["chimes"] },
  { title: "Gong or bell vibrant", by: "stephan (PDSounds)", url: commons("Gong_or_bell_vibrant.ogg"), license: "Public domain", used: ["gong"] },
  { title: "Beast laughter", by: "stilgar (PDSounds)", url: commons("Beast_laughter.ogg"), license: "Public domain", used: ["goblin-1", "goblin-2", "goblin-3", "goblin-4"] },
  { title: "10 Impact/Shield Blocks", by: "StarNinjas", url: oga("10-impactshield-blocks"), license: "CC0", used: ["shield-1", "shield-2", "shield-3", "shield-4", "shield-5"] },
  { title: "Donkey Bray", by: "StarNinjas", url: oga("donkey-bray"), license: "CC0", used: ["donkey"] },
  { title: "Yak Imitation", by: "AntumDeluge", url: oga("yak-imitation"), license: "CC0", used: ["cattle"] },
  { title: "Battle Sound Effects", by: "artisticdude", url: oga("battle-sound-effects"), license: "CC0", used: ["bow-1", "swish-1", "swish-2", "swish-3"] },
  { title: "Magic Spell SFX", by: "JaggedStone", url: oga("magic-spell-sfx"), license: "CC0", used: ["conjure-1", "conjure-2", "conjure-3", "conjure-4", "conjure-5", "conjure-6", "conjure-7"] },
  { title: "Teleport Spell", by: "Ogrebane", url: oga("teleport-spell"), license: "CC0", used: ["summon-2"] },
  { title: "4 dry snow steps", by: "qubodup", url: oga("4-dry-snow-steps"), license: "CC0", used: ["snow"] },
  { title: "Lockpicking Sound", by: "Tegurd", url: oga("lockpicking-sound"), license: "CC0", used: ["lockpick-1", "lockpick-2"] },
  { title: "Door Lock Sounds", by: "Cough-E", url: oga("door-lock-sounds"), license: "CC0", used: ["lock-1", "lock-2", "lock-3"] },
  { title: "Gutter", by: "aldor (PDSounds)", url: commons("Gutter.ogg"), license: "Public domain", used: ["gutter"] },
  { title: "Rain on a veranda and thunder", by: "ezwa (PDSounds)", url: commons("Rain_on_a_veranda_and_t.ogg"), license: "Public domain", used: ["veranda"] },
  { title: "Magical appearance", by: "gregoryweir (PDSounds)", url: commons("Magical_appearance.ogg"), license: "Public domain", used: ["summon-1"] },
  { title: "Pressurized fire", by: "gregoryweir (PDSounds)", url: commons("Pressurized_fire.ogg"), license: "Public domain", used: ["breath"] },
  { title: "Soothing jingling little bells ambience", by: "stephan (PDSounds)", url: commons("Soothing_jingling_little_bells_ambience.ogg"), license: "Public domain", used: ["jingle"] },
  { title: "Bathtub water splashes", by: "gradha (PDSounds)", url: commons("Bathtub_water_splashes.ogg"), license: "Public domain", used: ["splash-1", "splash-2", "splash-3", "splash-4"] },
  { title: "Rusty metal door clasp", by: "stephan (PDSounds)", url: commons("Rusty_metal_door_clasp.ogg"), license: "Public domain", used: ["hinge-1", "hinge-2", "hinge-3"] },
  { title: "Rusty metal door clasp 02", by: "stephan (PDSounds)", url: commons("Rusty_metal_door_clasp_02.ogg"), license: "Public domain", used: ["hinge-4", "hinge-5"] },
  { title: "Open metallic door", by: "hc (PDSounds)", url: commons("Open_metallic_door.ogg"), license: "Public domain", used: ["hinge-6"] },
  { title: "Ratched cord sounds", by: "stephan (PDSounds)", url: commons("Ratched_cord_sounds.ogg"), license: "Public domain", used: ["chain-1", "chain-2", "chain-3"] },
  { title: "Knocking on wood or door", by: "stephan (PDSounds)", url: commons("Knocking_on_wood_or_door.ogg"), license: "Public domain", used: ["knock-1", "knock-2", "knock-3"] },
  { title: "Hitting a wire cage", by: "stephan (PDSounds)", url: commons("Hitting_a_wire_cage.ogg"), license: "Public domain", used: ["cage-1", "cage-2"] },
  { title: "Deep twang of loose bow string", by: "stephan (PDSounds)", url: commons("Deep_twang_of_loose_bow_string.ogg"), license: "Public domain", used: ["bow-2", "bow-3"] },
  { title: "Wooden desk drawer", by: "hugh (PDSounds)", url: commons("Wooden_desk_drawer.ogg"), license: "Public domain", used: ["drawer-1", "drawer-2"] },
  { title: "Sauteing leeks", by: "hugh (PDSounds)", url: commons("Sauteing_leeks.ogg"), license: "Public domain", used: ["frying"] },
  { title: "Chopping leeks", by: "hugh (PDSounds)", url: commons("Chopping_leeks.ogg"), license: "Public domain", used: ["chopping"] },
  { title: "Pepper grinder", by: "hugh (PDSounds)", url: commons("Pepper_grinder.ogg"), license: "Public domain", used: ["grinder"] },
  { title: "Crunching munching grinding", by: "stephan (PDSounds)", url: commons("Crunching_munching_grinding.ogg"), license: "Public domain", used: ["eating-1", "eating-2", "eating-3"] },
  { title: "Burp", by: "ezwa (PDSounds)", url: commons("Burp.ogg"), license: "Public domain", used: ["burp"] },
  { title: "Kitchen tidy up", by: "starlite (PDSounds)", url: commons("Kitchen_tidy_up.ogg"), license: "Public domain", used: ["clearing"] },
  { title: "Lullaby wound up clock guten abend gute nacht", by: "stephan (PDSounds)", url: commons("Lullaby_wound_up_clock_guten_abend_gute_nacht.ogg"), license: "Public domain", used: ["musicbox"] },
  { title: "Hurray", by: "starlite (PDSounds)", url: commons("Hurray.ogg"), license: "Public domain", used: ["cheer-1"] },
  { title: "Clapping hurray", by: "starlite (PDSounds)", url: commons("Clapping_hurray.ogg"), license: "Public domain", used: ["cheer-2", "cheer-3"] },
  { title: "Male pain grunts", by: "stilgar (PDSounds)", url: commons("Male_pain_grunts.ogg"), license: "Public domain", used: ["pain-1", "pain-2", "pain-3", "pain-4"] },
  { title: "Slime wet saliva", by: "stephan (PDSounds)", url: commons("Slime_wet_saliva.ogg"), license: "Public domain", used: ["slime"] },
  { title: "Gobbler", by: "bod (PDSounds)", url: commons("Gobbler.ogg"), license: "Public domain", used: ["turkey"] },
  { title: "Dove cooing", by: "mary905 (PDSounds)", url: commons("Dove_cooing.ogg"), license: "Public domain", used: ["dove"] },
  { title: "Loon call", by: "stephan (PDSounds)", url: commons("Loon_call.ogg"), license: "Public domain", used: ["loon"] },
  { title: "Old school bell 1", by: "ezwa (PDSounds)", url: commons("Old_school_bell_1.ogg"), license: "Public domain", used: ["handbell"] },
  { title: "Assorted gravel rock and stones", by: "stephan (PDSounds)", url: commons("Assorted_gravel_rock_and_stones.ogg"), license: "Public domain", used: ["gravel"] },
  { title: "Snapping twig", by: "stephan (PDSounds)", url: commons("Snapping_twig.ogg"), license: "Public domain", used: ["twig-1", "twig-2", "twig-3"] },
  { title: "Earthquake", by: "igel457 (PDSounds)", url: commons("Earthquake.ogg"), license: "Public domain", used: ["quake"] },
  { title: "Grinding and tapping rocks", by: "stilgar (PDSounds)", url: commons("Grinding_and_tapping_ro.ogg"), license: "Public domain", used: ["stones"] },
  {
    title: "Water smithy: forging with two hammers",
    by: "Work With Sounds / Museum of Municipal Engineering",
    url: commons("WWS_Watersmithyforgingwithtwohammers.ogg"),
    license: "CC BY 4.0",
    used: ["twosmiths"],
  },
  { title: "Narrow shuttle loom", by: "Work With Sounds / Museum of Municipal Engineering", url: commons("WWS_Narrowshuttleloom.ogg"), license: "CC BY 4.0", used: ["loom"] },
  { title: "Cracking nuts", by: "Work With Sounds / Technical Museum of Slovenia", url: commons("WWS_Crackingnuts.ogg"), license: "CC BY 4.0", used: ["nuts"] },
  { title: "Shovel and bucket (forge)", by: "Work With Sounds / La Fonderie", url: commons("WWS_Shovelandbucketforge.ogg"), license: "CC BY 4.0", used: ["shovel"] },
  { title: "Axe grinder", by: "Work With Sounds / Torsten Nilsson", url: commons("WWS_Axegrinder.ogg"), license: "CC BY 4.0", used: ["grindstone"] },
  { title: "Wiehern", by: "Hü.", url: commons("Wiehern.ogg"), license: "Public domain", used: ["neigh"] },
  { title: "Wolf howls", by: "U.S. Fish and Wildlife Service", url: commons("Wolf_howls.ogg"), license: "Public domain", used: ["wolf-1", "wolf-2"] },
  { title: "Raven", by: "National Park Service / David Restivo", url: nps("raven"), license: "Public domain", used: ["raven-1", "raven-2"] },
  { title: "Sandhill crane", by: "National Park Service / Shan Burson", url: nps("sandhillcrane"), license: "Public domain", used: ["crane"] },
  { title: "Coyote", by: "National Park Service / Neal Herbert", url: nps("coyote"), license: "Public domain", used: ["coyote-1", "coyote-2"] },
  { title: "Red fox", by: "National Park Service / Shan Burson", url: nps("redfox"), license: "Public domain", used: ["fox-1", "fox-2"] },
  { title: "Elk", by: "National Park Service / Neal Herbert", url: nps("elk"), license: "Public domain", used: ["elk-1", "elk-2", "elk-3"] },
  { title: "Chorus frogs", by: "National Park Service / Neal Herbert", url: nps("chorusfrogs"), license: "Public domain", used: ["frogs"] },
  { title: "Bison", by: "National Park Service / Shan Burson, Jennifer Jerrett", url: nps("bison"), license: "Public domain", used: ["beast-1", "beast-2", "beast-3", "beast-4", "beast-5"] },
  { title: "Soundscapes: wind in trees", by: "National Park Service / Peter Comley", url: nps("soundscapes"), license: "Public domain", used: ["treewind"] },
  { title: "Singing lake", by: "National Park Service / Jennifer Jerrett", url: nps("singinglake"), license: "Public domain", used: ["ice-1", "ice-2", "ice-3", "ice-4"] },
  { title: "Fountain Paint Pot", by: "National Park Service / Jennifer Jerrett", url: nps("fountainpaintpots"), license: "Public domain", used: ["mud"] },
  { title: "Fumaroles", by: "National Park Service / Jennifer Jerrett", url: nps("fumaroles"), license: "Public domain", used: ["steam"] },
  { title: "Dragon's Mouth Spring", by: "National Park Service / David Restivo", url: nps("dragonsmouth"), license: "Public domain", used: ["lair"] },
  {
    title: "Dripping water, Deep underground, Sparkles, Portal and Heartbeat",
    by: "Weaver",
    url: "https://github.com/WeaverCom/Weaver/blob/main/scripts/make-sounds.ts",
    license: "CC0",
    used: ["drip", "dungeon", "sparkles", "portal", "heart"],
  },
];

const Volume = z.number().min(0).max(100);
/** A sound of Weaver's (an id in SOUNDS) or one of the person's own ("file:<id>"). */
const Layer = z.object({
  sound: z.string().min(1).max(100),
  amount: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).default(2),
  volume: Volume.default(70),
});
export type Layer = z.infer<typeof Layer>;
export const Scene = z.object({
  id: z.string().min(1).max(100),
  /** Empty: still called what its preset is called, in the person's language. */
  name: z.string().max(80).default(""),
  preset: z.string().max(40).default(""),
  layers: z.array(Layer).max(500).default([]),
  /** Tracks played one after another, over and over: an id in TRACKS, or "file:<id>". */
  music: z.array(z.string().max(100)).max(200).default([]),
  musicVolume: Volume.default(50),
});
export type Scene = z.infer<typeof Scene>;
/** An audio file the person added. The audio itself is kept apart, by id. */
const OwnFile = z.object({ id: z.string().min(1).max(100), name: z.string().max(200), use: z.enum(["music", "sound"]), seconds: z.number().min(0).default(0) });
export type OwnFile = z.infer<typeof OwnFile>;

export const SOUND_RECORD = defineFormat({ kind: "sounds", field: "v", current: 1, steps: [] });
/** Everything about sound on this device, as one record. */
export const SoundBox = z.preprocess(
  (raw) => upgrade(SOUND_RECORD, raw),
  z.object({
    v: z.number().int().max(SOUND_RECORD.current, NEWER).default(SOUND_RECORD.current),
    scenes: z.array(Scene).default([]),
    files: z.array(OwnFile).default([]),
    volume: Volume.default(80),
  }),
);
export type SoundBox = z.infer<typeof SoundBox>;

const layer = (sound: string, amount: Amount, volume: number): Layer => ({ sound, amount, volume });
/** Scenes that come with Weaver. They're ordinary scenes: change or delete them, and add them again as new ones. */
export const PRESETS: { id: string; name: string; layers: Layer[]; music?: string[] }[] = [
  { id: "tavern", name: msg("Tavern"), layers: [layer("pub", 2, 70), layer("fire", 2, 50), layer("laugh", 1, 35), layer("dishes", 2, 30), layer("pour", 1, 30)], music: ["inn", "minstrel", "bard"] },
  { id: "market", name: msg("Market"), layers: [layer("stalls", 2, 60), layer("crowd", 1, 40), layer("smith", 1, 30), layer("horse", 1, 45), layer("coins", 2, 25)], music: ["market"] },
  { id: "forest", name: msg("Forest"), layers: [layer("birds", 2, 70), layer("treewind", 1, 40), layer("river", 1, 40), layer("crow", 1, 30)] },
  { id: "camp", name: msg("Night camp"), layers: [layer("fire", 2, 70), layer("cricket", 1, 40), layer("nightbird", 1, 30), layer("wolf", 1, 30)] },
  { id: "dungeon", name: msg("Dungeon"), layers: [layer("dungeon", 2, 70), layer("drip", 2, 55), layer("door", 1, 30)] },
  { id: "storm", name: msg("Storm at sea"), layers: [layer("sea", 3, 70), layer("wind", 3, 60), layer("rain", 2, 60), layer("thunder", 2, 80), layer("creak", 2, 40)] },
  { id: "battle", name: msg("Battle"), layers: [layer("swords", 3, 50), layer("crowd", 3, 55), layer("drums", 2, 50)], music: ["battle"] },
  {
    id: "village",
    name: msg("Village"),
    layers: [layer("birds", 1, 45), layer("hens", 1, 40), layer("rooster", 1, 40), layer("sheep", 1, 35), layer("dog", 1, 30), layer("waterwheel", 1, 30)],
    music: ["rejoicing"],
  },
  { id: "forge", name: msg("Forge"), layers: [layer("smith", 3, 60), layer("bellows", 1, 50), layer("fire", 3, 60), layer("saw", 1, 25)] },
  { id: "harbour", name: msg("Harbour"), layers: [layer("quay", 1, 60), layer("sea", 1, 50), layer("gull", 2, 45), layer("crowd", 1, 35), layer("creak", 1, 30)] },
  { id: "temple", name: msg("Temple"), layers: [layer("hall", 1, 45), layer("bells", 1, 35), layer("gong", 1, 40)] },
  {
    id: "study",
    name: msg("Wizard's study"),
    layers: [layer("clock", 2, 35), layer("quill", 1, 40), layer("page", 2, 40), layer("cauldron", 1, 40), layer("rainwindow", 1, 40)],
    music: ["exploration"],
  },
  { id: "swamp", name: msg("Swamp"), layers: [layer("frogs", 2, 50), layer("cricket", 2, 45), layer("mud", 2, 55), layer("crane", 1, 25)] },
  { id: "peaks", name: msg("Frozen peaks"), layers: [layer("wind", 3, 70), layer("ice", 2, 45), layer("raven", 1, 35)] },
  { id: "haunted", name: msg("Haunted house"), layers: [layer("rainwindow", 1, 45), layer("wind", 1, 40), layer("door", 2, 45), layer("creak", 2, 45), layer("clock", 2, 25), layer("ghost", 2, 40)] },
  { id: "crypt", name: msg("Crypt"), layers: [layer("dungeon", 1, 60), layer("undead", 2, 50), layer("bones", 1, 35), layer("chant", 1, 35), layer("drip", 1, 40)] },
  { id: "lair", name: msg("Dragon's lair"), layers: [layer("lair", 2, 75), layer("steam", 1, 40), layer("beast", 1, 50), layer("wings", 1, 45)] },
  { id: "seabattle", name: msg("Battle at sea"), layers: [layer("sea", 2, 60), layer("cannon", 3, 65), layer("crowd", 3, 45), layer("creak", 3, 40)], music: ["battle"] },
  { id: "kitchen", name: msg("Castle kitchen"), layers: [layer("fire", 2, 50), layer("chopping", 1, 45), layer("frying", 1, 45), layer("cauldron", 1, 35), layer("clearing", 1, 40)] },
  {
    id: "feast",
    name: msg("Great feast"),
    layers: [layer("pub", 3, 60), layer("eating", 2, 40), layer("cheer", 1, 50), layer("dishes", 3, 35), layer("pour", 2, 35), layer("laugh", 2, 40)],
    music: ["minstrel", "rejoicing"],
  },
  { id: "farm", name: msg("Farm"), layers: [layer("hens", 1, 45), layer("rooster", 1, 45), layer("goats", 1, 40), layer("cattle", 1, 45), layer("donkey", 1, 35), layer("sheep", 1, 40)] },
  { id: "winter", name: msg("Winter road"), layers: [layer("snow", 1, 60), layer("wind", 2, 45), layer("horse", 1, 40), layer("wolf", 1, 25)] },
  { id: "prison", name: msg("Prison"), layers: [layer("dungeon", 1, 50), layer("chain", 2, 45), layer("cage", 1, 40), layer("lock", 1, 45), layer("cough", 1, 35), layer("drip", 1, 40)] },
  { id: "fey", name: msg("Fey glade"), layers: [layer("sparkles", 1, 45), layer("jingle", 1, 35), layer("treewind", 1, 40), layer("birds", 1, 40), layer("river", 1, 30)] },
  { id: "ritual", name: msg("Dark ritual"), layers: [layer("portal", 2, 55), layer("chant", 3, 55), layer("heart", 2, 50), layer("fire", 1, 40), layer("conjure", 1, 35)] },
  { id: "quake", name: msg("Earthquake"), layers: [layer("quake", 2, 75), layer("stones", 2, 40), layer("gravel", 2, 50)] },
];
/** How many of them, from the top, are there from the start: the rest are under New scene, so the first look stays simple. */
const AT_FIRST = 7;

export function sceneFrom(preset?: string, id: string = crypto.randomUUID()): Scene {
  const p = PRESETS.find((x) => x.id === preset);
  return Scene.parse({ id, preset: p?.id ?? "", layers: p?.layers ?? [], music: p?.music ?? [] });
}
export const newSoundBox = (): SoundBox => SoundBox.parse({ scenes: PRESETS.slice(0, AT_FIRST).map((p) => sceneFrom(p.id, p.id)) });

/** A scene as Weaver made it: its sounds, amounts, volumes and music. A name the person gave it stays. */
export const setBack = (s: Scene): Scene => (PRESETS.some((p) => p.id === s.preset) ? { ...sceneFrom(s.preset, s.id), name: s.name } : s);
/**
 * All of Weaver's scenes as they were at first, deleted ones included. Scenes the person named or made from
 * nothing are theirs: they stay as they are.
 */
export function setAllBack(box: SoundBox): SoundBox {
  const ours = (s: Scene) => !s.name && !!s.preset;
  const first = PRESETS.slice(0, AT_FIRST).map(({ id }) => {
    const have = box.scenes.find((s) => ours(s) && s.preset === id);
    // A scene the person renamed may still have the first one's id.
    return have ?? sceneFrom(id, box.scenes.some((s) => s.id === id) ? undefined : id);
  });
  return { ...box, scenes: [...first, ...box.scenes.filter((s) => !first.includes(s))].map((s) => (ours(s) ? setBack(s) : s)) };
}

/** The person's own file behind an id like "file:<id>". */
export const fileId = (ref: string) => (ref.startsWith("file:") ? ref.slice(5) : undefined);

/** What a layer plays. A file of the person's own: a short one comes now and then, a longer one goes on. */
export function soundOf(ref: string, files: OwnFile[]): SoundDef | undefined {
  const id = fileId(ref);
  if (!id) return Object.hasOwn(SOUNDS, ref) ? SOUNDS[ref] : undefined;
  const f = files.find((x) => x.id === id);
  if (!f) return undefined;
  return { name: f.name, group: "nature", files: [ref], ...(f.seconds < 8 ? { kind: "event", every: [40, 18, 8, 3] } : { kind: "bed" }) };
}

/** Takes of a bed played over each other: one, a few, a throng. */
export const voices = (amount: Amount) => [1, 2, 4, 7][amount - 1];
/** How loud each take is, so more of them sound fuller and only somewhat louder. */
export const voiceGain = (amount: Amount) => [0.45, 0.65, 0.85, 1.1][amount - 1] / Math.sqrt(voices(amount));

/** Seconds until an event comes again: random, around its average, never on top of the last. `random` is from 0 to 1. */
export function nextEvent(every: number, random: number): number {
  return every * (0.35 + 0.65 * Math.min(4, -Math.log(1 - Math.min(random, 0.999))));
}

/** Loudness as heard: half way on the slider sounds about half as loud. */
export const gainOf = (volume: number) => (volume / 100) ** 2;

/** A box without a file, also in the scenes that played it. */
export const withoutFile = (box: SoundBox, id: string): SoundBox => ({
  ...box,
  files: box.files.filter((f) => f.id !== id),
  scenes: box.scenes.map((s) => ({ ...s, layers: s.layers.filter((l) => l.sound !== `file:${id}`), music: s.music.filter((m) => m !== `file:${id}`) })),
});

/** Scenes for a backup: without the person's own audio, which stays on the device. */
export const scenesToKeep = (box: SoundBox): Scene[] => box.files.reduce((b, f) => withoutFile(b, f.id), box).scenes;
