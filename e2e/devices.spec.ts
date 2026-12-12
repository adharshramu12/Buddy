import { expect, test } from "@playwright/test";

/*
 * Runs in the device projects (watch, phone-landscape, tablet, tv-4k) from playwright.config.ts.
 * Every key page must fit the screen without sideways scrolling and show its heading.
 */

const PAGES = ["/", "/explore", "/explore?mode=rent", "/books/b00c0000-0000-4000-8000-000000000003", "/cart", "/login", "/sell", "/how-it-works", "/about", "/legal/terms"];

for (const path of PAGES) {
  test(`fits the screen: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    const { scrollW, clientW } = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(scrollW, `page is ${scrollW - clientW}px wider than the screen`).toBeLessThanOrEqual(clientW + 1);
    // Site header and logo are always reachable.
    await expect(page.getByRole("link", { name: "Book Bee home" })).toBeVisible();
  });
}

test("hero adapts: simple layout on watches and landscape phones, 3D elsewhere", async ({ page }, info) => {
  await page.goto("/");
  const compact = ["watch", "phone-landscape"].includes(info.project.name);
  const hero = page.locator('section[aria-label="Book Bee"]');
  const sectionHeight = await hero.evaluate((el) => el.getBoundingClientRect().height);
  const viewportHeight = page.viewportSize()!.height;
  if (compact) {
    // No WebGL draining a small battery.
    await page.waitForTimeout(800);
    await expect(page.locator('section[aria-label="Book Bee"] canvas')).toHaveCount(0);
  } else {
    // Never taller than the screen: the books come right after it.
    expect(sectionHeight).toBeLessThanOrEqual(viewportHeight + 1);
  }
  // The main call to action is reachable without horizontal scrolling.
  await expect(page.getByRole("link", { name: /^Browse/ })).toBeVisible();
});

test("real books with prices are within reach of the first screen", async ({ page }, info) => {
  test.skip(["watch", "phone-landscape"].includes(info.project.name), "tiny screens stack everything");
  await page.goto("/");
  const firstBook = page.locator('section[aria-label="Pick your next read."] a[href^="/books/"]').first();
  const top = await firstBook.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  // Within about one and a half screens, instead of eight.
  expect(top).toBeLessThan(page.viewportSize()!.height * 1.5);
  await expect(firstBook).toContainText("₹");
});

test("touch targets in the bottom tab bar are big enough", async ({ page }, info) => {
  await page.goto("/explore");
  const bar = page.locator('nav[aria-label="Primary"]');
  test.skip(!(await bar.isVisible()), `Tab bar is for portrait phones; ${info.project.name} uses the top navigation`);
  const links = bar.locator("a");
  await expect(links).toHaveCount(5);
  for (const box of await links.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(36);
  }
});

test("keyboard users can reach the shop with Tab", async ({ page }, info) => {
  test.skip(info.project.name === "watch", "Watches have no keyboard");
  await page.goto("/");
  await page.keyboard.press("Tab"); // skip link
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  let reached = false;
  for (let i = 0; i < 25 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => (document.activeElement as HTMLAnchorElement | null)?.getAttribute("href")?.startsWith("/explore") ?? false);
  }
  expect(reached).toBe(true);
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe("none");
});
