import { expect, test } from "@playwright/test";
import { noOverflow, shot, signIn, webhook } from "./helpers";
const CLIENT = ["wallet", "top-up", "rate-card", "placements", "transactions", "rewards", "notifications", "settings", "how-it-works"]; const ADMIN = ["admin", "admin/clients", "admin/placements?status=live", "admin/review", "admin/guarantee", "admin/support", "admin/refunds", "admin/rate-card", "admin/rules", "admin/audit-log"];
for (const locale of ["en", "ar"]) test(`every client page works in ${locale}`, async ({ page }) => {
  const problems: string[] = []; page.on("console", (m) => { if (m.type() === "error") problems.push(`${page.url()} ${m.text()}`); }); page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`));
  await signIn(page, "qirsh@coverageiq.test"); await page.context().addCookies([{ name: "locale", value: locale, url: "http://localhost:3001" }]);
  for (const p of CLIENT) { await page.goto(`/${p}`); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); const text = await page.locator("body").innerText(); expect(text, p).not.toMatch(/undefined|\bNaN|\[object|MISSING_MESSAGE|coming soon/i); expect(text, p).not.toMatch(/\b[a-z]+\.[a-z]+[A-Z]\w*\b/); await noOverflow(page); await shot(page, `${p}-${locale}`); }
  expect(problems).toEqual([]);
});
test("every admin page works", async ({ page }) => {
  const problems: string[] = []; page.on("console", (m) => { if (m.type() === "error") problems.push(`${page.url()} ${m.text()}`); });
  await signIn(page, "admin@coverageiq.test", process.env.SEED_ADMIN_PASSWORD!);
  for (const p of ADMIN) { await page.goto(`/${p}`); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); expect(await page.locator("body").innerText()).not.toMatch(/undefined|NaN|\[object/); await noOverflow(page); await shot(page, p.replace(/\W/g, "-")); }
  await page.goto("/admin/clients"); await page.getByRole("link", { name: "Qirsh" }).click(); await expect(page.getByRole("heading", { name: "Qirsh" })).toBeVisible(); await noOverflow(page); await shot(page, "admin-client"); expect(problems).toEqual([]);
});
test("rules manager blocks a margin breach; log placement handles short funds", async ({ page }) => {
  await signIn(page, "admin@coverageiq.test", process.env.SEED_ADMIN_PASSWORD!); await page.goto("/admin/rules"); await page.getByLabel("Cap on placement discounts (%)").fill("15"); await expect(page.getByText("Over the ceiling, can't save")).toBeVisible(); await expect(page.getByText("A client could get at most 26.09% off in total")).toBeVisible(); await expect(page.getByLabel(/Margin ceiling/)).toBeDisabled();
  await page.getByRole("button", { name: "Review 1 change" }).click(); await expect(page.getByRole("button", { name: "Save as a new version" })).toBeDisabled();
  await page.goto("/admin/placements"); await page.getByRole("button", { name: "Log a placement" }).click(); await page.getByLabel("Client").selectOption({ label: "Dune Roastery" }); await page.getByRole("combobox", { name: /^Publication/ }).selectOption({ label: "Gulf Business" }); await expect(page.getByText(/The client is AED 2,600.00 short/)).toBeVisible(); await expect(page.getByRole("button", { name: "Save as awaiting funds" })).toBeVisible();
});
test("public page, webhook and cron doors", async ({ page, request }) => {
  await page.goto("/"); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); await noOverflow(page); await shot(page, "landing");
  expect((await webhook("checkout.session.completed", {}, "evt_bad", "whsec_wrong")).status).toBe(400); expect((await request.get("/api/cron/nudges")).status()).toBe(401); const ok = await request.get("/api/cron/expire-credit", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }); expect(ok.status()).toBe(200); expect((await ok.json()).drift).toBe(0); expect((await request.get("/api/transactions", { maxRedirects: 0 })).status()).toBe(307);
});
for (const width of [768, 1280]) test(`nothing overflows at ${width}px`, async ({ page }) => {
  test.skip(test.info().project.name === "mobile", "Sets its own width"); await page.setViewportSize({ width, height: 900 });
  const spill = () => page.evaluate(() => [...document.querySelectorAll(".card")].filter((c) => !/auto|scroll|hidden/.test(getComputedStyle(c).overflowX) && c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent?.slice(0, 40)));
  await signIn(page, "client@coverageiq.test"); for (const p of CLIENT) { await page.goto(`/${p}`); await noOverflow(page); expect(await spill(), p).toEqual([]); await shot(page, `${p}-${width}`); }
  await page.context().clearCookies(); await signIn(page, "admin@coverageiq.test", process.env.SEED_ADMIN_PASSWORD!);
  for (const p of ADMIN) { await page.goto(`/${p}`); await noOverflow(page); expect(await spill(), p).toEqual([]); await shot(page, `${p.replace(/\W/g, "-")}-${width}`); }
  await page.goto("/admin/clients"); await page.getByRole("link", { name: "Qirsh" }).click(); await expect(page.getByRole("heading", { name: "Qirsh" })).toBeVisible(); expect(await spill()).toEqual([]); await shot(page, `admin-client-${width}`);
});
