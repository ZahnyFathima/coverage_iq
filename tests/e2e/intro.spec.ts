import { expect, test } from "@playwright/test";
test.use({ storageState: { cookies: [], origins: [] } });
test("the opening plays on every visit and refresh, but not when moving between pages", async ({ page }) => {
  const intro = page.locator(".intro"); await page.goto("/sign-in"); await expect(intro).toBeVisible(); await expect(intro).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("link", { name: "Coverage IQ" }).first().click(); await page.waitForTimeout(500); await expect(intro).toHaveCount(0);
  await page.goto("/"); await expect(intro).toBeVisible(); await page.reload(); await expect(intro).toBeVisible();
});
test("the opening can be skipped, and is not shown with reduced motion", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Skip intro" }).click({ force: true }); await expect(page.locator(".intro")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.reload(); await expect(page.locator(".intro")).toBeHidden();
});
