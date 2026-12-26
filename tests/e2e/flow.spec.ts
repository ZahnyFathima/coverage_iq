import { expect, test, type Page } from "@playwright/test";
import { db, newClient, noOverflow, shot, signIn, webhook } from "./helpers";
const main = (p: Page) => p.getByRole("main");
async function book(p: Page, name: string, charge: string) {
  await p.goto(`/rate-card?q=${encodeURIComponent(name)}`); await p.getByRole("listitem").filter({ has: p.getByRole("heading", { name, exact: true }) }).getByRole("button", { name: "Request placement" }).click();
  await p.getByLabel("Story angle").fill("A clean-beauty story for Gulf summers"); await p.getByRole("button", { name: `Request for AED ${charge}` }).click(); await expect(p.getByRole("heading", { name: "Request sent" })).toBeVisible();
}
test("scenarios 1 and 2: top up, book three, go live, refund", async ({ page, browser }) => {
  const c = await newClient(); await signIn(page, c.email, c.password);
  await page.goto("/top-up"); await expect(page.getByText("AED 26,250.00").first()).toBeVisible();
  let left = ""; await page.route(/^https:\/\/(?!localhost)/, (r) => { left = r.request().url(); return r.fulfill({ body: "stripe" }); });
  await page.getByRole("button", { name: "Pay AED 26,250.00" }).click(); await expect.poll(() => left).toMatch(/stripe/); await page.waitForURL(/checkout\.stripe\.com/);
  const t = (await db().from("topups").select("*").eq("client_id", c.id).single()).data; expect(t.status).toBe("pending"); expect(t.stripe_session_id).toBeTruthy();
  await page.goto(`/top-up/success?id=${t.id}`); await expect(page.getByText("Confirming your payment…")).toBeVisible();
  const paid = { id: "cs_1", payment_status: "paid", currency: "aed", amount_total: 2625000, payment_intent: `pi_${t.id}`, metadata: { topup_id: t.id, save_card: "0", client_id: c.id } };
  expect((await webhook("checkout.session.completed", { ...paid, amount_total: 100 })).status).toBe(200); expect((await db().from("topups").select("status").eq("id", t.id).single()).data!.status).toBe("pending");
  await webhook("checkout.session.completed", paid, "evt_" + t.id); await webhook("checkout.session.completed", paid, "evt_" + t.id); await webhook("checkout.session.completed", paid);
  await expect(page.getByRole("heading", { name: "Credit added" })).toBeVisible(); await shot(page, "topup-success");
  const pdf = await page.request.get(`/api/invoices/${t.id}`); expect(pdf.headers()["content-type"]).toBe("application/pdf"); (await import("node:fs")).writeFileSync(`test-results/${test.info().project.name}-invoice.pdf`, await pdf.body());
  await book(page, "Arabian Business", "4,500.00"); await book(page, "Gulf News", "6,000.00"); await book(page, "Lovin Dubai", "1,710.00");
  await page.goto("/wallet"); await expect(main(page).getByText("15,290.00").first()).toBeVisible(); await expect(main(page).getByText("AED 12,210.00").first()).toBeVisible();
  const ctx = await browser.newContext({ viewport: page.viewportSize()! }); const admin = await ctx.newPage(); await signIn(admin, "admin@coverageiq.test", process.env.SEED_ADMIN_PASSWORD!); await expect(admin).toHaveURL(/admin/);
  await admin.goto("http://localhost:3001/admin/placements?status=requested");
  for (const name of ["Arabian Business", "Gulf News", "Lovin Dubai"]) { const card = admin.locator("li.card").filter({ hasText: c.brand }).filter({ has: admin.getByRole("heading", { name, exact: true }) }); await card.getByRole("button", { name: "Mark live" }).click(); await admin.getByLabel("Link to the live story").fill("https://example.com/story"); await admin.getByRole("dialog").getByRole("button", { name: "Mark live" }).click(); await expect(admin.getByRole("dialog")).toHaveCount(0); await expect(card).toHaveCount(0); }
  await page.reload(); await expect(main(page).getByText("Spend another AED 2,790 to unlock a free digital feature placement.").first()).toBeVisible(); await expect(main(page).getByText("15,290.00").first()).toBeVisible(); await expect(main(page).getByText("Your story is live in Lovin Dubai. AED 1,710.00 deducted.")).toBeVisible();
  await admin.goto("http://localhost:3001/admin/placements?status=live"); const gn = admin.locator("li.card").filter({ hasText: c.brand }).filter({ has: admin.getByRole("heading", { name: "Gulf News", exact: true }) }); await gn.getByRole("button", { name: "Cancel and refund" }).click(); await admin.getByLabel(/Reason/).fill("Article was pulled by the editor"); await admin.getByRole("button", { name: "Refund AED 6,000.00" }).click(); await expect(admin.getByRole("dialog")).toHaveCount(0); await expect(gn).toHaveCount(0);
  await page.goto("/transactions"); await expect(page.getByText("Volume −5% (AED 90.00)").first()).toBeVisible(); await expect(main(page).getByText("21,290.00").filter({ visible: true }).first()).toBeVisible(); await noOverflow(page); await shot(page, "transactions");
  const csv = await (await page.request.get("/api/transactions?type=deductions")).text(); expect(csv).toContain('"Lovin Dubai","-1710.00","90.00"'); expect(csv.trim().split("\r\n")).toHaveLength(4);
  await expect.poll(async () => { const l = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:${c.email}`)}`)).json(); return l.messages.map((m: { Subject: string; Attachments: number }) => `${m.Subject}:${m.Attachments}`); }, { timeout: 15_000 }).toEqual(expect.arrayContaining(["Credit added:1", "Your story is live:0", "Credit returned:0"]));
  expect((await db().rpc("check_balances")).data).toEqual([]); await ctx.close();
});
test("scenario 4: a placement they can't afford", async ({ page }) => {
  await signIn(page, "dune@coverageiq.test"); await page.goto("/rate-card?q=Gulf+Business"); await page.getByRole("button", { name: "Request placement" }).click();
  await expect(page.getByText("You need AED 2,600.00 more to request this placement. You have AED 1,200.00 available.")).toBeVisible(); await expect(page.getByText(/No similar publications fit AED 1,200.00/)).toBeVisible(); await shot(page, "shortfall");
  await page.getByRole("link", { name: "Top up AED 3,000" }).click(); await expect(page).toHaveURL(/top-up\?amount=3000/); await expect(page.getByRole("button", { name: "Pay AED 3,150.00" })).toBeEnabled();
});
test("cancel, ask to cancel, settings and preferences", async ({ page }) => {
  const c = await newClient(); await db().rpc("manual_adjustment", { p_client_id: c.id, p_amount_fils: 1000000, p_direction: "credit", p_reason: "End to end test credit" }); await signIn(page, c.email, c.password); await book(page, "What's On", "1,600.00"); await page.goto("/placements");
  await page.getByRole("button", { name: "Cancel", exact: true }).click(); await page.getByRole("button", { name: "Yes, cancel it" }).click(); await expect(page.getByText("Cancelled and declined (1)")).toBeVisible();
  await book(page, "What's On", "1,600.00"); const p = (await db().from("placements").select("id").eq("client_id", c.id).eq("status", "requested").single()).data!; await db().rpc("advance_placement", { p_placement_id: p.id, p_to_status: "pitching" });
  await page.goto("/placements"); await page.getByRole("button", { name: "Ask to cancel" }).click(); await page.getByLabel(/Why do you want/).fill("The launch date has moved"); await page.getByRole("button", { name: "Send request" }).click(); await expect(page.getByText("You asked to cancel this.")).toBeVisible();
  await page.goto("/settings"); await page.getByLabel("How numbers look").selectOption("arabic"); await page.getByRole("button", { name: "Save changes" }).first().click(); await expect(page.getByText("Saved.").first()).toBeVisible();
  await page.getByLabel("Low balance: Email", { exact: true }).uncheck(); await page.getByLabel("Invite a colleague").fill(`mate-${c.email}`); await page.getByRole("button", { name: "Send invite" }).click(); await expect(page.getByText("Invite sent.")).toBeVisible({ timeout: 30_000 });
  await page.reload(); await expect(page.getByLabel("Low balance: Email", { exact: true })).not.toBeChecked(); await page.goto("/wallet"); await expect(main(page).getByText("٨٬٤٠٠٫٠٠").first()).toBeVisible();
});
