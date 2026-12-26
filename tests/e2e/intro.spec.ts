import { expect, test } from "@playwright/test";
import { newClient, noOverflow, signIn } from "./helpers";
test.use({ storageState: { cookies: [], origins: [] } });
test("the opening plays once, clears itself, and leaves the wallet usable", async ({ page }) => {
  const c = await newClient(); await signIn(page, c.email, c.password);
  const intro = page.locator(".intro"); await expect(intro).toBeVisible(); await expect(intro).toHaveCount(0, { timeout: 8000 });
  await noOverflow(page); await page.reload(); await expect(page.locator("#content")).toBeVisible(); await expect(intro).toHaveCount(0);
});
test("the opening can be skipped, and is not shown with reduced motion", async ({ page }) => {
  const c = await newClient(); await signIn(page, c.email, c.password);
  await page.getByRole("button", { name: "Skip intro" }).click({ force: true }); await expect(page.locator(".intro")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.context().clearCookies({ name: "intro" }); await page.reload(); await expect(page.locator(".intro")).toBeHidden();
});
