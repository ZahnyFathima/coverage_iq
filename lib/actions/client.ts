"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { failure, type Failure, type Result } from "@/lib/errors";
import { dispatchEmails, layout, sendMail } from "@/lib/notifications/email";
import { getProfile } from "@/lib/session";
import { appUrl, stripe } from "@/lib/stripe";
import { supabaseServer, supabaseService } from "@/lib/supabase/server";
import { runAutoTopup } from "@/lib/topups";
import { TUNABLE_KINDS, type LiveQuote, type TopupQuote } from "@/lib/types";

const bad = (error: string): Failure => ({ ok: false, error });
const uuid = z.string().uuid();
const code = z.string().trim().max(30).optional().transform((v) => v || null);
const topup = z.object({ package: z.enum(["starter", "growth", "scale", "custom"]), amount: z.number().int().positive().max(1e10).nullable(), promo: code });

async function me() {
  const p = await getProfile();
  return { p, client: p.client_id, db: await supabaseServer() };
}
/** Every money action ends here: refresh screens, then send emails and any auto top-up without making the client wait. */
function settled(clientId?: string | null) {
  revalidatePath("/", "layout");
  after(async () => { if (clientId) await runAutoTopup(clientId); await dispatchEmails(); });
}

export async function quoteTopup(input: z.input<typeof topup>): Promise<Result<TopupQuote>> {
  const v = topup.safeParse(input); if (!v.success) return bad("invalid_amount");
  const { client, db } = await me(); if (!client) return bad("forbidden");
  const { data, error } = await db.rpc("quote_topup", { p_client_id: client, p_package: v.data.package, p_amount_fils: v.data.amount, p_promo_code: v.data.promo });
  return error ? failure(error) : { ok: true, data };
}

export async function startTopup(input: z.input<typeof topup> & { saveCard?: boolean }): Promise<Result<{ url: string }>> {
  const v = topup.safeParse(input); if (!v.success) return bad("invalid_amount");
  const { p, client, db } = await me(); if (!client) return bad("forbidden");
  const s = stripe(); if (!s) return bad("payments_off");
  const { data: t, error } = await db.rpc("create_topup", { p_client_id: client, p_package: v.data.package, p_amount_fils: v.data.amount, p_promo_code: v.data.promo });
  if (error) return failure(error);
  const admin = supabaseService();
  try {
    let customer: string | undefined;
    if (input.saveCard === true) {
      const { data: c } = await admin.from("clients").select("stripe_customer_id,brand_name").eq("id", client).single();
      customer = c?.stripe_customer_id ?? (await s.customers.create({ email: p.email, name: c?.brand_name, metadata: { client_id: client } })).id;
      await admin.from("clients").update({ stripe_customer_id: customer }).eq("id", client);
    }
    const line = (name: string, amount: number) => ({ quantity: 1, price_data: { currency: "aed", unit_amount: amount, product_data: { name } } });
    const metadata = { topup_id: t.id, client_id: client, save_card: input.saveCard ? "1" : "0" };
    const session = await s.checkout.sessions.create({
      mode: "payment", locale: "auto", ...(customer ? { customer } : { customer_email: p.email }),
      line_items: [line("Prepaid media credit", t.amount_fils), ...(t.vat_fils > 0 ? [line("VAT", t.vat_fils)] : [])],
      metadata, payment_intent_data: { metadata: { topup_id: t.id }, ...(input.saveCard ? { setup_future_usage: "off_session" as const } : {}) },
      success_url: `${appUrl()}/top-up/success?id=${t.id}`, cancel_url: `${appUrl()}/top-up?cancelled=1`,
    }, { idempotencyKey: `checkout-${t.id}` });
    if (!session.url) throw new Error("Checkout returned no URL");
    await admin.from("topups").update({ stripe_session_id: session.id }).eq("id", t.id);
    return { ok: true, data: { url: session.url } };
  } catch (e) {
    console.error("Checkout failed:", (e as Error).message);
    await admin.rpc("fail_topup", { p_topup_id: t.id });
    return bad("payment_start");
  }
}

