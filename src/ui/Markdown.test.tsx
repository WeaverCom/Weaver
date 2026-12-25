import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown, Written } from "./Markdown";

const html = (s: string) => renderToStaticMarkup(<Markdown text={s} />);

describe("Markdown", () => {
  it("renders emphasis, code and safe links", () => {
    const out = html("**Bold** and *it* with `a*b*c` and [SRD](https://example.com) but [bad](javascript:alert(1))");
    expect(out).toContain("<strong");
    expect(out).toContain("<em>it</em>");
    expect(out).toContain(">a*b*c</code>");
    expect(out).toContain('href="https://example.com"');
    expect(out).not.toContain("javascript:");
  });
  it("never passes HTML through", () => {
    expect(html("<img src=x onerror=alert(1)>")).toContain("&lt;img");
  });
  it("keeps every line of what a person wrote, and shows references by name", () => {
    const out = renderToStaticMarkup(<Written text={"First line\nSecond **line** in @[Mill]\n- One\n- Two"} />);
    expect(out).toMatch(/First line<br\/>Second <strong[^>]*>line<\/strong>/);
    expect(out).toContain(">Mill</span>");
    expect(out).not.toContain("@[");
    expect(out.match(/<li/g)).toHaveLength(2);
  });
  it("keeps snake_case words intact", () => {
    expect(html("use propose_choice_now here")).not.toContain("<em>");
  });
  it("renders headings, lists, nested lists, quotes, code and tables", () => {
    const out = html(["## Options", "", "1. First", "   - nested", "2. Second", "", "> quoted", "", "```", "x = 1", "```", "", "| A | B |", "|---|---|", "| 1 | 2 |"].join("\n"));
    expect(out).toContain('role="heading"');
    expect(out).toMatch(/<ol[^>]*>.*<ul[^>]*>.*nested.*<\/ul>.*Second.*<\/ol>/s);
    expect(out).toContain("<blockquote");
    expect(out).toContain("<pre");
    expect(out).toContain("<th");
    expect(out).toContain("<td");
  });
});
