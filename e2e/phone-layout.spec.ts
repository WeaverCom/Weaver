// Every screen on small phones, with bigger text and wider fonts: nothing runs off the screen or widens the page,
// before, while and after each dropdown and menu is open. A page wider than the phone makes the browser zoom
// everything out, so one overflowing line spoils the whole screen. Each screen must also be easy to read (readable.ts).
import { campaignSection, newCharacter, pickRules, pickPlace, placesOf } from "./menus";
import { hardToRead } from "./readable";
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

const PHONES = [
  { width: 360, height: 740, size: "normal", font: "storybook" },
  { width: 360, height: 740, size: "xlarge", font: "hyperlegible" },
  { width: 320, height: 640, size: "normal", font: "jetbrains" },
];

/** What runs past the screen's sides, except inside a box that scrolls sideways by itself. */
const offScreen = (page: Page, width: number) =>
  page.evaluate(async (width) => {
    // Menus slide in: measure them where they end up, not on the way.
    const moving = document.getAnimations().filter((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime));
    await Promise.race([Promise.allSettled(moving.map((a) => a.finished)), new Promise((done) => setTimeout(done, 1000))]);
    const out: string[] = [];
    const wide = Math.max(innerWidth, document.documentElement.scrollWidth);
    if (wide > width) out.push(`the page is ${wide}px wide`);
    const scrolls = (e: Element) => {
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true;
      return false;
    };
    for (const e of document.querySelectorAll<HTMLElement>("body *")) {
      const b = e.getBoundingClientRect();
      if (b.width < 2 || b.height < 2 || (b.right <= width + 1 && b.left >= -1)) continue;
      // Not drawn, for screen readers only, or a drawing (the bar's fill, the relations graph you can pan).
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest("svg, .sr-only, [aria-hidden=true], [data-slot=progress], details:not([open]) > :not(summary)"))
        continue;
      if (!scrolls(e)) out.push(`${e.tagName.toLowerCase()} "${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40)}" ${Math.round(b.left)}..${Math.round(b.right)}`);
    }
    return out.slice(0, 8);
  }, width);

