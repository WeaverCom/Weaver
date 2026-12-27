import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * The builder's picker (species, background, class) splits a long list into pages that each fit whole above
 * the pager, without scrolling. Made-up books with short and long titles and blurbs stress it: every page
 * must fit, none may sit half empty, and the page count must hold still while turning pages.
 */
const srd = JSON.parse(readFileSync(new URL("../packs/srd-5-2/pack.json", import.meta.url), "utf8"));
const species = srd.content.filter((e: { kind: string }) => e.kind === "species").slice(0, 3);
const words = "Wanderers of misty hills who keep old songs alive and trade in salt, stories and stubborn hope".split(" ");

function book(n: number) {
  const { attribution: _a, ...manifest } = srd.manifest;
  const longTitle = n % 3 === 0;
  return {
    manifest: {
      ...manifest,
      id: `test-book-${n}`,
      name: longTitle ? `Test Book ${n}: A Very Long Title That Wraps Onto Two Lines (TB${n})` : `Test Book ${n}`,
      version: "1.0.0",
      authors: ["Weaver tests"],
      description: "Made-up species for testing.",
    },
    content: Array.from({ length: 4 + (n % 3) }, (_, k) => {
      const base = species[k % species.length];
      return {
        ...base,
        id: `folk-${n}-${k}`,
        name: (n + k) % 4 === 0 ? `Folk ${n}-${k} of the Endless Winding Caverns Below` : `Folk ${n}-${k}`,
        summary: `${words.slice(0, 3 + ((n * 7 + k * 5) % words.length)).join(" ")}.`,
      };
    }),
  };
}

async function importBooks(page: Page, count: number) {
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Packs/ })
    .click();
  await page
    .locator("input[type=file][multiple]")
    .setInputFiles(Array.from({ length: count }, (_, i) => ({ name: `test-book-${i + 1}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(book(i + 1))) })));
  await page.getByRole("button", { name: /^Import \d+ packs?$/ }).click();
  // The button says "Importing…" until every pack is saved: leaving before that loses the rest.
  await expect(page.getByRole("button", { name: /^Import(ing…| \d+ packs?)$/ })).toHaveCount(0);
}

/** The listbox's options as laid out: how far the last one is from the bottom (negative: it runs past). */
const layout = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector<HTMLElement>("[role=listbox]")!.getBoundingClientRect();
    const options = [...document.querySelectorAll<HTMLElement>("[role=listbox] [role=option]")].map((o) => o.getBoundingClientRect());
    const tallest = Math.max(...options.map((o) => o.height));
    return { gap: box.bottom - (options.at(-1)?.bottom ?? box.top), tallest, pager: document.querySelector("nav[aria-label=Pages] span")?.textContent ?? "" };
  });

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1200, height: 660 },
]) {
  test(`picker pages fit whole at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.goto("./");
    await importBooks(page, 9);
    await page.goto("./");
    await page.getByRole("button", { name: "New character" }).last().click();
    await page.getByRole("listbox").waitFor();
    // Pick one, then "Change": the list comes back (it wasn't on screen when the picker first measured).
    await page.getByRole("option").first().click();
    await page.getByRole("button", { name: /^Choose / }).click();
    await page.getByRole("button", { name: "Change", exact: true }).click();
    await page.getByRole("listbox").waitFor();
    const first = await layout(page);
    const total = Number(/of (\d+)/.exec(first.pager)?.[1]);
    expect(total).toBeGreaterThan(3);
    for (let n = 1; n <= total; n++) {
      const l = await layout(page);
      expect(l.pager, "the page count holds still").toBe(`Page ${n} of ${total}`);
      expect(l.gap, `page ${n}: nothing runs past the bottom`).toBeGreaterThanOrEqual(-1.5);
      // Not half empty: the next option (and maybe its book's heading) wouldn't have fitted.
      if (n < total) expect(l.gap, `page ${n}: no big empty space`).toBeLessThan(l.tallest + 60);
      if (n < total) await page.getByRole("button", { name: "Next page" }).click();
    }
  });
}
