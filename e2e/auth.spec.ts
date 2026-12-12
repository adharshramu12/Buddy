import { expect, test } from "@playwright/test";

test("forgot password: the sign-in form switches to a reset-link form and back", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Email me a reset link" })).toBeVisible();
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});

test("create account asks for a name and an 8+ character password", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page.getByLabel("Your name")).toBeVisible();
  await expect(page.getByLabel("Password")).toHaveAttribute("minlength", "8");
});

test("the new-password page needs the emailed link", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page).toHaveURL(/\/login/);
});

test("a bad or used sign-in link explains itself", async ({ page }) => {
  await page.goto("/auth/callback?code=not-a-real-code");
  await expect(page).toHaveURL(/\/login\?error=auth/);
  await expect(page.getByText(/expired or was already used/)).toBeVisible();
});

test("sign-in links can't bounce visitors to another website", async ({ page }) => {
  for (const next of ["//evil.example", "/\\evil.example", "https://evil.example"]) {
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    expect(new URL(page.url()).hostname).not.toBe("evil.example");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});
