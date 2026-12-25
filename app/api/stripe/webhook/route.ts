import { after, NextResponse } from "next/server";
import Stripe from "stripe";
import { dispatchEmails } from "@/lib/notifications/email";
import { stripe } from "@/lib/stripe";
import { supabaseService } from "@/lib/supabase/server";

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? null));

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "not configured" }, { status: 503 });
  let event: Stripe.Event;
  try { event = Stripe.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", secret); }
  catch { return NextResponse.json({ error: "bad signature" }, { status: 400 }); }

  const db = supabaseService();
  const seen = await db.from("stripe_events").select("id").eq("id", event.id).maybeSingle();
  if (seen.data) return NextResponse.json({ received: true, replay: true });
  try {
    const credit = async (topupId: string | undefined, paid: number | null, currency: string | null, intent: string | null) => {
      if (!topupId) return;
      const { data: t, error } = await db.from("topups").select("amount_fils,vat_fils").eq("id", topupId).maybeSingle();
      if (error) throw error;
      if (!t) return console.error("Payment for unknown top-up", topupId);
      // Never credit an amount that differs from what was priced.
      if (paid !== t.amount_fils + t.vat_fils || currency !== "aed") return console.error("Payment amount mismatch for top-up", topupId);
      const r = await db.rpc("credit_topup", { p_topup_id: topupId, p_payment_intent: intent });
      if (r.error) throw r.error;
    };
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const s = event.data.object;
        if (s.payment_status !== "paid") break;
        await credit(s.metadata?.topup_id, s.amount_total, s.currency, idOf(s.payment_intent));
        if (s.metadata?.save_card === "1" && s.metadata.client_id && s.payment_intent) {
          try {
            const pi = await stripe()?.paymentIntents.retrieve(idOf(s.payment_intent)!, { expand: ["payment_method"] });
            const pm = pi?.payment_method as Stripe.PaymentMethod | null | undefined;
            if (pm?.id) await db.from("clients").update({ auto_topup_payment_method: pm.id, auto_topup_card_label: pm.card ? `${pm.card.brand} •••• ${pm.card.last4}` : "Card" }).eq("id", s.metadata.client_id);
          } catch (e) { console.error("Could not save card:", (e as Error).message); } // the credit has landed; saving a card is optional
        }
        break;
      }
      case "payment_intent.succeeded": {
        const p = event.data.object;
        if (p.metadata.auto === "1") await credit(p.metadata.topup_id, p.amount_received, p.currency, p.id);
        break;
      }
      case "payment_intent.payment_failed": {
        // In Checkout a declined card can be retried in the same session, so only an off-session charge is final.
        const p = event.data.object;
        if (p.metadata.auto === "1" && p.metadata.topup_id) { const r = await db.rpc("fail_topup", { p_topup_id: p.metadata.topup_id }); if (r.error) throw r.error; }
        break;
      }
      case "checkout.session.expired": {
        const id = event.data.object.metadata?.topup_id;
        if (id) { const r = await db.rpc("fail_topup", { p_topup_id: id }); if (r.error) throw r.error; }
        break;
      }
      case "charge.refunded": {
        const intent = idOf(event.data.object.payment_intent);
        const { data: t } = await db.from("topups").select("id,client_id,status").eq("stripe_payment_intent", intent ?? "").maybeSingle();
        // Refunded from the Stripe dashboard: the wallet still holds the credit, so staff must finish it here.
        if (t && t.status === "paid") await db.from("audit_log").insert({ action: "stripe.refund_outside_app", entity: "topup", entity_id: t.id, client_id: t.client_id, reason: "Refunded in Stripe but not in the wallet. Refund this top-up here too." });
        break;
      }
    }
    await db.from("stripe_events").insert({ id: event.id, type: event.type });
  } catch (e) {
    console.error("Webhook failed:", e);
    return NextResponse.json({ error: "retry" }, { status: 500 }); // Stripe retries; credit_topup is idempotent
  }
  after(() => dispatchEmails());
  return NextResponse.json({ received: true });
}