for (const { width, height, size, font } of PHONES)
  test.describe(`${width}px, ${size} text, ${font}`, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

    /** Opens Weaver, and gives what the tests below share. They're several so that they can run side by side. */
    const start = async (page: Page) => {
      test.setTimeout(120_000);
      await page.addInitScript(
        ([size, font]) => {
          localStorage.setItem("weaver.webNoticeSeen", "1");
          localStorage.setItem("weaver.appearance", JSON.stringify({ size, font }));
        },
        [size, font],
      );
      const fits = async (what: string) => {
        expect.soft(await offScreen(page, width), what).toEqual([]);
        expect.soft(await hardToRead(page), `${what}: easy to read`).toEqual([]);
      };
      // Lists and menus, not the tooltips that sit in the same kind of box.
      const popup = page.locator("body > [data-radix-popper-content-wrapper]").filter({ has: page.locator("[data-slot=select-content], [data-slot=dropdown-menu-content]") });

      /** Checks the screen, then again with each of its dropdowns and menus open, and closed after. */
      const screen = async (name: string) => {
        await page.waitForTimeout(100);
        await fits(name);
        // Not the search boxes (an input): their list opens under them as one types.
        const openers = page.locator("main button[role=combobox]:visible, main button[aria-haspopup=menu]:visible");
        for (let i = 0; i < Math.min(await openers.count(), 6); i++) {
          const opener = openers.nth(i);
          if (await opener.isDisabled()) continue;
          const label = `${name}: ${(await opener.getAttribute("aria-label")) ?? (await opener.textContent())}`;
          await opener.click();
          await expect(popup).toBeVisible();
          // Polled: a list is measured off screen for a frame before it's put in place.
          await expect
            .soft(async () => {
              const box = await popup.boundingBox();
              expect(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${label}: the list fits the screen, ${JSON.stringify(box)}`).toBe(true);
            })
            .toPass({ timeout: 2000 });
          await fits(`${label} (open)`);
          await page.keyboard.press("Escape");
          await expect(popup).toHaveCount(0);
          await fits(`${label} (closed again)`);
        }
        // Closed parts can hold the long lines.
        await page.evaluate(() => {
          for (const d of document.querySelectorAll<HTMLDetailsElement>("main details")) d.open = true;
        });
        await fits(`${name}, everything unfolded`);
      };
      // A finger lifts after a tap; a mouse left on a message would hold it open over the list.
      const lift = () => page.mouse.move(0, height - 1);
      const choose = async (menu: string, place: string) => {
        await lift();
        await pickPlace(page, menu, place);
      };
      const optionsOf = async (menu: string) => {
        await lift();
        return placesOf(page, menu, async () => {
          await fits(`${menu} (open)`);
          await page.screenshot({ path: `e2e-screenshots/menu-${menu.toLowerCase().replace(" ", "-")}-${width}-${size}.png` });
        });
      };
      const go = async (name: string) => {
        await page.getByRole("button", { name: "Open menu" }).click();
        await fits(`Menu, to ${name}`);
        await page
          .getByRole("navigation", { name: "Main" })
          .getByRole("button", { name: new RegExp(`^${name}`) })
          .click();
      };
      const wizard = async () => {
        await page.getByRole("button", { name: "Quick build" }).click();
        await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
        await page.getByRole("option", { name: /^Wizard/ }).click();
        await page.getByRole("button", { name: "Build me a ready character" }).click();
      };
      const makeCharacter = async () => {
        await page.getByRole("button", { name: "New character" }).last().click();
        await screen("Choose the rules");
        await pickRules(page);
      };
      /** A campaign with someone in the party, a fight and the world: empty sections hide what overflows. */
      const campaign = async () => {
        await page.getByRole("button", { name: "New campaign" }).first().click();
        await page.getByRole("dialog").getByRole("textbox").first().fill("The Hundred Islands");
        await page.getByRole("button", { name: "Create" }).click();
        await choose("Campaign section", "Party");
        await page.getByRole("combobox", { name: "Add one of your characters" }).click();
        await page.getByRole("option").first().click();
        await expect(page.getByRole("main").getByRole("button", { name: "New hero", exact: true })).toBeVisible();
        await choose("Campaign section", "Combat");
        await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
        await page
          .getByRole("button", { name: /to the fight/ })
          .first()
          .click();
        await page.getByRole("textbox", { name: "Search the compendium" }).fill("");
        await choose("Campaign section", "World");
        await page.getByRole("button", { name: "Start with suggested types" }).click();
        await page.getByRole("combobox", { name: "New entry" }).click();
        await page.getByRole("option").first().click();
        await page.getByRole("textbox", { name: "Name", exact: true }).fill("The Windward Lowlands of the realm and beyond");
      };

      await page.goto("./");
      return { fits, screen, choose, optionsOf, go, wizard, makeCharacter, campaign };
    };

    test("building and playing a character stays on the screen", async ({ page }) => {
      const { screen, choose, optionsOf, wizard, makeCharacter } = await start(page);
      await makeCharacter();
      await screen("New character");
      await wizard();
      for (const step of await optionsOf("Build step")) {
        await choose("Build step", step);
        await screen(`Build, ${step}`);
      }
      for (const tab of ["Sheet", "Notebook", "Play"]) {
        await page.getByRole("tab", { name: new RegExp(tab) }).click();
        await screen(tab);
      }
      const sections = page.getByRole("tablist", { name: "Play sections" }).getByRole("tab");
      for (let i = 0; i < (await sections.count()); i++) {
        await sections.nth(i).click();
        await screen(`Play, ${await sections.nth(i).textContent()}`);
      }
      await page.getByRole("button", { name: "Customize" }).first().click();
      const customize = await page.getByRole("dialog").boundingBox();
      expect.soft(customize && customize.y >= 0 && customize.y + customize.height <= height, "Customize fits the screen's height").toBe(true);
    });

    test("the compendium, packs, Workshop, settings and help stay on the screen", async ({ page }) => {
      const { screen, choose, optionsOf, go } = await start(page);
      for (const name of ["Compendium", "Packs", "Workshop"]) {
        await go(name);
        // The packs are read from this device first: measured too early, there's nothing to measure.
        if (name === "Packs") await expect(page.getByText("Details and contents").first()).toBeVisible();
        await screen(name);
      }
      for (const [name, list] of [
        ["Settings", "Settings"],
        ["Help", "Help topics"],
      ]) {
        await go(name);
        for (const part of await optionsOf(list)) {
          await choose(list, part);
          await screen(`${name}, ${part}`);
        }
      }
    });

    test("a campaign stays on the screen", async ({ page }) => {
      const { fits, screen, choose, optionsOf, go, wizard, makeCharacter, campaign } = await start(page);
      await makeCharacter();
      await wizard();
      await go("Campaigns");
      await screen("Campaigns");
      await campaign();
      // The messages about what was just added lie over the campaign's menu: closed one by one, front first.
      const messages = page.locator("[data-sonner-toast]");
      await expect(async () => {
        if (await messages.count()) await page.locator("[data-sonner-toast][data-front=true] [data-close-button]").click({ timeout: 500 });
        await expect(messages).toHaveCount(0, { timeout: 500 });
      }).toPass({ timeout: 10_000 });
      for (const section of await optionsOf("Campaign section")) {
        await choose("Campaign section", section);
        await screen(`Campaign, ${section}`);
        // The section's other pages.
        const pages = page.getByRole("main").getByRole("tab");
        for (let i = 1; i < (await pages.count()); i++) {
          await pages.nth(i).click();
          await fits(`Campaign, ${section}, ${await pages.nth(i).textContent()}`);
        }
      }
      await choose("Campaign section", "Party");
      await page.screenshot({ path: `e2e-screenshots/phone-party-${width}-${size}.png`, fullPage: true });
      await page.getByRole("main").getByRole("button", { name: "New hero", exact: true }).click();
      const tabs = page.getByRole("dialog").getByRole("tab");
      for (let i = 0; i < (await tabs.count()); i++) {
        await tabs.nth(i).click();
        await fits(`Party member, ${await tabs.nth(i).textContent()}`);
      }
    });

    // Portuguese and Spanish words run longer. Parts are found by their place, as their names change.
    for (const language of ["pt", "es"])
      test(`a character and a campaign stay on the screen in another language (${language})`, async ({ page }) => {
        const { fits, go, wizard, makeCharacter, campaign } = await start(page);
        await makeCharacter();
        await wizard();
        await go("Campaigns");
        await campaign();
        await page.evaluate((language) => localStorage.setItem("weaver.locale", language), language);
        await page.reload();
        const open = async (place: "nav" | "ul", i: number) => {
          await page.locator("header").first().locator("[aria-haspopup=dialog]:visible").last().click();
          await page.getByRole("dialog").locator(`${place} button`).nth(i).click();
          await expect(page.getByRole("dialog")).toHaveCount(0);
        };
        const everyPart = async (name: string) => {
          const menu = page.locator("[data-places]:visible");
          const places = page.locator("[data-place]");
          await menu.click();
          await expect(places.first()).toBeVisible();
          await fits(`${name}, the menu (${language})`);
          const count = await places.count();
          for (let i = 0; i < count; i++) {
            if (i) await menu.click();
            await places.nth(i).click();
            await expect(places).toHaveCount(0);
            await fits(`${name}, part ${i + 1} (${language})`);
          }
        };
        await open("ul", 0);
        await everyPart("Build");
        for (const i of [1, 2, 3]) {
          await page.locator("nav.fixed [role=tab]").nth(i).click();
          await fits(`Character, tab ${i + 1} (${language})`);
        }
        await open("nav", 1);
        await page.locator("main li button").first().click();
        await everyPart("Campaign");
      });
  });

test("the party on a computer: buttons in sight, and the same numbers after its rules pack is turned off", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await newCharacter(page);
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Wizard/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Campaigns/ })
    .click();
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("The Hundred Islands");
  await page.getByRole("button", { name: "Create" }).click();
  await campaignSection(page, "Party");
  await page.getByRole("combobox", { name: "Add one of your characters" }).click();
  await page.getByRole("option").first().click();
  const table = page.getByRole("main").getByRole("table");
  await expect(table).toBeVisible();
  const room = await table.evaluate((e) => (e.parentElement?.clientWidth ?? 0) - e.scrollWidth);
  expect(room, "the table fits its box without scrolling sideways").toBeGreaterThanOrEqual(0);

  // Turning the pack off takes it out of the lists, not out of the characters that use it.
  const row = table.getByRole("row").last();
  await expect(row).toContainText("Wizard 1");
  const before = await row.innerText();
  const main = page.getByRole("navigation", { name: "Main" });
  await main.getByRole("button", { name: /^Packs/ }).click();
  const pack = page.getByRole("switch", { name: /^System Reference Document 5\.2/ });
  await pack.click();
  await expect(pack).not.toBeChecked();
  await main.getByRole("button", { name: /^Campaigns/ }).click();
  const party = page.getByRole("navigation", { name: "Campaign sections" }).getByRole("button", { name: "Party" });
  const listed = page.getByRole("main").getByRole("button", { name: /The Hundred Islands/ });
  await expect(party.or(listed).first()).toBeVisible();
  if (!(await party.isVisible())) await listed.first().click();
  await party.click();
  await expect(row).toContainText("Wizard 1");
  expect(await row.innerText()).toBe(before);
});

for (const [width, size] of [
  [360, "normal"],
  [360, "xlarge"],
  [320, "normal"],
] as const)
  test(`ability scores at ${width}px, ${size} text: numbers line up with their headings, and bonuses tap on and off`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.addInitScript((size) => {
      localStorage.setItem("weaver.webNoticeSeen", "1");
      localStorage.setItem("weaver.appearance", JSON.stringify({ size }));
    }, size);
    await page.goto("./");
    await newCharacter(page);
    await page.getByRole("button", { name: "Quick build" }).click();
    await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
    await page.getByRole("option", { name: /^Wizard/ }).click();
    await page.getByRole("button", { name: "Build me a ready character" }).click();
    await pickPlace(page, "Build step", /Ability scores/);

    // The background is a random one: any of the three abilities it raises will do.
    const row = page
      .getByRole("listitem")
      .filter({ has: page.getByRole("group", { name: /background increase/ }) })
      .first();
    for (const name of await page
      .getByRole("button", { name: /^About / })
      .locator("xpath=preceding-sibling::span")
      .all())
      expect(await name.evaluate((e) => e.scrollWidth <= e.clientWidth), `${await name.textContent()} is written in full`).toBe(true);
    const headings = page.getByRole("main").getByText("Mod", { exact: true }).locator("..");
    await expect(headings).toBeVisible();
    for (const method of ["Standard array", "Point buy", "Rolled or manual"]) {
      await page.getByRole("tab", { name: method }).click();
      // Each part of the row starts or ends where its heading does, and nothing in it is cut off or covers its neighbour.
      const problems = await row.evaluate(
        (li, head) => {
          const out: string[] = [];
          const parts = [...li.children].map((cell, i) => {
            const h = head!.children[i];
            const [a, b] = [cell.getBoundingClientRect(), h.getBoundingClientRect()];
            if (Math.abs(a.left - b.left) > 1 && Math.abs(a.right - b.right) > 1) out.push(`${h.textContent} isn't over its column`);
            for (const e of [h, cell, ...cell.querySelectorAll("[role=group]")]) if (e.scrollWidth > e.clientWidth + 1) out.push(`${h.textContent} is cut off`);
            if (a.right > li.getBoundingClientRect().right || [...cell.querySelectorAll("button")].some((e) => e.getBoundingClientRect().right > li.getBoundingClientRect().right))
              out.push(`${h.textContent} runs past the box`);
            return a;
          });
          parts.forEach((a, i) => {
            for (const b of parts.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`part ${i} is covered`);
          });
          return out;
        },
        await headings.elementHandle(),
      );
      expect(problems, method).toEqual([]);
    }

    const pressed = row.locator("button[aria-pressed=true]");
    const total = row.locator("strong");
    if (await pressed.count()) await pressed.click();
    await expect(pressed).toHaveCount(0);
    const without = Number(await total.textContent());
    for (const n of [1, 2]) {
      await row.getByRole("button", { name: `+${n}`, exact: true }).click();
      await expect(pressed).toHaveText(`+${n}`);
      await expect(total).toHaveText(String(without + n));
    }
    await pressed.click();
    await expect(total).toHaveText(String(without));
  });

