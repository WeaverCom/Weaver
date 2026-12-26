// Adds the licenses of the desktop shell's Rust libraries to dist/licenses.md, from the sources cargo has. Part of the
// desktop build only (beforeBuildCommand in src-tauri/tauri.conf.json); needs cargo.
import { execFileSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

interface Crate {
  id: string;
  name: string;
  version: string;
  license: string | null;
  repository: string | null;
  source: string | null;
  manifest_path: string;
}
interface Metadata {
  packages: Crate[];
  resolve: { root: string; nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[] };
}

const root = fileURLToPath(new URL("..", import.meta.url));
// A universal macOS build is two targets with the same libraries.
const target = process.env.TAURI_ENV_TARGET_TRIPLE?.replace("universal-", "aarch64-");
const args = ["metadata", "--format-version", "1", "--locked", "--manifest-path", join(root, "src-tauri/Cargo.toml"), ...(target ? ["--filter-platform", target] : [])];
const meta = JSON.parse(execFileSync(process.env.CARGO ?? "cargo", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] })) as Metadata;

// What ends up in the app: the shell's dependencies and theirs, without what only builds or tests it.
const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
const used = new Set<string>();
const queue = [meta.resolve.root];
while (queue.length) {
  const id = queue.pop()!;
  if (used.has(id)) continue;
  used.add(id);
  for (const d of nodes.get(id)?.deps ?? []) if (d.dep_kinds.some((k) => k.kind === null)) queue.push(d.pkg);
}

/** The same license text is printed once, under the names of all the libraries that carry it. */
const byText = new Map<string, string[]>();
for (const c of meta.packages.filter((p) => used.has(p.id) && p.source).sort((a, b) => a.name.localeCompare(b.name))) {
  const dir = dirname(c.manifest_path);
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|copyright|unlicense)/i.test(f) && /^[^.]+(\.(md|txt|html)|[-_][\w.-]+)?$/i.test(f));
  const texts = files.flatMap((f) => {
    try {
      return [readFileSync(join(dir, f), "utf8").trim()];
    } catch {
      return []; // a folder named "licenses"
    }
  });
  const title = `${c.name} ${c.version} (${c.license ?? "see its license file"})${c.repository ? `, ${c.repository}` : ""}`;
  for (const text of texts.length ? texts : ["No license file in the published library; the license is the one named above, and its text is at the address."])
    byText.set(text, [...(byText.get(text) ?? []), title]);
}
const count = new Set([...byText.values()].flat()).size;
if (!count) throw new Error("cargo listed no libraries");
const sections = [...byText].map(
  ([text, crates]) => `## ${crates.length > 1 ? `${crates.length} libraries` : crates[0]}\n\n${crates.length > 1 ? `${crates.map((x) => `- ${x}`).join("\n")}\n\n` : ""}${text}\n`,
);
appendFileSync(join(root, "dist/licenses.md"), `\n# Desktop shell libraries\n\n${sections.join("\n")}`);
console.log(`licenses.md: added ${count} Rust libraries (${sections.length} license texts)`);
