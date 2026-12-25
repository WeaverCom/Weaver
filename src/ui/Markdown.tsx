import type { ReactNode } from "react";
import { cx } from "./kit";
import { MentionText } from "./mentions";
import { splitMentions } from "../core/mentions";

/**
 * A small Markdown renderer for assistant replies and house rules. It builds React elements and never injects HTML,
 * so replies that quote pack content stay inert. Covers what chat models actually write: headings,
 * paragraphs, bullet and numbered lists (nested by indent), quotes, code blocks, tables, rules,
 * and inline bold, italic, strikethrough, code and links. Anything else shows as plain text.
 */
export function Markdown({ text, className }: { text: string; className?: string }) {
  return <div className={cx("md flex flex-col gap-2.5", className)}>{blocks(text.replace(/\r\n?/g, "\n").split("\n"), "b")}</div>;
}

/** Text a person typed (house rules): the same marks, and every line stays a line of its own. */
export const Written = ({ text, className }: { text: string; className?: string }) => <Markdown text={text.replace(/\r?\n/g, "  \n")} className={className} />;

/** Plain words, with references to the world and the rules ("@[Mill]") as links. */
const words = (s: string, key: string): ReactNode => (splitMentions(s).some((p) => typeof p !== "string") ? <MentionText key={key} text={s} /> : s);

const indentOf = (s: string) => s.match(/^ */)![0].length;
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const isRule = (s: string) => /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(s);
const isFence = (s: string) => /^\s*(```|~~~)/.test(s);
const isTableSep = (s: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(s);
const cells = (s: string) =>
  s
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

function blocks(lines: string[], key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  const k = () => `${key}-${out.length}`;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    // Code fence.
    if (isFence(line)) {
      const fence = line.trim().slice(0, 3);
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++]);
      i++;
      out.push(
        <pre key={k()} className="overflow-x-auto rounded-md border border-line bg-sunken px-3 py-2 font-mono text-sm leading-relaxed">
          <code>{body.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    // Heading.
    const h = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      const size = h[1].length <= 1 ? "text-xl" : h[1].length === 2 ? "text-lg" : "text-base";
      out.push(
        <p key={k()} role="heading" aria-level={Math.min(6, h[1].length + 2)} className={cx("font-serif font-bold leading-snug", size)}>
          {inline(h[2], k())}
        </p>,
      );
      i++;
      continue;
    }
    if (isRule(line)) {
      out.push(<hr key={k()} className="border-line" />);
      i++;
      continue;
    }
    // Table: a header row followed by a separator row.
    if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
      out.push(
        <div key={k()} className="overflow-x-auto rounded-md border border-line">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-sunken">
              <tr>
                {head.map((c, j) => (
                  <th key={j} className="border-b border-line px-2.5 py-1.5 text-left font-bold">
                    {inline(c, `${k()}h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-t border-line first:border-t-0">
                  {head.map((_, j) => (
                    <td key={j} className="px-2.5 py-1.5 align-top">
                      {inline(r[j] ?? "", `${k()}r${ri}c${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    // Quote.
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push(
        <blockquote key={k()} className="flex flex-col gap-2 border-l-2 border-gold/70 pl-3 text-ink-soft italic">
          {blocks(body, k())}
        </blockquote>,
      );
      continue;
    }
    // List: items at the first item's indent; deeper lines belong to the item above.
    const first = line.match(LIST);
    if (first) {
      const base = first[1].length;
      const ordered = /\d/.test(first[2]);
      const start = ordered ? parseInt(first[2], 10) : undefined;
      const items: string[][] = [];
      while (i < lines.length) {
        const l = lines[i];
        const m = l.match(LIST);
        if (m && m[1].length === base && /\d/.test(m[2]) === ordered) {
          items.push([m[3]]);
          i++;
        } else if (l.trim() && indentOf(l) > base && items.length) {
          items[items.length - 1].push(l.slice(Math.min(indentOf(l), base + 2)));
          i++;
        } else if (!l.trim() && i + 1 < lines.length && (indentOf(lines[i + 1]) > base || lines[i + 1].match(LIST)?.[1].length === base)) {
          i++; // a blank line inside a loose list
        } else break;
      }
      const List = ordered ? "ol" : "ul";
      out.push(
        <List key={k()} start={start !== 1 ? start : undefined} className={cx("flex flex-col gap-1 pl-5", ordered ? "list-decimal" : "list-disc", "marker:text-ink-soft")}>
          {items.map((it, j) => (
            <li key={j} className="pl-0.5">
              {it.length === 1 ? inline(it[0], `${k()}i${j}`) : <div className="flex flex-col gap-1">{blocks(it, `${k()}i${j}`)}</div>}
            </li>
          ))}
        </List>,
      );
      continue;
    }
    // Paragraph: runs until a blank line or another block starts.
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !(para.length && (isFence(lines[i]) || /^\s{0,3}#{1,6}\s/.test(lines[i]) || /^\s*>/.test(lines[i]) || LIST.test(lines[i]) || isRule(lines[i]))))
      para.push(lines[i++]);
    out.push(
      <p key={k()} className="leading-relaxed">
        {para.flatMap((p, j) => {
          // Two trailing spaces or a backslash end a line with a hard break.
          const hard = /( {2,}|\\)$/.test(p);
          const body = inline(p.replace(/( {2,}|\\)$/, "").trim(), `${k()}l${j}`);
          return j < para.length - 1 ? [...body, hard ? <br key={`br${j}`} /> : " "] : body;
        })}
      </p>,
    );
  }
  return out;
}

// Inline: code first (its contents are literal), then links, then emphasis.
const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\[([^\]]+)\]\((\S+?)(?:\s+"[^"]*")?\)|<(https?:\/\/[^>\s]+)>|(\*\*|__)(?=\S)([\s\S]*?\S)\6|~~(?=\S)([\s\S]*?\S)~~|(\*|_)(?=\S)([\s\S]*?\S)\9(?![*_\w])/g;

function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of s.matchAll(INLINE)) {
    const at = m.index!;
    // Underscores inside words (snake_case) are not emphasis.
    if (m[9] === "_" && at > 0 && /\w/.test(s[at - 1])) continue;
    if (at > last) out.push(words(s.slice(last, at), `${key}-t${n}`));
    const k = `${key}-${n++}`;
    if (m[1])
      out.push(
        <code key={k} className="rounded bg-sunken px-1 py-0.5 font-mono text-[0.9em]">
          {m[2].replace(/^ (.*) $/, "$1")}
        </code>,
      );
    else if (m[3]) out.push(link(m[4], inline(m[3], k), k));
    else if (m[5]) out.push(link(m[5], m[5], k));
    else if (m[6])
      out.push(
        <strong key={k} className="font-bold">
          {inline(m[7], k)}
        </strong>,
      );
    else if (m[8]) out.push(<s key={k}>{inline(m[8], k)}</s>);
    else out.push(<em key={k}>{inline(m[10], k)}</em>);
    last = at + m[0].length;
  }
  if (last < s.length) out.push(words(s.slice(last), `${key}-end`));
  return out;
}

/** Only web links become clickable; anything else (javascript:, file paths...) stays as text. */
function link(href: string, label: ReactNode, key: string): ReactNode {
  if (!/^https?:\/\//i.test(href)) return <span key={key}>{label}</span>;
  return (
    <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="text-indigo underline underline-offset-2 hover:text-indigo/80">
      {label}
    </a>
  );
}
