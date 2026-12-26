// Checks that the bundled SRD packs contain only System Reference Document material, by comparing them with the
// official Creative Commons PDFs from Wizards of the Coast. CI runs it on every change; it fails when a pack gains
// text that isn't in the SRD (rulebook passages, setting names, references to other books), a word the SRD never uses,
// or the "DM" trademark.
//
//   npm run srd-audit                 downloads the PDFs (into memory) and checks both packs
//   npm run srd-audit -- --pdf DIR    uses PDFs you already have
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const root = new URL("..", import.meta.url).pathname;
const SOURCES = {
  "SRD_CC_v5.1.pdf": "https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf",
  "SRD_CC_v5.2.1.pdf": "https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf",
};
const PACKS = [
  { file: "packs/srd-5-1/pack.json", pdfs: ["SRD_CC_v5.1.pdf"], minCoverage: 0.984 },
  { file: "packs/srd-5-2/pack.json", pdfs: ["SRD_CC_v5.2.1.pdf"], minCoverage: 0.99 },
];
/**
 * Words in the packs that the SRD doesn't print, each looked at and harmless: spellings, plurals and Weaver's own
 * plain words. Any other word the SRD doesn't use fails the check, because that is how a name from a book shows
 * itself. Use the SRD's word instead of adding one here.
 */
const PLAIN_WORDS = new Set(["sledgehammer"]);
/** Never in a bundled pack, unless its own SRD prints it: other books, settings and characters that aren't open content, and the trademark. */
const FORBIDDEN = [
  /player'?s handbook/i,
  /dungeon master'?s guide/i,
  /monster manual/i,
  /\bchapter \d+/i,
  /krynn/i,
  /dragonlance/i,
  /high sorcery/i,
  /takhisis/i,
  /lady of pain/i,
  /forgotten realms/i,
  /faer[uû]n/i,
  /waterdeep/i,
  /greyhawk/i,
  /eberron/i,
  /ravenloft/i,
  /mordenkainen/i,
  /tasha/i,
  /xanathar/i,
  /bigby/i,
  /carrion crawler/i,
  /deck of many things/i,
  /\bDM\b/,
  /\bDMs\b/,
  /dungeon master/i,
  /dungeons (&|and) dragons/i,
];

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const localDir = arg("--pdf");

async function pdfText(data: Uint8Array): Promise<string> {
  const doc = await getDocument({ data: data.slice(), verbosity: 0 }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const items = (await (await doc.getPage(i)).getTextContent()).items as { str?: string; transform?: number[] }[];
    let lastY: number | null = null;
    for (const it of items) {
      const y = it.transform?.[5] ?? 0;
      if (lastY !== null && Math.abs(y - lastY) > 2) out += "\n";
      out += it.str ?? "";
      lastY = y;
    }
    out += "\n";
  }
  return out;
}

const norm = (s: string) =>
  s
    .replace(/-\n(?=[a-z])/g, "")
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[–—−]/g, "-")
    .replace(/\*\*|__|\||#+|`/g, " ")
    .toLowerCase()
    .replace(/[^a-z0-9+/' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const words = (s: string) =>
  s
    .replace(/[‘’ʼ]/g, "'")
    .toLowerCase()
    .match(/[a-zà-ÿ]+(?:'[a-zà-ÿ]+)*/g) ?? [];
const singular = (w: string) => w.replace(/'s$|s$/, "");
/** Every string in an entry, except ids and references. */
const strings = (v: unknown, acc: string[] = []): string[] => {
  if (typeof v === "string") acc.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, acc));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) if (!["id", "ref", "kind", "tags", "category", "choiceOf", "classRef", "featRef", "grantedBy"].includes(k)) strings(x, acc);
  return acc;
};

async function main() {
  // The official PDFs: read from --pdf DIR if given, else downloaded from their fixed public URLs and kept in memory.
  const pdfs = new Map<string, Uint8Array>();
  for (const [name, url] of Object.entries(SOURCES)) {
    if (localDir) {
      pdfs.set(name, new Uint8Array(readFileSync(join(localDir, name))));
      continue;
    }
    console.log(`downloading ${name}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    pdfs.set(name, new Uint8Array(await res.arrayBuffer()));
  }
  // Weaver's own notes (summaries, playstyle hints) are not SRD text and are not checked against it.
  const own = JSON.stringify(JSON.parse(readFileSync(join(root, "scripts/srd-overlay.json"), "utf8"))).toLowerCase();
  let failed = false;
  for (const p of PACKS) {
    const text = (await Promise.all(p.pdfs.map((f) => pdfText(pdfs.get(f)!))))
      .join("\n")
      .replace(/\u00ad/g, "-")
      .replace(/[‐‑]/g, "-");
    const printed = norm(text).split(" ");
    const srd = new Set(printed.map((_, i) => printed.slice(i, i + 5).join(" ")));
    // A word split over two lines counts both joined and in its parts.
    const known = new Set([text, text.replace(/-+\s*\n\s*/g, ""), text.replace(/-+/g, ""), own].flatMap(words).flatMap((w) => [w, singular(w)]));
    const pack = JSON.parse(readFileSync(join(root, p.file), "utf8")) as { manifest: { id: string }; content: { name: string }[] };
    const problems: string[] = [];
    let sentences = 0,
      matched = 0;
    for (const e of pack.content) {
      for (const s of strings(e)) {
        for (const w of words(s)) if (w.length > 2 && !known.has(w) && !known.has(singular(w)) && !PLAIN_WORDS.has(w)) problems.push(`${e.name}: "${w}" is not a word the SRD uses`);
        for (const re of FORBIDDEN) if (re.test(s) && !re.test(text)) problems.push(`${e.name}: contains "${s.match(re)![0]}"`);
        for (const sent of s.split(/(?<=[.!?:])\s+|\n+/)) {
          const w = norm(sent).split(" ").filter(Boolean);
          if (w.length < 8 || own.includes(sent.toLowerCase().slice(0, 40))) continue;
          let n = 0,
            hit = 0;
          for (let i = 0; i + 5 <= w.length; i++) {
            n++;
            if (srd.has(w.slice(i, i + 5).join(" "))) hit++;
          }
          sentences++;
          if (hit / n >= 0.5) matched++;
        }
      }
    }
    const coverage = matched / sentences;
    const line = `${pack.manifest.id}: ${(coverage * 100).toFixed(1)}% of ${sentences} sentences match the SRD (minimum ${p.minCoverage * 100}%)`;
    if (coverage < p.minCoverage) problems.unshift(`only ${line}`);
    if (problems.length) {
      failed = true;
      console.error(`✗ ${line}`);
      for (const x of [...new Set(problems)].slice(0, 40)) console.error(`    ${x}`);
    } else console.log(`✓ ${line}, no forbidden terms`);
  }
  if (failed) {
    console.error("\nThe bundled packs must contain only SRD material (see docs/ARCHITECTURE.md). Put other content in a private pack.");
    process.exit(1);
  }
}

await main();
