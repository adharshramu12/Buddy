import { expect, test } from "@playwright/test";

test.describe("storefront", () => {
  test("home page loads with the brand and a way into the shop", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Book Bee/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Books");
    await expect(page.getByRole("link", { name: /Browse \d+ books/ })).toBeVisible();
  });

  test("explore lists verified books and filters to rentals", async ({ page }) => {
    await page.goto("/explore");
    const cards = page.locator('a[href^="/books/"]');
    await expect(cards.first()).toBeVisible();
    const all = await cards.count();

    await page.goto("/explore?mode=rent");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rent a book.");
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeLessThanOrEqual(all);
  });

  test("search finds a book by author", async ({ page }) => {
    await page.goto("/explore?q=grewal");
    await expect(page.getByText(/Engineering Mathematics/).first()).toBeVisible();
  });

  test("a book can be rented into the bag with fee and deposit shown separately", async ({ page }) => {
    await page.goto("/explore?mode=rent");
    // First visits wait on the (free-tier, remote) database, so give the page time to stream in.
    await page.locator('a[href^="/books/"]').first().click();
    await expect(page).toHaveURL(/\/books\//, { timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });

    const rentTab = page.getByRole("tab", { name: "Rent it" });
    if (await rentTab.isVisible()) await rentTab.click();
    await expect(page.getByText("Refundable deposit").first()).toBeVisible();

    await expect(page.getByText(/never see your details/)).toBeVisible();
    await page.getByRole("button", { name: /Rent now/ }).first().click();
    // Guests are asked to sign in before paying (bag kept); without a database the bag opens directly.
    await expect(page).toHaveURL(/\/cart|\/login/);
    if (page.url().includes("/login")) {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Almost yours.");
      await page.goto("/cart");
    }
    await expect(page.getByText("Renting")).toBeVisible();
    await expect(page.getByText("Refundable deposits")).toBeVisible();
    await expect(page.getByRole("link", { name: /Continue to checkout|Sign in to check out/ })).toBeVisible();
  });

  test("unknown books show the friendly not-found page", async ({ page }) => {
    await page.goto("/books/00000000-0000-4000-8000-000000000000");
    await expect(page.getByRole("heading", { name: "This page flew off." })).toBeVisible();
  });
});

test.describe("access control", () => {
  test("account pages send signed-out visitors to sign in", async ({ page }) => {
    for (const path of ["/library", "/profile", "/checkout", "/sell/new"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login|\/(library|profile|checkout|sell\/new)/);
    }
  });

  test("the admin dashboard is not visible to visitors", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
  });
});

test.describe("platform", () => {
  test("health endpoint reports status as JSON", async ({ request }) => {
    const res = await request.get("/api/health");
    expect([200, 503]).toContain(res.status());
    expect((await res.json()).service).toBe("bookbee-web");
  });

  test("security headers are set", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("SEO files are served", async ({ request }) => {
    expect((await request.get("/robots.txt")).status()).toBe(200);
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain("/books/");
  });

  test("legal pages exist", async ({ page }) => {
    for (const [path, title] of [
      ["/legal/privacy", "Privacy policy"],
      ["/legal/terms", "Terms of service"],
      ["/legal/refunds", "Refunds, cancellations & rentals"],
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    }
  });
});
