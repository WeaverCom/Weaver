// Checks every pack in the repository the way the app would: schema, references against the bundled core
// packs, the authoring rules of its ruleset, and the security scan used on import. Fails on any error or
// blocking finding, so CI catches a broken or unsafe pack before it ships.
// Run with: npm run validate:packs [-- extra/pack.json ...]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { validatePack } from "../src/core/authoring.ts";
import { scanPack } from "../src/core/packSecurity.ts";
import { Pack } from "../src/core/schema.ts";

const root = new URL("..", import.meta.url).pathname;
const find = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? find(f) : n === "pack.json" ? [f] : [];
  });

const files = [...find(join(root, "packs")), ...find(join(root, "examples")), ...process.argv.slice(2)];
const parsed = files.map((f) => ({ f, raw: JSON.parse(readFileSync(f, "utf8")) as unknown }));
const cores = parsed.flatMap(({ raw }) => {
  const r = Pack.safeParse(raw);
  return r.success && r.data.manifest.id.startsWith("srd-") ? [r.data] : [];
});

let failed = 0;
for (const { f, raw } of parsed) {
  const name = f.replace(root, "");
  const report = validatePack(raw, cores);
  const pack = Pack.safeParse(raw);
  const bundled = name.startsWith("packs/");
  const blocks = pack.success ? scanPack(pack.data, { bundled }).filter((x) => x.severity === "block") : [];
  const problems = [...report.errors, ...blocks.map((b) => `security: ${b.where}: ${b.message}`)];
  if (problems.length) {
    failed++;
    console.error(`✗ ${name}`);
    for (const p of problems.slice(0, 30)) console.error(`    ${p}`);
  } else {
    console.log(`✓ ${name}${report.warnings.length ? ` (${report.warnings.length} suggestions)` : ""}`);
  }
}
if (failed) {
  console.error(`\n${failed} of ${files.length} packs have problems.`);
  process.exit(1);
}
console.log(`\nAll ${files.length} packs are valid.`);
