// Checks that the bundled SRD packs contain only System Reference Document material, by comparing them with the
// official Creative Commons PDFs from Wizards of the Coast. CI runs it on every change; it fails when a pack gains
// text that isn't in the SRD (rulebook passages, setting names, references to other books) or the "DM" trademark.
//
//   npm run srd-audit                 downloads the PDFs into .cache/srd (once) and checks both packs
//   npm run srd-audit -- --pdf DIR    uses PDFs you already have
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const root = new URL("..", import.meta.url).pathname;
const SOURCES = {
  "SRD_CC_v5.1.pdf": "https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf",
  "SRD_CC_v5.2.1.pdf": "https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf",
};
const PACKS = [
  { file: "packs/srd-5-1/pack.json", pdfs: ["SRD_CC_v5.1.pdf"], minCoverage: 0.97 },
  { file: "packs/srd-5-2/pack.json", pdfs: ["SRD_CC_v5.2.1.pdf"], minCoverage: 0.98 },
];
/** Never in a bundled pack: other books, settings and characters that aren't open content, and the trademark. */
const FORBIDDEN = [
  /player'?s handbook/i, /dungeon master'?s guide/i, /monster manual/i, /\bchapter \d+/i,
  /krynn/i, /dragonlance/i, /high sorcery/i, /takhisis/i, /lady of pain/i, /forgotten realms/i, /faer[uû]n/i,
  /waterdeep/i, /greyhawk/i, /eberron/i, /ravenloft/i, /mordenkainen/i, /tasha/i, /xanathar/i, /bigby/i,
  /\bDM\b/, /\bDMs\b/, /dungeon master/i, /dungeons (&|and) dragons/i,
];

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const pdfDir = arg("--pdf") ?? join(root, ".cache/srd");

async function pdfText(file: string): Promise<string> {
  const doc = await getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise;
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

const norm = (s: string) => s.replace(/-\n(?=[a-z])/g, "").replace(/[‘’ʼ]/g, "'").replace(/[–—−]/g, "-")
  .replace(/\*\*|__|\||#+|`/g, " ").toLowerCase().replace(/[^a-z0-9+/' ]+/g, " ").replace(/\s+/g, " ").trim();
/** Every string in an entry, except ids and references. */
const strings = (v: unknown, acc: string[] = []): string[] => {
  if (typeof v === "string") acc.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, acc));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!["id", "ref", "kind", "tags", "classRef", "featRef", "grantedBy"].includes(k)) strings(x, acc);
  return acc;
};

async function main() {
  mkdirSync(pdfDir, { recursive: true });
  for (const [name, url] of Object.entries(SOURCES)) {
    const file = join(pdfDir, name);
    if (existsSync(file)) continue;
    console.log(`downloading ${name}`);
    // A fixed public URL (Wizards of the Coast / D&D Beyond), written only to the cache folder, and only if the
    // file isn't there yet ("wx" fails instead of overwriting).
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    try {
      writeFileSync(file, Buffer.from(await res.arrayBuffer()), { flag: "wx" });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  // Weaver's own notes (summaries, playstyle hints) are not SRD text and are not checked against it.
  const own = JSON.stringify(JSON.parse(readFileSync(join(root, "scripts/srd-overlay.json"), "utf8"))).toLowerCase();
  let failed = false;
  for (const p of PACKS) {
    const srd = " " + norm((await Promise.all(p.pdfs.map((f) => pdfText(join(pdfDir, f))))).join("\n")) + " ";
    const pack = JSON.parse(readFileSync(join(root, p.file), "utf8")) as { manifest: { id: string }; content: { name: string }[] };
    const problems: string[] = [];
    let sentences = 0, matched = 0;
    for (const e of pack.content) {
      for (const s of strings(e)) {
        for (const re of FORBIDDEN) if (re.test(s)) problems.push(`${e.name}: contains "${s.match(re)![0]}"`);
        for (const sent of s.split(/(?<=[.!?:])\s+|\n+/)) {
          const w = norm(sent).split(" ").filter(Boolean);
          if (w.length < 8 || own.includes(sent.toLowerCase().slice(0, 40))) continue;
          let n = 0, hit = 0;
          for (let i = 0; i + 5 <= w.length; i++) { n++; if (srd.includes(" " + w.slice(i, i + 5).join(" ") + " ")) hit++; }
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
