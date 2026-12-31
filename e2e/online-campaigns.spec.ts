// Campaigns from the online lists: found, added with the packs they need after a yes, and started.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { listingOf } from "../src/core/listing";
import { COMMUNITY_LIST } from "../src/core/registryClient";

test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });

const HUB = COMMUNITY_LIST.replace("index.json", "");
const starters = JSON.parse(readFileSync(new URL("../examples/packs/table-starters/pack.json", import.meta.url), "utf8"));
const campaign = (id: string, name: string, dependencies: Record<string, string>, more: Record<string, unknown> = {}) => ({
  manifest: {
    schemaVersion: 5,
    id,
    name,
    version: "1.0.0",
    description: "A lighthouse keeper writes to a town that isn't on any map. Then the town writes back.",
    authors: ["A test GM"],
    license: "CC-BY-4.0",
    ruleset: "5e-2024",
    dependencies,
  },
  content: [
    {
      kind: "adventure",
      id,
      name,
      description: "Letters from nowhere.",
      levels: { min: 1, max: 3 },
      players: { min: 3, max: 5 },
      sessions: 4,
      language: "en",
      campaign: { scenes: [{ id: "one", title: "The first letter" }] },
      ...more,
    },
  ],
});
const WELL = campaign("letters", "Letters to Nowhere", { "srd-5-2": "0.1.0", "table-starters": "1.0.0" });
const PACKS = [WELL, campaign("lost", "The Lost Pack", { "gone-for-good": "1.0.0" }), starters];

/** The community list, holding these packs; says what was asked for. */
async function hub(page: Page, packs: (typeof WELL)[]) {
  const asked: string[] = [];
  const files = new Map(packs.map((p) => [`${p.manifest.id}.json`, JSON.stringify(p)]));
  const list = packs.map((p) => {
    const text = files.get(`${p.manifest.id}.json`)!;
    return listingOf(p, `${p.manifest.id}.json`, createHash("sha256").update(text).digest("hex"));
  });
  files.set("index.json", JSON.stringify({ format: "weaver.registry", version: 1, name: "Weaver community", packs: list }));
  await page.route(`${HUB}**`, async (route) => {
    const name = route.request().url().slice(HUB.length);
    asked.push(name);
    await route.fulfill({ body: files.get(name) ?? "", status: files.has(name) ? 200 : 404 });
  });
  return asked;
}

async function newCampaign(page: Page) {
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Campaigns/ })
    .click();
  await page.getByRole("button", { name: "New campaign" }).first().click();
  return page.getByRole("dialog", { name: "New campaign" });
}

test("a campaign found online starts with the packs it needs", async ({ page }) => {
  const asked = await hub(page, PACKS);
  const start = await newCampaign(page);
  expect(asked).toEqual([]);
  await start.getByRole("button", { name: "Find campaigns online…" }).click();
  const online = page.getByRole("dialog", { name: "Find campaigns online" });
  const row = online.getByRole("listitem").filter({ hasText: "Letters to Nowhere" });
  await expect(row).toContainText("Levels 1–3, 3–5 players, about 4 sessions, English");
  await expect(row).toContainText("Also adds: Table Starters");
  // Only campaigns are here, and one whose packs can't be had says so.
  await expect(online.getByRole("heading", { level: 3 })).toHaveCount(2);
  await expect(online.getByRole("button", { name: "Get The Lost Pack" })).toBeDisabled();
  await expect(online).toContainText("It needs packs that no list has: gone-for-good.");
  await row.getByText("About it").click();
  await expect(row).toContainText("Version 1.0.0, CC-BY-4.0, by A test GM");
  await expect(row.getByRole("link", { name: "Report it" })).toHaveAttribute("href", /content_report\.yml/);
  await page.screenshot({ path: "e2e-screenshots/online-campaigns.png" });
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "e2e-screenshots/online-campaigns-phone.png" });
  await online.getByRole("textbox", { name: "Search online campaigns" }).fill("lighthouse nowhere");
  await expect(online.getByRole("heading", { level: 3 })).toHaveCount(1);

  // Saying no adds nothing.
  await row.getByRole("button", { name: "Get Letters to Nowhere" }).click();
  const needs = page.getByRole("alertdialog", { name: "Add what Letters to Nowhere needs?" });
  await expect(needs).toContainText("Table Starters (by Weaver contributors, from Weaver community)");
  await page.screenshot({ path: "e2e-screenshots/online-campaigns-needs-phone.png" });
  await needs.getByRole("button", { name: "Cancel" }).click();
  await expect(row.getByRole("button", { name: "Get Letters to Nowhere" })).toBeEnabled();

  await row.getByRole("button", { name: "Get Letters to Nowhere" }).click();
  await needs.getByRole("button", { name: "Add", exact: true }).click();
  await expect(online).toHaveCount(0);
  await expect(start.getByRole("radio", { name: /Letters to Nowhere/ })).toBeChecked();
  await expect(start.getByRole("radio", { name: /Letters to Nowhere/ })).toBeInViewport();
  await page.screenshot({ path: "e2e-screenshots/online-campaigns-chosen-phone.png" });
  await start.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("textbox", { name: "Campaign name" })).toHaveValue("Letters to Nowhere");
});

test("an adventure from a file finds its missing packs online", async ({ page }) => {
  await hub(page, PACKS);
  const start = await newCampaign(page);
  await start.locator("input[type=file]").setInputFiles({ name: "letters.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(WELL)) });
  await expect(start.getByText("It needs packs you don't have, or that are off")).toBeVisible();
  await expect(start.getByRole("button", { name: "Start" })).toBeDisabled();
  await start.getByRole("button", { name: "Find them online" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add", exact: true }).click();
  await expect(start.getByRole("button", { name: "Start" })).toBeEnabled();
});

test("an empty list and an unreachable one say so", async ({ page }) => {
  await hub(page, [starters]);
  const start = await newCampaign(page);
  await start.getByRole("button", { name: "Find campaigns online…" }).click();
  const online = page.getByRole("dialog", { name: "Find campaigns online" });
  await expect(online).toContainText("Nobody has shared a campaign here yet.");
  await page.keyboard.press("Escape");
  await expect(start).toBeVisible();
  await page.route(`${HUB}**`, (route) => route.abort());
  await start.getByRole("button", { name: "Find campaigns online…" }).click();
  await expect(online).toContainText("Couldn't reach");
  await expect(online.getByRole("button", { name: "Try again" })).toBeVisible();
});