const place = z.object({ publication: uuid, promo: code, voucher: uuid.nullable() });
export async function quotePlacement(input: z.input<typeof place>): Promise<Result<LiveQuote>> {
  const v = place.safeParse(input); if (!v.success) return bad("unknown");
  const { client, db } = await me(); if (!client) return bad("forbidden");
  const { data, error } = await db.rpc("quote_placement", { p_client_id: client, p_publication_id: v.data.publication, p_promo_code: v.data.promo, p_voucher_id: v.data.voucher });
  return error ? failure(error) : { ok: true, data };
}
export async function requestPlacement(input: z.input<typeof place> & { brief: string; items: { kind: string; text: string }[]; key: string; expected: number }): Promise<Result> {
  const v = place.extend({ brief: z.string().trim().min(1).max(4000), key: uuid, expected: z.number().int().min(0) }).safeParse(input);
  if (!v.success) return bad("brief_required");
  const items = z.array(z.object({ kind: z.enum(["key_message", "spokesperson", "product", "link", "language"]), text: z.string().trim().max(500) })).max(7).safeParse(input.items); if (!items.success) return bad("invalid_brief");
  if (!items.data.some((i) => i.kind === "key_message" && i.text)) return bad("brief_message");
  const { client, db } = await me(); if (!client) return bad("forbidden");
  const args = { p_client_id: client, p_publication_id: v.data.publication, p_promo_code: v.data.promo, p_voucher_id: v.data.voucher };
  // If an offer ended or a price changed while the drawer was open, show the new price instead of charging it.
  const done = await db.from("placements").select("id").eq("idempotency_key", v.data.key).maybeSingle();
  if (!done.data) {
    const q = await db.rpc("quote_placement", args); if (q.error) return failure(q.error);
    if (q.data.promo_error) return bad(q.data.promo_error);
    if (q.data.charged > v.data.expected) return bad("price_changed");
  }
  const { error } = await db.rpc("request_placement", { ...args, p_brief: v.data.brief, p_idem_key: v.data.key, p_items: items.data });
  if (error) return failure(error);
  settled(client); return { ok: true, data: undefined };
}

