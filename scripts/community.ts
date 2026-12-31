// Looks after the community list (a checkout of github.com/WeaverCom/community). See docs/MAINTAINING.md.
//
//   npm run community -- check FOLDER            everything in it can be offered, and index.json says so
//   npm run community -- add FOLDER FILE...      adds what people handed in (the .zip Weaver saves, or a pack.json)
//   npm run community -- index FOLDER            writes index.json again, after taking something out
import { existsSync, readFileSync } from "node:fs";
import { addToList, checkList, handedIn, writeIndex } from "./community-lib.ts";

const [what, dir, ...files] = process.argv.slice(2);

async function main() {
  if (!["check", "add", "index"].includes(what) || !dir || (what === "add") !== files.length > 0) throw new Error("usage: npm run community -- check|index FOLDER, or add FOLDER FILE...");
  if (!existsSync(dir)) throw new Error(`${dir} doesn't exist`);
  if (what === "index") return writeIndex(dir);
  if (what === "check") {
    const problems = await checkList(dir);
    if (problems.length) throw new Error(problems.join("\n"));
    console.log("Everything in the list is valid.");
    return;
  }
  const added = await addToList(
    dir,
    files.flatMap((f) => handedIn(new Uint8Array(readFileSync(f)), f)),
  );
  if (!added.length) console.log("Nothing new: all of it is listed already.");
  // What the one who approves it should read.
  for (const { pack, before, findings } of added) {
    const m = pack.manifest;
    const heroes = pack.content.flatMap((e) => (e.kind === "adventure" && Array.isArray(e.campaign.party) ? (e.campaign.party as { name?: string }[]) : []));
    console.log(`\n${m.name} (${m.id} ${m.version}), by ${m.authors.join(", ") || "unknown"}, ${m.license}`);
    if (before) {
      console.log(`  Replaces ${before.manifest.version}.`);
      if (before.manifest.authors.join() !== m.authors.join()) console.log(`  THE AUTHOR CHANGED: it was ${before.manifest.authors.join(", ") || "unknown"}. Make sure it's theirs.`);
    }
    console.log(`  ${pack.content.length} entries, ${JSON.stringify(pack).split("data:image/").length - 1} pictures${heroes.length ? `, heroes: ${heroes.map((h) => h.name).join(", ")}` : ""}`);
    for (const f of findings) console.log(`  Look at ${f.where}: ${f.message}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
