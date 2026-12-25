import { describe, expect, it } from "vitest";
import srd52 from "../../packs/srd-5-2/pack.json";
import { applyProposal, Proposal } from "../agent/apply";
import { campaignFile, newCampaign, parseCampaignFile, type Campaign } from "./campaign";
import { newCharacter, totalLevel, type Character } from "./character";
import { offeredTo, ruleBreaks, ruleFor } from "./contentRules";
import { dropClass, dropSubclass } from "./levelDown";
import { choicesToMake } from "./mixing";
import { quickStart } from "./quickstart";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd52)]);
const P = "srd-5-2:";

function camp(rules: Record<string, "banned" | "required">, patch: Partial<Campaign["rules"]> = {}): Campaign {
  const c = newCampaign("Rules", "5e-2024");
  const entries = Object.fromEntries(Object.entries(rules).map(([id, r]) => [P + id, ruleFor(reg.get(P + id)!, r)!]));
  return { ...c, rules: { ...c.rules, entries, ...patch } };
}
const someone = (patch: Partial<Character> = {}): Character => ({ ...newCharacter("Mira", "5e-2024"), ...patch });
const ids = (list: { id: string }[]) => list.map((e) => e.id);

describe("what lists offer", () => {
  it("leaves out what's not allowed, which still resolves", () => {
    const r = offeredTo(reg, someone(), camp({ wizard: "banned", elf: "banned", fireball: "banned" }));
    expect(ids(r.all("class"))).not.toContain("wizard");
    expect(ids(r.all("class"))).toContain("bard");
    expect(ids(r.all("species"))).not.toContain("elf");
    expect(r.search("fireball", "spell").map((e) => e.id)).not.toContain("fireball");
    expect(r.get(`${P}wizard`)?.name).toBe("Wizard");
    expect(ids(r.known("class"))).toContain("wizard");
    // The packs themselves are untouched.
    expect(ids(reg.all("class"))).toContain("wizard");
  });

  it("offers only the required ones of a kind", () => {
    const k = camp({ elf: "required", dwarf: "required", wizard: "required" });
    expect(ids(offeredTo(reg, someone(), k).all("species")).sort()).toEqual(["dwarf", "elf"]);
    expect(ids(offeredTo(reg, someone(), k).all("class"))).toEqual(["wizard"]);
    // Once a class is there, others can join it.
    expect(ids(offeredTo(reg, someone({ classes: [{ classRef: `${P}wizard`, level: 1 }] }), k).all("class"))).toContain("bard");
  });

  it("a required subclass only limits its own class", () => {
    const [a, b] = reg.all("subclass");
    const r = offeredTo(reg, someone(), camp({ [a.id]: "required" }));
    expect(r.subclassesOf(P + a.classRef.replace(P, "")).map((s) => s.ref)).toEqual([a.ref]);
    expect(r.all("subclass").map((s) => s.ref)).toContain(b.ref);
  });

  it("changes nothing outside a campaign, or without rules", () => {
    expect(offeredTo(reg, someone(), undefined)).toBe(reg);
    expect(offeredTo(reg, someone(), camp({}))).toBe(reg);
  });
});

describe("characters that go against the rules", () => {
  const wizard = quickStart(someone(), `${P}wizard`, reg);

  it("have to choose again, unless the GM made an exception", () => {
    const k = camp({ wizard: "banned" });
    expect(choicesToMake(wizard, reg, { ...k, rules: { ...k.rules, entries: {} } })).toEqual([]);
    expect(choicesToMake(wizard, reg, k)).toEqual([{ id: `ruled-out:${P}wizard`, section: "classes", label: "Wizard isn't allowed in this campaign: choose something else" }]);
    const kind = { ...k, mixes: { [wizard.id]: { [`${P}wizard`]: "approved" as const } } };
    expect(choicesToMake(wizard, reg, kind)).toEqual([]);
    expect(ruleBreaks(wizard, reg, kind).map((b) => b.excepted)).toEqual([true]);
    // So they can go on in that class.
    expect(ids(offeredTo(reg, wizard, kind).all("class"))).toContain("wizard");
  });

  it("need a required class, species or background", () => {
    const other = reg.all("species").find((s) => s.ref !== wizard.speciesRef)!;
    const k = camp({ bard: "required", druid: "required", [other.id]: "required" });
    expect(choicesToMake(wizard, reg, k).map((x) => [x.section, x.label])).toEqual([
      ["basics", expect.stringContaining("isn't allowed")],
      ["classes", "This campaign asks for levels in Bard or Druid"],
    ]);
  });

  it("can't use an ability score method the GM left out", () => {
    const k = camp({}, { abilityMethods: ["point-buy"] });
    expect(choicesToMake(wizard, reg, k).map((x) => x.id)).toEqual(["ruled-out:rule:abilities"]);
  });

  it("aren't held to it for items: the GM may have handed one out", () => {
    const item = reg.all("item")[0];
    const c = { ...wizard, inventory: [...wizard.inventory, { ...wizard.inventory[0], id: "x", ref: item.ref }] };
    expect(ruleBreaks(c, reg, camp({ [item.id]: "banned" }))).toEqual([]);
  });

  it("can drop the class or subclass, with what it gave", () => {
    const sub = reg.subclassesOf(`${P}wizard`)[0];
    const five = { ...wizard, classes: [{ classRef: `${P}wizard`, level: 5, subclassRef: sub.ref }], levelLog: Array(5).fill(`${P}wizard`) };
    const noSub = dropSubclass(five, `${P}wizard`, reg);
    expect(noSub.classes).toEqual([{ classRef: `${P}wizard`, level: 5, subclassRef: undefined }]);
    expect(noSub.spells.length).toBe(five.spells.length);
    const none = dropClass(five, `${P}wizard`, reg);
    expect(totalLevel(none)).toBe(0);
    expect(none.spells.filter((s) => s.source === `${P}wizard`)).toEqual([]);
  });
});

it("the assistant can't propose what's not allowed", () => {
  const r = offeredTo(reg, someone(), camp({ wizard: "banned" }));
  expect(() => applyProposal(someone(), r, Proposal.parse({ kind: "level-up", ref: `${P}wizard` }))).toThrow(/doesn't allow Wizard/);
  expect(totalLevel(applyProposal(someone(), r, Proposal.parse({ kind: "level-up", ref: `${P}bard` })))).toBe(1);
});

it("the rules reach the players with the campaign", () => {
  const k = camp({ wizard: "banned", elf: "required" });
  expect(parseCampaignFile(campaignFile(k)).rules.entries).toEqual(k.rules.entries);
});
