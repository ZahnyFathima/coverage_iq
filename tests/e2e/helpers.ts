import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import Stripe from "stripe";
export const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
export const shot = (p: Page, n: string) => p.screenshot({ path: `test-results/shots/${test.info().project.name}-${n}.png`, fullPage: true });
export const noOverflow = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways scroll on ${p.url()}`).toBeLessThanOrEqual(0);
export async function signIn(p: Page, email: string, password = process.env.SEED_CLIENT_PASSWORD!) {
  await p.goto("/sign-in"); await p.getByLabel("Work email").fill(email); await p.getByLabel("Password").fill(password);
  await p.getByRole("button", { name: "Sign in", exact: true }).click(); await p.waitForURL(/wallet|admin|onboarding/);
}
export async function newClient() {
  const s = db(); const email = `flow-${crypto.randomUUID()}@coverageiq.test`; const password = "flow-password-1";
  const u = await s.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Flow Tester" } });
  const c = await s.from("clients").insert({ brand_name: `Flow ${email.slice(5, 11)}`, sector: "beauty", market: ["UAE"] }).select().single();
  await s.from("profiles").update({ client_id: c.data.id }).eq("id", u.data.user!.id);
  return { email, password, id: c.data.id as string, brand: c.data.brand_name as string };
}
export async function webhook(type: string, object: object, id = `evt_${crypto.randomUUID()}`, secret = "whsec_e2e") {
  const payload = JSON.stringify({ id, object: "event", type, data: { object } });
  return fetch("http://localhost:3001/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload, secret }) } });
}
/** Puts up a demo article for a test's own brand. */
export async function article(brand: string, says: string) {
  const slug = `e2e-${crypto.randomUUID()}`; const { data, error } = await db().from("demo_articles").insert({ slug, language: "en", title: `How ${brand} is growing in the Gulf`, body: `The market for new brands in the Emirates is crowded, but ${brand} has found its place by staying close to its customers.\n\n${says}\n\nAnalysts expect the category to keep growing as shoppers look for shorter ingredient lists and packaging they can refill at home.\n\nThe company plans to open a second workshop next year, and says it will keep making everything in Dubai.` }).select("id").single();
  if (error) throw error; return { id: data.id as string, url: `http://localhost:3001/demo-press/${slug}` };
}
export const MESSAGE = "the first refillable skincare line made in Dubai";
export async function credit(client: string, fils: number) { const r = await db().rpc("manual_adjustment", { p_client_id: client, p_amount_fils: fils, p_direction: "credit", p_reason: "End to end test credit" }); if (r.error) throw r.error; }
export async function book(p: Page, name: string, charge: string) {
  await p.goto(`/rate-card?q=${encodeURIComponent(name)}`); await p.getByRole("listitem").filter({ has: p.getByRole("heading", { name, exact: true }) }).getByRole("button", { name: "Request placement" }).click();
  await p.getByLabel("Story angle").fill("A clean-beauty story for Gulf summers"); await p.getByLabel("Key message", { exact: true }).fill(MESSAGE); await p.getByRole("button", { name: `Request for AED ${charge}` }).click(); await expect(p.getByRole("heading", { name: "Request sent" })).toBeVisible();
}
export const adminCard = (p: Page, brand: string, name: string) => p.locator("li.card").filter({ hasText: brand }).filter({ has: p.getByRole("heading", { name, exact: true }) });
export async function publish(admin: Page, brand: string, name: string, url: string) {
  await admin.goto("/admin/placements?status=open"); const card = adminCard(admin, brand, name); await card.getByRole("button", { name: "Mark published" }).click(); await admin.getByLabel("Link to the live story").fill(url); await admin.getByRole("button", { name: "Publish and check" }).click(); await expect(admin.getByRole("dialog")).toHaveCount(0);
}
export async function adminPage(browser: import("@playwright/test").Browser, size: { width: number; height: number }) { const ctx = await browser.newContext({ viewport: size, baseURL: "http://localhost:3001" }); await ctx.addCookies([{ name: "nointro", value: "1", url: "http://localhost:3001" }]); const p = await ctx.newPage(); await signIn(p, "admin@coverageiq.test", process.env.SEED_ADMIN_PASSWORD!); return p; }
