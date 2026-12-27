import { afterAll, describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { sharedCampaign } from "../core/campaign";
import { allPendingChoices } from "../core/choices";
import { splitMentions } from "../core/mentions";
import { ContentRegistry } from "../core/registry";
import { Pack } from "../core/schema";
import { setLocale } from "../i18n";
import { sampleCampaign } from "./sampleCampaign";

globalThis.document ??= { documentElement: {} } as Document;
const reg = ContentRegistry.from([Pack.parse(srd)]);

describe.each(["en", "pt", "es"] as const)("the sample campaign (%s)", (locale) => {
  afterAll(() => setLocale("en"));
  it("is ready to play: finished characters, a stocked shop, a fight, and names that lead somewhere", async () => {
    await setLocale(locale);
    const c = sampleCampaign(() => reg);
    expect(c.party).toHaveLength(4);
    for (const hero of c.party) expect(allPendingChoices(hero, reg).map((p) => p.label)).toEqual([]);
    expect(c.shops[0].items).toHaveLength(4);
    expect(c.encounters[0].members).toHaveLength(2);
    const names = new Set(c.lore.entries.map((e) => e.name));
    for (const e of c.lore.entries) for (const f of e.fields) for (const part of splitMentions(f.value)) if (typeof part !== "string") expect(names, f.value).toContain(part.name);
    // What the GM keeps to themselves doesn't go to players.
    const shared = JSON.stringify(sharedCampaign(c));
    for (const f of c.lore.entries.flatMap((e) => e.fields)) if (f.reveal.mode === "hidden") expect(shared).not.toContain(JSON.stringify(f.value));
    expect(shared).not.toContain(c.secrets[0].title);
  });
});
