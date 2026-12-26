import type { Metadata } from "next";
import { AdjustForm, RetryRefund, TopupRefund } from "@/components/admin/client-actions";
import { PlacementRow, type AdminPlacement } from "@/components/admin/placements";
import { Table } from "@/components/admin/ui";
import { Money } from "@/components/bits";
import { getAdmin } from "@/lib/admin";
import { getPublicRules } from "@/lib/rules/public";
import en from "@/messages/en.json";
export const metadata: Metadata = { title: "Refunds and adjustments" };
export default async function Page() {
  const [{ db, f }, rules] = await Promise.all([getAdmin(), getPublicRules()]); const since = new Date(Date.now() - rules.topup_refund_days * 864e5).toISOString(); const sel = "*,publications(name,name_ar,tier),clients(brand_name,tier,tier_progress_fils)";
  const [asks, live, tops, stuck, clients] = await Promise.all([db.from("placements").select(sel).not("cancellation_requested_at", "is", null), db.from("placements").select(sel).eq("status", "live").order("live_at", { ascending: false }).limit(20), db.from("topups").select("*,clients(brand_name)").eq("status", "paid").gte("paid_at", since).order("paid_at", { ascending: false }), db.from("topups").select("id,invoice_number,refund_cash_fils,refund_vat_fils,clients(brand_name)").eq("status", "refunded").is("stripe_refund_id", null).not("stripe_payment_intent", "is", null), db.from("clients").select("id,brand_name").order("brand_name")]);
  if ([asks, live, tops, stuck, clients].some((r) => r.error)) throw new Error("refunds"); const th = rules.tiers.map((t): [string, number] => [en.tiers[t.key], t.threshold_fils]); const grid = "grid items-start gap-5 lg:grid-cols-2";
  return <div className="grid gap-8"><h1 className="title text-4xl md:text-5xl">Refunds and adjustments</h1>
    {stuck.data!.length > 0 && <section className="grid gap-3"><h2 className="text-lg font-semibold">Card refunds that didn&apos;t go through</h2><Table head={["Client", "Invoice", "Owed to card", ""]}>{stuck.data!.map((t) => <tr key={t.id}><td>{(t.clients as unknown as { brand_name: string }).brand_name}</td><td>{t.invoice_number}</td><td><Money fils={t.refund_cash_fils + t.refund_vat_fils} /></td><td className="text-end"><RetryRefund id={t.id} /></td></tr>)}</Table></section>}
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"><div className="grid min-w-0 gap-5">
    <section className="card grid gap-3"><h2 className="text-lg font-semibold">Cancellation requests</h2>{asks.data!.length === 0 ? <p className="text-muted">No requests waiting.</p> : <ul className={grid}>{(asks.data as unknown as AdminPlacement[]).map((p) => <PlacementRow key={p.id} p={p} thresholds={th} checks={rules.features.coverage_match} languages={[]} />)}</ul>}</section>
    <section className="card grid gap-3"><h2 className="text-lg font-semibold">Top-ups you can refund</h2><p className="text-muted">Paid in the last {rules.topup_refund_days} days. You&apos;ll see the exact clawback and refund before confirming.</p>{tops.data!.length === 0 ? <p className="text-muted">None right now.</p> : <Table head={["Client", "Invoice", "Date", "Paid (excl. VAT)", "Bonus", ""]}>{tops.data!.map((t) => <tr key={t.id}><td>{t.clients.brand_name}</td><td>{t.invoice_number}</td><td>{f.date(t.paid_at)}</td><td><Money fils={t.amount_fils} /></td><td><Money fils={t.bonus_fils} /></td><td className="text-end"><TopupRefund id={t.id} label={t.invoice_number} /></td></tr>)}</Table>}</section></div>
      <section className="card grid gap-4"><h2 className="text-lg font-semibold">Adjust a balance</h2><AdjustForm clients={clients.data!.map((c) => [c.id, c.brand_name])} /></section></div>
    <section className="grid gap-3"><h2 className="text-lg font-semibold">Recent live placements</h2>{live.data!.length === 0 ? <p className="text-muted">Nothing is live yet.</p> : <ul className={grid}>{(live.data as unknown as AdminPlacement[]).map((p) => <PlacementRow key={p.id} p={p} thresholds={th} checks={rules.features.coverage_match} languages={[]} />)}</ul>}</section></div>;
}
