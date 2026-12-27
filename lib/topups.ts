import "server-only";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { supabaseService } from "@/lib/supabase/server";

/** Charges the saved card when available credit falls under the client's own threshold. Credit still lands only by webhook. */
export async function runAutoTopup(clientId: string) {
  const s = stripe(); if (!s) return;
  const db = supabaseService();
  const { data: c } = await db.from("clients").select("*").eq("id", clientId).single();
  if (!c?.auto_topup_enabled || !c.auto_topup_payment_method || !c.stripe_customer_id) return;
  const { data: w } = await db.rpc("wallet_summary", { p_client_id: clientId });
  if (!w || w.available >= c.auto_topup_threshold_fils) return;
  // One attempt a day at most, so a declined card isn't retried on every request. The unique index stops two at once.
  const { count } = await db.from("topups").select("id", { count: "exact", head: true }).eq("client_id", clientId).eq("is_auto", true).gte("created_at", new Date(Date.now() - 864e5).toISOString());
  if (count) return;
  const { data: t, error } = await db.rpc("create_topup", { p_client_id: clientId, p_package: "custom", p_amount_fils: c.auto_topup_amount_fils, p_promo_code: null, p_is_auto: true });
  if (error || !t) return;
  try {
    const pi = await s.paymentIntents.create({ amount: t.amount_fils + t.vat_fils, currency: "aed", customer: c.stripe_customer_id, payment_method: c.auto_topup_payment_method, off_session: true, confirm: true, metadata: { topup_id: t.id, auto: "1" } }, { idempotencyKey: `auto-${t.id}` });
    await db.from("topups").update({ stripe_payment_intent: pi.id }).eq("id", t.id);
  } catch (e) {
    const err = e as Stripe.errors.StripeError;
    // Always closed: a top-up left pending would block every later one. If the charge did go through, the webhook still credits it.
    await db.rpc("fail_topup", { p_topup_id: t.id });
    if (err.type === "StripeCardError") await db.from("clients").update({ auto_topup_enabled: false }).eq("id", clientId);
    console.error("Auto top-up failed:", err.code ?? err.message);
  }
}

/** Sends the card refund for a top-up the ledger has already reversed. Safe to repeat. */
export async function sendCardRefund(topupId: string): Promise<"sent" | "no_card" | "failed"> {
  const db = supabaseService();
  const { data: t } = await db.from("topups").select("*").eq("id", topupId).eq("status", "refunded").single();
  if (!t) return "failed"; if (t.stripe_refund_id) return "sent";
  if (!t.stripe_payment_intent) return "no_card";
  const s = stripe(); if (!s) return "failed";
  try {
    const r = await s.refunds.create({ payment_intent: t.stripe_payment_intent, amount: t.refund_cash_fils + t.refund_vat_fils, metadata: { topup_id: t.id } }, { idempotencyKey: `refund-${t.id}` });
    await db.from("topups").update({ stripe_refund_id: r.id }).eq("id", t.id);
    return "sent";
  } catch (e) { console.error("Card refund failed:", (e as Error).message); return "failed"; }
}
