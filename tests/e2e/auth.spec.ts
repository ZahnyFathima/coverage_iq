import { expect, test, type Page } from "@playwright/test";
import { noOverflow, signIn } from "./helpers";
const shot = (p: Page, n: string) => p.screenshot({ path: `test-results/shots/${test.info().project.name}-${n}.png`, fullPage: true });
/** Reads the newest email for an address from the local Supabase inbox and returns its button link. */
async function emailLink(to: string, subject: RegExp): Promise<string> {
  let link = "";
  await expect.poll(async () => {
    const list = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    const m = list.messages?.find((x: { Subject: string }) => subject.test(x.Subject));
    if (m) link = /href="([^"]+)"/.exec((await (await fetch(`http://127.0.0.1:54324/api/v1/message/${m.ID}`)).json()).HTML)?.[1]?.replaceAll("&amp;", "&").replace("//localhost:3000", "//localhost:3001") ?? "";
    return link;
  }, { timeout: 10_000 }).not.toBe("");
  return link;
}

test("sign up, confirm by email, set up the brand, sign out, reset the password", async ({ page }) => {
  const email = `e2e-${crypto.randomUUID()}@coverageiq.test`;
  await page.goto("/sign-up"); await page.getByLabel("Your name").fill("Test Person"); await page.getByLabel("Work email").fill(email); await page.getByLabel("Password").fill("first-password-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(await emailLink(email, /Confirm/));
  await expect(page).toHaveURL(/onboarding/); await noOverflow(page); await shot(page, "onboarding");
  await page.getByLabel("Brand name", { exact: true }).fill("E2E Brand"); await page.getByLabel("Sector").selectOption("tech");
  await page.getByRole("button", { name: "Save and open my wallet" }).click();
  await expect(page).toHaveURL(/top-up\?welcome/); await page.getByRole("link", { name: "Skip for now" }).click(); await expect(page.getByText("Your wallet is ready.")).toBeVisible(); await shot(page, "wallet-empty");
  await page.getByRole("button", { name: "Sign out" }).click(); await expect(page).toHaveURL(/sign-in/);
  await page.goto("/reset"); await page.getByLabel("Work email").fill(email); await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(await emailLink(email, /Reset/));
  await page.getByLabel("New password", { exact: true }).fill("second-password-2"); await page.getByLabel("Repeat new password").fill("second-password-2");
  await page.getByRole("button", { name: "Save password" }).click(); await expect(page).toHaveURL(/wallet/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Work email").fill(email); await page.getByLabel("Password").fill("first-password-1"); await page.getByRole("button", { name: "Sign in", exact: true }).click(); await expect(page.getByText("don't match")).toBeVisible();
  await signIn(page, email, "second-password-2"); await expect(page).toHaveURL(/wallet/);
});

test("Maha & Moss sees the AED 2,900 nudge, in English and Arabic", async ({ page }) => {
  await signIn(page, "client@coverageiq.test");
  await expect(page.getByText("Spend another AED 2,900 to unlock a free digital feature placement.").first()).toBeVisible();
  await expect(page.getByRole("main").getByText("13,310.00").first()).toBeVisible();
  await expect(page.getByText("Qirsh")).toHaveCount(0); await noOverflow(page); await shot(page, "wallet");
  await page.context().addCookies([{ name: "locale", value: "ar", url: "http://localhost:3001" }]); await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl"); await noOverflow(page); await shot(page, "wallet-ar");
});

test("signed-out visitors return to where they were going, and clients can't open admin", async ({ page }) => {
  await page.goto("/wallet"); await expect(page).toHaveURL(/sign-in\?next=%2Fwallet/); await noOverflow(page); await shot(page, "sign-in");
  await signIn(page, "dune@coverageiq.test"); await expect(page.getByRole("main").getByText("1,200.00").first()).toBeVisible();
  await page.goto("/admin"); await expect(page).toHaveURL(/wallet/);
});
