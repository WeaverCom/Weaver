// Accessibility: every main screen is scanned with axe (WCAG 2.2 A and AA rules, and headings) in light and dark.
// Serious and critical problems fail the test; the report lists each one with the element it's on.
import { pickPlace, placesOf } from "./menus";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: new RegExp(`^${name}`) });

async function scan(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  // Headings are how screen reader users move around a page: they count too, though axe calls them moderate.
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical" || v.id === "heading-order" || v.id === "page-has-heading-one");
  const detail = (n: (typeof bad)[number]["nodes"][number]) => {
    const d = n.any[0]?.data as { fgColor?: string; bgColor?: string; contrastRatio?: number; expectedContrastRatio?: string } | undefined;
    const colors = d?.fgColor ? ` text ${d.fgColor} on ${d.bgColor}, ratio ${d.contrastRatio} (needs ${d.expectedContrastRatio})` : "";
    return `    ${n.target.join(" ")}${colors}\n      ${n.html.slice(0, 160)}`;
  };
  const report = bad.map((v) => `${screen}: ${v.id} (${v.impact}) ${v.help}\n${v.nodes.slice(0, 6).map(detail).join("\n")}`);
  return report;
}

for (const scheme of ["light", "dark"] as const) {
  test(`main screens are accessible (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
    await page.goto("./");
    await page.getByRole("heading", { name: "Make a character, one choice at a time." }).waitFor();
    const problems: string[] = [];
    problems.push(...(await scan(page, "welcome")));

    await page.getByRole("button", { name: "New character" }).last().click();
    await page.getByRole("button", { name: "Quick build" }).click();
    await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
    await page.getByRole("option", { name: /^Fighter/ }).click();
    await page.getByRole("button", { name: "Build me a ready character" }).click();
    problems.push(...(await scan(page, "build")));
    await page.getByRole("tab", { name: /Sheet/ }).click();
    problems.push(...(await scan(page, "sheet")));
    await page.getByRole("tab", { name: /Play/ }).click();
    problems.push(...(await scan(page, "play")));

    await nav(page, "Compendium").click();
    await page.getByRole("textbox", { name: "Search the compendium" }).fill("Fireball");
    await page.getByRole("list", { name: "Results" }).getByRole("button").first().click();
    problems.push(...(await scan(page, "compendium")));

    await nav(page, "Campaigns").click();
    await page.getByRole("button", { name: "New campaign" }).first().click();
    await page.getByRole("dialog").getByRole("textbox").first().fill("A11y");
    await page.getByRole("button", { name: "Create" }).click();
    problems.push(...(await scan(page, "campaign")));
    await page.getByRole("button", { name: /^Combat$/ }).click();
    problems.push(...(await scan(page, "combat")));

    for (const name of ["Packs", "Workshop", "Settings", "Help"]) {
      await nav(page, name).click();
      problems.push(...(await scan(page, name.toLowerCase())));
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
}

for (const scheme of ["light", "dark"] as const)
  test.describe(`on a phone (${scheme})`, () => {
    test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    /** Opens Weaver with a ready wizard, and gives what the two tests below share. */
    const start = async (page: Page) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
      await page.goto("./");
      const problems: string[] = [];
      const check = async (screen: string) => {
        // Closed lists and dialogs take a moment to leave.
        await expect(page.locator("[data-radix-popper-content-wrapper]")).toHaveCount(0);
        // A tall window, so that no button is measured while half of it is under the bar at the bottom.
        await page.setViewportSize({ width: 360, height: 4000 });
        problems.push(...(await scan(page, screen)));
        await page.setViewportSize({ width: 360, height: 740 });
      };
      const pick = (menu: string, place: string) => pickPlace(page, menu, place);
      const each = async (menu: string) => {
        const names = await placesOf(page, menu, async () => void problems.push(...(await scan(page, `${menu}, open`))));
        for (const name of names) {
          await pick(menu, name);
          await check(name);
        }
      };

      await page.getByRole("button", { name: "New character" }).last().click();
      await page.getByRole("button", { name: "Quick build" }).click();
      await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
      await page.getByRole("option", { name: /^Wizard/ }).click();
      await page.getByRole("button", { name: "Build me a ready character" }).click();
      return { problems, check, pick, each };
    };

    test("building and playing are accessible", async ({ page }) => {
      const { problems, check, each } = await start(page);
      await each("Build step");
      for (const name of ["Sheet", "Notebook", "Play"]) {
        await page.getByRole("tab", { name: new RegExp(name) }).click();
        await check(name);
      }
      const sections = page.getByRole("tablist", { name: "Play sections" }).getByRole("tab");
      for (let i = 0; i < (await sections.count()); i++) {
        await sections.nth(i).click();
        await check(`Play, ${await sections.nth(i).textContent()}`);
      }
      expect(problems, problems.join("\n")).toEqual([]);
    });

    test("running a campaign is accessible", async ({ page }) => {
      const { problems, check, pick, each } = await start(page);
      await page.getByRole("button", { name: "Open menu" }).click();
      await nav(page, "Campaigns").click();
      await page.getByRole("button", { name: "New campaign" }).first().click();
      await page.getByRole("dialog").getByRole("textbox").first().fill("A11y");
      await page.getByRole("button", { name: "Create" }).click();
      await pick("Campaign section", "Party");
      await page.getByRole("combobox", { name: "Add one of your characters" }).click();
      await page.getByRole("option").first().click();
      await pick("Campaign section", "World");
      await page.getByRole("button", { name: "Start with suggested types" }).click();
      await page.getByRole("combobox", { name: "New entry" }).click();
      await page.getByRole("option").first().click();
      await each("Campaign section");
      await pick("Campaign section", "Party");
      await page.getByRole("main").getByRole("button", { name: "New hero", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await check("a party member");
      expect(problems, problems.join("\n")).toEqual([]);
    });
  });