async function call(fn: string, args: Record<string, unknown>, money = true): Promise<Result> {
  const { client, db } = await me(); if (!client) return bad("forbidden");
  const { error } = await db.rpc(fn, args); if (error) return failure(error);
  if (money) settled(client); else revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
export const cancelPlacement = async (id: string) => call("cancel_placement", { p_placement_id: uuid.parse(id) });
export const askCancellation = async (id: string, reason: string) => call("request_cancellation", { p_placement_id: uuid.parse(id), p_reason: String(reason).slice(0, 1000) }, false);
export const confirmAwaiting = async (id: string) => call("confirm_awaiting_placement", { p_placement_id: uuid.parse(id), p_idem_key: `confirm-${id}` });
export async function toggleSaved(publication: string, save: boolean): Promise<Result> {
  const id = uuid.parse(publication); const { client, db } = await me(); if (!client) return bad("forbidden");
  const { error } = save ? await db.rpc("save_for_later", { p_client_id: client, p_publication_id: id }) : await db.from("shortlist").delete().eq("client_id", client).eq("publication_id", id);
  if (error) return failure(error);
  revalidatePath("/", "layout"); return { ok: true, data: undefined };
}
export type PromoInfo = { error?: string; code: string; kind: "placement_pct" | "topup_bonus_pct"; value_bp: number; ends_at: string | null; pub_tiers: string[]; packages: string[] };
export async function checkPromo(value: string): Promise<Result<PromoInfo>> {
  const { client, db } = await me(); if (!client) return bad("forbidden");
  const { data, error } = await db.rpc("check_promo", { p_client_id: client, p_code: String(value).slice(0, 30) });
  if (error) return failure(error);
  return data.error ? bad(data.error) : { ok: true, data };
}

export async function markRead(id: string | null) {
  const { p, db } = await me();
  const q = db.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", p.id).is("read_at", null);
  await (id ? q.eq("id", uuid.parse(id)) : q);
  revalidatePath("/", "layout");
}
const pref = z.object({ kind: z.enum(TUNABLE_KINDS), in_app: z.boolean(), email: z.boolean(), frequency: z.enum(["instant", "daily", "weekly"]) });
export async function savePref(input: z.input<typeof pref>): Promise<Result> {
  const v = pref.parse(input); const { p, db } = await me();
  const { error } = await db.from("notification_prefs").upsert({ user_id: p.id, ...v });
  return error ? failure(error) : { ok: true, data: undefined };
}

export type SaveState = { ok?: boolean; error?: string; at?: number } | null;
const saved = (): SaveState => { revalidatePath("/", "layout"); return { ok: true, at: Date.now() }; };
export async function saveProfile(_: SaveState, f: FormData): Promise<SaveState> {
  const v = z.object({ full_name: z.string().trim().min(1).max(120), digits: z.enum(["latin", "arabic"]) }).safeParse(Object.fromEntries(f));
  if (!v.success) return { error: "name_required" };
  const { p, db } = await me(); const { error } = await db.from("profiles").update(v.data).eq("id", p.id);
  return error ? { error: failure(error).error } : saved();
}
export async function saveAutoTopup(_: SaveState, f: FormData): Promise<SaveState> {
  const { parseAED } = await import("@/lib/money");
  const { client, db } = await me(); if (!client) return { error: "forbidden" };
  const threshold = parseAED(String(f.get("threshold"))), amount = parseAED(String(f.get("amount"))); const on = f.get("enabled") === "on";
  if (threshold === null || amount === null) return { error: "invalid_amount" };
  if (on) { const q = await db.rpc("quote_topup", { p_client_id: client, p_package: "custom", p_amount_fils: amount }); if (q.error) return { error: failure(q.error).error === "below_minimum" ? "auto_minimum" : failure(q.error).error }; }
  const { error } = await db.from("clients").update({ auto_topup_enabled: on, auto_topup_threshold_fils: threshold, auto_topup_amount_fils: amount }).eq("id", client);
  return error ? { error: failure(error).error } : saved();
}
export async function removeCard(): Promise<Result> {
  const { client } = await me(); if (!client) return bad("forbidden");
  const db = supabaseService(); const { data: c } = await db.from("clients").select("auto_topup_payment_method").eq("id", client).single();
  if (c?.auto_topup_payment_method) { try { await stripe()?.paymentMethods.detach(c.auto_topup_payment_method); } catch { return bad("payment_start"); } }
  await db.from("clients").update({ auto_topup_enabled: false, auto_topup_payment_method: null, auto_topup_card_label: null }).eq("id", client);
  revalidatePath("/settings"); return { ok: true, data: undefined };
}
export async function invite(_: SaveState, f: FormData): Promise<SaveState> {
  const email = z.string().trim().toLowerCase().email().safeParse(f.get("email")); if (!email.success) return { error: "bad_email" };
  const { p, client, db } = await me(); if (!client) return { error: "forbidden" };
  const [{ data: c }, t] = await Promise.all([db.from("clients").select("brand_name").eq("id", client).single(), getTranslations("inviteEmail")]);
  const { error } = await db.from("invites").insert({ client_id: client, email: email.data, invited_by: p.id });
  if (error) return { error: error.code === "23505" ? "already_invited" : failure(error).error };
  try { await sendMail({ to: email.data, subject: t("subject", { brand: c!.brand_name }), html: layout([{ title: t("subject", { brand: c!.brand_name }), body: t("body", { name: p.full_name ?? p.email, email: email.data }) }], p.locale, { label: t("cta"), href: `${appUrl()}/sign-up` }) }); }
  catch (e) { console.error(e); await db.from("invites").delete().eq("client_id", client).eq("email", email.data); return { error: "invite_failed" }; }
  return saved();
}
export async function removeInvite(id: string) { const { db } = await me(); await db.from("invites").delete().eq("id", uuid.parse(id)); revalidatePath("/settings"); }
