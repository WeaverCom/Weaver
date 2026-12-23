/**
 * Finds interface text written straight into the components, without t(): it would stay in English in every
 * language. Looks at text between tags, at the attributes people read or hear, and at notifications.
 * Used by the translation tests.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parseSync } from "vite";

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

const READ = new Set(["aria-label", "title", "placeholder", "label", "hint", "alt", "body", "action", "alternative"]);
const WORD = /[A-Za-z]{3,}/;
/** File names, addresses, code, keys and drawings: the same in every language. */
const SAME_EVERYWHERE = [/^\s*\(?Ctrl\b/, /https?:\/\//, /\.(json|md|com)\b/, /^[\w-]+\/[\w/-]*$/, /^SHA-256$/, /&nbsp;/, /^const firebaseConfig/];
/** Pictures' own lettering, a sample name, the example id, and class names under a key we read. */
const ALLOWED = new Set(["Thalia Brightwater", "64 hex digits", "my-homebrew", "WEAVER POST", "LOCK ◉ 99%", "SYS//ONLINE", "Action", "border-t-indigo"]);

const children = (n: Node): Node[] =>
  Object.values(n).flatMap((v) => (Array.isArray(v) ? v.filter((x): x is Node => !!x && typeof x === "object" && "type" in x) : v && typeof v === "object" && "type" in v ? [v as Node] : []));

/** Texts an expression can give, leaving out calls (t(...) among them), comparisons and nested elements. */
function texts(n: Node): string[] {
  if (/^JSX(Element|Fragment)$|^CallExpression$|Function/.test(n.type) || n.type === "MemberExpression") return [];
  if (n.type === "BinaryExpression" && /[=<>]/.test(String(n.operator))) return [];
  if (n.type === "ConditionalExpression") return [n.consequent as Node, n.alternate as Node].flatMap(texts);
  if (n.type === "Literal") return typeof n.value === "string" ? [n.value] : [];
  if (n.type === "TemplateLiteral") return [...(n.quasis as { value: { cooked: string } }[]).map((q) => q.value.cooked), ...(n.expressions as Node[]).flatMap(texts)];
  return children(n).flatMap(texts);
}

function inFile(path: string, name: string): string[] {
  const src = readFileSync(path, "utf8");
  const found: string[] = [];
  const add = (n: Node, all: string[]) => {
    for (const s of all.map((x) => x.replace(/\s+/g, " ").trim()))
      if (WORD.test(s) && !ALLOWED.has(s) && !SAME_EVERYWHERE.some((r) => r.test(s))) found.push(`${name}:${src.slice(0, n.start).split("\n").length}: ${s}`);
  };
  const visit = (n: Node, parent?: Node) => {
    const key = (n.key ?? n.name) as { name?: string; value?: string } | undefined;
    if (n.type === "JSXText") add(n, [n.value as string]);
    else if (n.type === "JSXExpressionContainer" && parent && /^JSX(Element|Fragment)$/.test(parent.type)) add(n, texts(n.expression as Node));
    else if ((n.type === "JSXAttribute" || n.type === "Property") && n.value && READ.has(key?.name ?? key?.value ?? "")) add(n, texts(n.value as Node));
    else if (n.type === "CallExpression" && /^toast(\.\w+)?$/.test(src.slice((n.callee as Node).start, (n.callee as Node).end))) add(n, (n.arguments as Node[]).slice(0, 1).flatMap(texts));
    for (const c of children(n)) visit(c, n);
  };
  visit(parseSync(path, src).program as unknown as Node);
  return found;
}

/** "file:line: text" for each one. The guides are whole texts per language, and components/ui is shadcn's. */
export function untranslated(src: string): string[] {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const path = join(dir, f);
      if (statSync(path).isDirectory()) return path === join(src, "components") ? [] : files(path);
      return /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f) ? [path] : [];
    });
  return files(src).flatMap((f) => inFile(f, relative(src, f)));
}
