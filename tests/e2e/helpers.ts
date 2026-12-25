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
