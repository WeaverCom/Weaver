/**
 * A small campaign to look around in: a place, people who want something, a quest, a secret with clues, a shop, a
 * fight ready to run and a party. Written for Weaver; the rules it points at are the core rules'. It's an ordinary
 * campaign from the moment it's made: change it, play it or delete it.
 */
import { Campaign, newCampaign } from "../core/campaign";
import { newCharacter } from "../core/character";
import type { LoreEntry } from "../core/lore";
import { quickStart } from "../core/quickstart";
import type { ContentRegistry } from "../core/registry";
import { DEFAULT_RULESET, rulesetDef } from "../core/rulesets";
import { t } from "@/i18n";
import { startingCalendar } from "./startingCalendar";
import { suggestedTypes } from "./world/kinds";

const id = () => crypto.randomUUID();

export function sampleCampaign(registryFor: (c: Campaign) => ContentRegistry): Campaign {
  const base = newCampaign(t("The Drowned Bell"), DEFAULT_RULESET);
  const reg = registryFor(base);
  const core = rulesetDef(base.ruleset).corePackId;
  const types = suggestedTypes();
  /** The type by its icon and place in the list: its name is in the reader's language. */
  const type = (name: string) => types.find((x) => x.name === name)!;
  const entry = (kind: string, name: string, values: string[], more: Partial<LoreEntry> = {}): LoreEntry => {
    const of = type(kind);
    return {
      id: id(),
      typeId: of.id,
      name,
      // The last field of each kind is its secrets: hidden even when the entry isn't.
      fields: values.flatMap((value, i) => (value ? [{ id: id(), label: of.fields[i], value, reveal: { mode: of.fields[i] === t("Secrets") ? ("hidden" as const) : ("inherit" as const) } }] : [])),
      pins: [],
      links: [],
      tags: [],
      dmNote: "",
      reveal: { mode: "everyone" },
      ...more,
    };
  };

  const village = entry(t("Cities"), t("Harrowmere"), [
    t("A fishing village on stilts. For a hundred years its bell has called the boats home through the fog. Three nights ago, it was gone."),
    t("Nobody, since the last reeve sailed out and didn't return. People listen to @[Old Maren]."),
  ]);
  const inn = entry(t("Locations"), t("The Dry Oar"), [t("The only inn, and the only floor in the village that never gets wet."), t("@[Old Maren] behind the counter, @[Tobin Reed] in the corner.")], {
    parentId: village.id,
  });
  const tower = entry(t("Dungeons"), t("The Sunken Chapel"), [t("At low tide, a roof and half a tower stand out of the water."), t("The tide comes back in an hour. The Quiet Choir keeps watch.")], {
    parentId: village.id,
    reveal: { mode: "hidden" },
  });
  const maren = entry(t("NPCs"), t("Old Maren"), [
    t("Innkeeper of The Dry Oar. Has buried two husbands and a boat."),
    t("The Dry Oar"),
    t("The bell back before the winter fleet sails."),
    t("Short sentences. Wipes the same mug the whole time."),
    t("She rang the bell on the night it was taken, and let the thieves in to save her grandson."),
  ]);
  const tobin = entry(t("NPCs"), t("Tobin Reed"), [
    t("A young bell-ringer with nothing left to ring."),
    t("The Dry Oar"),
    t("To be believed: he heard singing under the water."),
    t("Too fast, then not at all."),
    t("He kept the bell's clapper. The Choir can't use the bell without it."),
  ]);
  const choir = entry(
    t("Factions"),
    t("The Quiet Choir"),
    [t("To ring the bell under water and wake what sleeps there."), t("A voice nobody has seen."), "", t("They were the crew of the last reeve's boat.")],
    { reveal: { mode: "hidden" } },
  );
  const quest = entry(t("Quests"), t("Bring back the bell"), [
    t("Find out who took the bell of Harrowmere, and bring it home."),
    t("@[Old Maren]"),
    t("50 gold pieces, and a room at The Dry Oar for life."),
  ]);
  maren.links = [{ id: id(), to: tobin.id, label: t("grandmother of"), reveal: { mode: "hidden" } }];
  choir.links = [{ id: id(), to: village.id, label: t("stole from"), reveal: { mode: "hidden" } }];

  const party = (["fighter", "wizard", "rogue", "cleric"] as const).flatMap((cls, i) => {
    const ref = `${core}:${cls}`;
    if (!reg.getKind(ref, "class")) return [];
    const name = ["Isla Fenn", "Corvin Ash", "Pip Underbridge", "Sister Oriel"][i];
    return [{ ...quickStart(newCharacter(name, base.ruleset), ref, reg), name, campaignId: base.id }];
  });
  // Only the rogue knows her: what one player is told and the others aren't.
  const girl = entry(
    t("NPCs"),
    t("The girl on the pier"),
    [
      t("Barefoot, always at the far end, waving. The others say the pier is empty."),
      village.name,
      t("Someone to walk her home."),
      t("Never answers the question you asked."),
      t("She is the last reeve's daughter. She was on the boat."),
    ],
    { reveal: party.length ? { mode: "characters", ids: [(party[2] ?? party[0]).id] } : { mode: "hidden" } },
  );
  // The bell went three nights ago; the Choir is halfway through its plan.
  const day = (n: number) => ({ year: 312, month: 11, day: n });
  const steps = [
    t("The bell of Harrowmere is gone"),
    t("Strangers in wet robes ask for the bell's clapper"),
    t("@[Tobin Reed] walks into the sea"),
    t("A bell rings under the water, and something answers"),
  ];
  const scheme = { id: id(), name: t("Wake what sleeps below"), entryId: choir.id, steps, done: 2, every: 3, chance: 75, last: day(13) };
  const worldCalendar = {
    ...startingCalendar("ordinary"),
    today: day(14),
    events: [11, 13].map((n, i) => ({ id: id(), date: day(n), title: steps[i], schemeId: scheme.id, entryId: choir.id })),
  };
  const shelf = (item: string, priceCp: number, stock?: number) => {
    const def = reg.getKind(`${core}:${item}`, "item");
    return def ? [{ id: id(), ref: def.ref, name: def.name, notes: "", priceCp, ...(stock ? { stock } : {}) }] : [];
  };
  const foe = (creature: string, count: number) => {
    const def = reg.getKind(`${core}:${creature}`, "creature");
    return def ? [{ id: id(), name: def.name, creatureRef: def.ref, count, notes: "" }] : [];
  };
  const now = new Date().toISOString();

  return Campaign.parse({
    ...base,
    description: t("Fog, cold water and a village that has lost its voice. A short adventure for four new characters."),
    lore: { types, entries: [village, inn, tower, girl, maren, tobin, choir, quest], flags: [] },
    party,
    shops: [
      {
        id: id(),
        name: t("Nets & Needful Things"),
        description: t("Everything smells of tar."),
        open: true,
        buys: 50,
        items: [...shelf("item-rope", 100, 3), ...shelf("item-hooded-lantern", 500, 2), ...shelf("item-potion-of-healing", 5000, 2), ...shelf("item-dagger", 200)],
      },
    ],
    secrets: [
      {
        id: id(),
        title: t("Maren let the thieves in"),
        entryId: maren.id,
        clues: [
          { id: id(), text: t("The bell tower's lock isn't broken."), entryId: village.id },
          { id: id(), text: t("Tobin's bed at the inn is made, but his grandmother says he's ill in it."), entryId: inn.id },
          { id: id(), text: t("A wet robe hangs behind the counter."), entryId: inn.id },
        ],
      },
    ],
    rumours: [
      { id: id(), text: t("The fog has been thicker since the bell went."), truth: "true", date: day(13) },
      { id: id(), text: t("The last reeve's crew came home. Someone heard them singing under the pier."), truth: "partly", date: day(13) },
      { id: id(), text: t("The last reeve sold it for passage south."), truth: "false", date: day(13) },
    ],
    worldCalendar,
    living: { schemes: [scheme], since: day(10) },
    tables: [
      {
        id: id(),
        name: t("In the fog"),
        category: "event",
        rows: [
          t("A boat drifts past. The nets are full, the crew is gone."),
          t("Singing, far below."),
          t("A bell rings once. It can't be the bell."),
          t("Lantern light, and someone calling a name nobody here has."),
        ].map((text) => ({ text })),
      },
    ],
    encounters: [
      {
        id: id(),
        name: t("The Choir at low tide"),
        notes: t("If Tobin's clapper is shown, half of them hesitate for a round."),
        party: true,
        members: [...foe("creature-cultist", 4), ...foe("creature-giant-crab", 1)],
      },
    ],
    prep: { entryIds: [village.id, maren.id, tobin.id], todo: [{ id: id(), text: t("Decide what sleeps under the chapel.") }] },
    zero: { tone: t("A quiet mystery, more eerie than bloody."), expectations: "", limits: [] },
    updatedAt: now,
  });
}
