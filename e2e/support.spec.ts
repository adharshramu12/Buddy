import { expect, test } from "@playwright/test";

const TOKEN = "a".repeat(64);

test("help, dashboard and admin support need the right account", async ({ page }) => {
  for (const path of ["/support", "/dashboard", "/support/BBT-ABC123"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?next=/);
  }
  await page.goto("/admin/support");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin|\/login\?next=\/admin/);
});

test("staff CSV export is hidden from guests", async ({ request }) => {
  const res = await request.get("/api/admin/export?period=30d");
  expect(res.status()).toBe(404);
});

test("assistant API rejects bad input, other origins and oversized bodies", async ({ request }) => {
  expect((await request.post("/api/assistant", { data: { action: "nope" } })).status()).toBe(400);
  expect((await request.post("/api/assistant", { data: { action: "open", conversationId: null, token: "short" } })).status()).toBe(400);
  expect((await request.post("/api/assistant", { data: { action: "message", conversationId: "not-a-uuid", token: TOKEN, message: "hi" } })).status()).toBe(400);
  const cross = await request.post("/api/assistant", { data: { action: "open", conversationId: null, token: TOKEN }, headers: { origin: "https://evil.example" } });
  expect(cross.status()).toBe(403);
  const big = await request.post("/api/assistant", { data: { action: "message", conversationId: "8f1c2a3b-1d2e-4f50-9a6b-7c8d9e0f1a2b", token: TOKEN, message: "x".repeat(7000) } });
  expect(big.status()).toBe(413);
  const res = await request.post("/api/assistant", { data: { action: "open", conversationId: null, token: TOKEN } });
  expect(res.headers()["cache-control"]).toContain("no-store");
});

test("the Bee button opens the assistant and closes with Escape", async ({ page }) => {
  await page.goto("/explore");
  const bee = page.getByRole("button", { name: /chat with bee/i });
  await expect(bee).toBeVisible();
  await bee.click();
  const panel = page.getByRole("dialog", { name: /bee, the book bee assistant/i });
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/I'm Bee/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});

test("the Bee button stays out of checkout and sign-in", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /chat with bee/i })).toHaveCount(0);
});
test("our story page introduces the founder", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Books should keep");
  await expect(page.getByRole("img", { name: "Keerthana, founder of Book Bee" })).toBeVisible();
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
});

test("home page links to the founder's story", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /read our story/i }).click();
  await expect(page).toHaveURL(/\/about$/);
});
test("AI keys admin page is behind sign-in", async ({ page }) => {
  await page.goto("/admin/ai-keys");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin|\/login\?next=\/admin/);
});
