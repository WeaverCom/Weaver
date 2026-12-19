// Writes a sample backup (two characters, a campaign) with the code of a Weaver source tree, for the tests
// that check every saved format still opens (src/core/versions.test.ts).
//
//   npm run format-sample -- <file>                 this tree, e.g. on release: weaver-<version>-backup.json
//   npm run format-sample -- <file> <source tree>   an older release checked out elsewhere (git archive <tag>)
//
// Ids and dates are fixed and the "random" choices seeded, so the same code writes the same file.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [outArg, rootArg] = process.argv.slice(2);
if (!outArg) {
  console.error("usage: npm run format-sample -- <file> [source tree]");
  process.exit(1);
}
const root = resolve(rootArg ?? new URL("..", import.meta.url).pathname);
const out = resolve(outArg);

const { newCharacter } = await import(`${root}/src/core/character.ts`);
const { quickStart } = await import(`${root}/src/core/quickstart.ts`);
const { ContentRegistry } = await import(`${root}/src/core/registry.ts`);
const { Pack } = await import(`${root}/src/core/schema.ts`);
const { newCampaign } = await import(`${root}/src/core/campaign.ts`);
const { makeBackup } = await import(`${root}/src/core/backup.ts`);

let seed = 7;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const AT = "2026-12-01T10:00:00.000Z";
// biome-ignore lint/suspicious/noExplicitAny: records from whichever release's code made them
const fixed = (c: any) => ({ ...c, createdAt: AT, updatedAt: AT });

const characters = [];
for (const [ruleset, pack, cls, name] of [
  ["5e-2024", "srd-5-2", "wizard", "Aria Vell"],
  ["5e-2014", "srd-5-1", "fighter", "Brom Ironhand"],
] as const) {
  const reg = ContentRegistry.from([Pack.parse(JSON.parse(readFileSync(`${root}/packs/${pack}/pack.json`, "utf8")))]);
  let c = quickStart(newCharacter(name, ruleset), `${pack}:${cls}`, reg, rand);
  c = { ...c, name, story: { ...c.story, backstory: "Grew up by the river.", personality: "Curious." } };
  characters.push(fixed(c));
}
const campaign = { ...newCampaign("Fixture campaign", "5e-2024"), id: "fixture0-campaign", createdAt: AT, updatedAt: AT };
// Random ids (characters, inventory entries…) become numbered ones, the same each time, references kept.
const ids = new Map<string, string>();
const text = JSON.stringify({ ...makeBackup(characters, [campaign], []), createdAt: AT }, null, 2).replace(
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
  (id) => ids.get(id) ?? (ids.set(id, `00000000-0000-4000-8000-${String(ids.size + 1).padStart(12, "0")}`), ids.get(id)!),
);
writeFileSync(out, `${text}\n`);
console.log(`wrote ${out}`);