test("Play on a computer: the hit point buttons share one line and no label is cut off", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await newCharacter(page);
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Cleric/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await page.getByRole("tab", { name: /Play/ }).click();
  const damage = await page.getByRole("button", { name: "Take damage" }).boundingBox();
  const temporary = await page.getByRole("button", { name: /^(Set temporary|Temp)$/ }).boundingBox();
  expect(temporary!.y).toBe(damage!.y);
  const label = page.getByRole("button", { name: "Passive Perception" }).locator("..");
  expect(await label.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test("a quick build on a phone: every step shows what was picked, in whole words", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await newCharacter(page);
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Cleric/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  const step = async (name: RegExp) => {
    await pickPlace(page, "Build step", name);
  };
  const main = page.getByRole("main");
  await step(/Species/);
  await expect(main.getByRole("button", { name: "Change", exact: true })).toBeVisible();
  await expect(main.getByPlaceholder(/^Search/)).toHaveCount(0);

  await step(/Skills/);
  await expect(main.getByText("2 of 2 chosen")).toBeVisible();
  await expect(main.getByText(/Already proficient/)).toHaveCount(0);
  await expect(main.getByRole("columnheader", { name: "Expertise" })).toHaveCount(0);

  await step(/Equipment/);
  for (const coin of ["Platinum (PP)", "Electrum (EP)"]) {
    const lines = await main.getByText(coin, { exact: true }).evaluate((e) => Math.round(e.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(e).lineHeight)));
    expect(lines, `${coin} fits on one line`).toBe(1);
  }
});

