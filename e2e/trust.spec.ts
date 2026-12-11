import { expect, test } from "@playwright/test";

test.describe("saved books, reports and platform health", () => {
  test("a guest can save a book and find it on the saved page", async ({ page }) => {
    await page.goto("/explore");
    const firstCard = page.locator("[data-reveal]").filter({ has: page.locator('a[href^="/books/"]') }).first();
    const title = (await firstCard.locator("p.font-medium").first().textContent())!.trim();
    await firstCard.getByRole("button", { name: /^Save .* for later$/ }).click();
    await expect(firstCard.getByRole("button", { name: /^Remove .* from saved$/ })).toHaveAttribute("aria-pressed", "true");

    await page.goto("/saved");
    await expect(page.getByText(title).first()).toBeVisible();

    // Unsave from the saved page: the empty state comes back.
    await page.getByRole("button", { name: /^Remove .* from saved$/ }).first().click();
    await page.reload();
    await expect(page.getByText("Nothing saved yet.")).toBeVisible();
  });

  test("reporting a listing asks guests to sign in first", async ({ page }) => {
    await page.goto("/explore");
    await page.locator('a[href^="/books/"]').first().click();
    await page.getByRole("button", { name: "Report this listing" }).click();
    await expect(page.getByRole("link", { name: "Sign in" }).last()).toHaveAttribute("href", /\/login\?next=%2Fbooks%2F/);
  });

  test("health check reports status without leaking internals", async ({ request }) => {
    const res = await request.get("/api/health");
    const body = await res.json();
    expect(body).toMatchObject({ service: "bookbee-web" });
    expect(body).toHaveProperty("version");
    expect(body).not.toHaveProperty("error");
  });

  test("browser crash reports are accepted and validated", async ({ request }) => {
    const ok = await request.post("/api/client-error", { data: { source: "test", message: "boom", path: "/" } });
    expect(ok.status()).toBe(204);
    const bad = await request.post("/api/client-error", { data: { nope: true } });
    expect(bad.status()).toBe(400);
  });

  test("every response carries a request id", async ({ request }) => {
    const res = await request.get("/explore");
    expect(res.headers()["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("data export needs a signed-in user", async ({ request }) => {
    const res = await request.get("/api/account/export");
    expect([401]).toContain(res.status());
  });

  test("listing photos are only served through the guarded route", async ({ request }) => {
    // Malformed or path-traversal requests never reach storage.
    for (const bad of ["/api/photos/../../etc/passwd", "/api/photos/abc.jpg", "/api/photos/x/y.svg"]) {
      expect((await request.get(bad)).status()).toBe(404);
    }
    // A well-formed path the visitor isn't allowed to see looks exactly like a missing one.
    const hidden = await request.get("/api/photos/00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000001.webp");
    expect(hidden.status()).toBe(404);
    expect(hidden.headers()["cache-control"]).toContain("no-store");
  });

  test("adding Book Bee stock is staff-only", async ({ page }) => {
    await page.goto("/admin/stock");
    await expect(page).toHaveURL(/\/login/);
  });
});
