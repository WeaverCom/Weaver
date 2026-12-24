import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const srd = JSON.parse(readFileSync(new URL("../packs/srd-5-2/pack.json", import.meta.url), "utf8"));

/** A pack for these rules whose subclass belongs to a class of the other edition can't be loaded; the rest must go on. */
const idk = {
  manifest: { schemaVersion: 1, id: "idk", name: "Idk", version: "1.0.0", license: "CC0-1.0", ruleset: "5e-2024", dependencies: { "srd-5-1": "1.0.0" } },
  content: [{ ...srd.content.find((e: { kind: string }) => e.kind === "subclass"), id: "a-path", classRef: "srd-5-1:fighter" }],
};

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 360, height: 740 },
]) {
  test(`one bad pack leaves the others working at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("./");
    if (viewport.width < 768) await page.getByRole("button", { name: "Open menu" }).click();
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("button", { name: /^Packs/ })
      .click();
    await page.locator("input[type=file][multiple]").setInputFiles({ name: "idk.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(idk)) });
    await page
      .getByRole("main")
      .getByRole("button", { name: /^Import( pack| this pack| \d+ packs?)?$/ })
      .click();
    await expect(page.getByText("Some packs were left out")).toBeVisible();
    await expect(page.getByText(/“Idk” can't be used with 5th Edition \(2024 rules\)/)).toBeVisible();
    await expect(page.getByText(/unknown class/)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // The core rules of the same edition are still there.
    await page.goto("./");
    await page.getByRole("button", { name: "New character" }).last().click();
    await expect(page.getByRole("listbox").getByRole("option").first()).toBeVisible();
  });
}