test("a character whose packs aren't on this phone: names in words, and nothing off the screen", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  const backup = JSON.parse(readFileSync(new URL("../src/core/fixtures/formats/latest-backup.json", import.meta.url), "utf8"));
  const [c] = backup.campaigns;
  backup.campaigns = [{ ...c, name: "The Forgotten Kingdoms (private test)", role: "dm", party: [] }];
  backup.characters = [{ ...backup.characters[0], campaignId: c.id, classes: [{ classRef: "srd-5-2:bard", level: 5, subclassRef: "my-own-pack:college-of-the-long-forgotten-song" }] }];
  backup.packs = [];
  await page.goto("./");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: /^Settings/ })
    .click();
  await pickPlace(page, "Settings", "Backup");
  await page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await Promise.all([page.waitForEvent("load"), page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click()]);
  const main = page.getByRole("main");
  await expect(main.getByText(/Bard 5 \(College Of The Long Forgotten Song\)/).first()).toBeVisible();
  for (const tab of ["Build", "Sheet", "Notebook", "Play"]) {
    await page
      .getByRole("tab", { name: new RegExp(tab) })
      .first()
      .click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: `e2e-screenshots/phone-missing-pack-${tab.toLowerCase()}.png` });
    expect.soft(await offScreen(page, 360), tab).toEqual([]);
    await expect.soft(main).not.toContainText("my-own-pack:");
  }
});

test("a message on a phone covers neither the name, the menu nor the buttons at the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  await newCharacter(page);
  await page.getByRole("button", { name: "Quick build" }).click();
  await page.getByRole("combobox").filter({ hasText: "Choose a class" }).click();
  await page.getByRole("option", { name: /^Cleric/ }).click();
  await page.getByRole("button", { name: "Build me a ready character" }).click();
  await page.getByRole("tab", { name: /Play/ }).click();
  await page.getByRole("tab", { name: /^Rest/ }).click();
  await page.getByRole("combobox", { name: "Add condition" }).click();
  await page.getByRole("option", { name: "Prone" }).click();
  const message = page.locator("[data-sonner-toast]").first();
  await expect(message).toContainText("Now Prone");
  // Above the bar at the bottom and beside the buttons in its corner, clear of the character's name. Asked again
  // until it has slid into place.
  const boxes = async () => {
    const box = async (l: Locator) => (await l.boundingBox())!;
    return {
      message: await box(message),
      bar: await box(page.getByRole("navigation", { name: "View" })),
      undo: await box(page.getByRole("button", { name: "Undo", exact: true })),
      name: await box(page.locator("header.panel")),
    };
  };
  await expect(async () => {
    const at = await boxes();
    expect(at.message.y + at.message.height).toBeLessThanOrEqual(at.bar.y);
    expect(at.message.x + at.message.width).toBeLessThanOrEqual(at.undo.x);
    expect(at.message.y).toBeGreaterThanOrEqual(at.name.y + at.name.height);
  }).toPass({ timeout: 3000 });
  await page.screenshot({ path: "e2e-screenshots/phone-message.png" });
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

test("a fight on a phone: the fighters come first, each in a compact card, and the turn stays at hand", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem("weaver.webNoticeSeen", "1"));
  await page.goto("./");
  const go = async (name: RegExp) => {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name }).click();
  };
  const section = async (name: string) => {
    await pickPlace(page, "Campaign section", name);
  };
  await go(/^Campaigns/);
  await page.getByRole("button", { name: "New campaign" }).first().click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("Phone fight");
  await page.getByRole("button", { name: "Create" }).click();
  await section("Combat");
  // Nobody yet: adding is what there is to do, so it's open.
  await page.getByRole("spinbutton", { name: "How many creatures" }).fill("6");
  await page.getByRole("textbox", { name: "Search the compendium" }).fill("Goblin Warrior");
  await page
    .getByRole("button", { name: /to the fight/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Roll initiative", exact: true }).click();
  await page.getByRole("button", { name: "Start the fight" }).click();
  await section("Rules");
  await section("Combat");
  await expect(page.getByRole("textbox", { name: "Search the compendium" })).toBeHidden();

  const fighters = page.getByRole("list").filter({ has: page.getByRole("spinbutton", { name: /^Initiative of/ }) });
  const cards = fighters.getByRole("listitem");
  await expect(cards).toHaveCount(6);
  for (const card of await cards.all()) expect((await card.boundingBox())!.height, "a fighter is two lines at most").toBeLessThan(110);
  await cards.last().scrollIntoViewIfNeeded();
  const next = page.getByRole("button", { name: "Next turn" });
  await expect(next).toBeInViewport();
  await cards.last().getByRole("checkbox").check();
  const bar = page.getByRole("group", { name: "Selected fighters" });
  await expect(bar).toBeInViewport({ ratio: 1 });
  await bar.getByRole("spinbutton", { name: "Amount" }).fill("4");
  await bar.getByRole("button", { name: "Damage" }).click();
  await expect(cards.last()).toContainText("6/ 10");
  await next.click();
  await page.screenshot({ path: "e2e-screenshots/phone-fight.png" });
});
