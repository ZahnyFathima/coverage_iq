import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { ShieldCheck } from "lucide-react";
import { BrandTip } from "@/components/brand-tip";
import { Countdown, CountUp, Money, StatusPill } from "@/components/bits";
import { FlowChart, type Flow } from "@/components/flow-chart";
import { TierCard } from "@/components/tier-card";
import { Button } from "@/components/ui/button";
import type { Named } from "@/lib/format";
import { whatBalanceBuys } from "@/lib/money";
import { getFormat } from "@/lib/server-format";
import { getClient } from "@/lib/session";
export const metadata: Metadata = { title: "Wallet" };

export default async function WalletPage() {
  const { profile, client, summary: s, db } = await getClient(); const now = new Date().toISOString();
  const guarded = await db.from("placements").select("id,guarantee_status").eq("client_id", client.id).in("guarantee_status", ["guaranteed", "restored", "issue_detected", "restoring"]);
  const [t, f, pubs, prices, flight, notes, offers, flow, unread] = await Promise.all([getTranslations(), getFormat(),
    db.from("publications").select("id,tier").eq("active", true), db.rpc("rate_card_prices", { p_client_id: client.id }),
    db.from("placements").select("id,status,charged_fils,publications(name,name_ar)").eq("client_id", client.id).in("status", ["requested", "pitching", "secured", "verifying", "needs_review", "awaiting_funds"]).order("created_at", { ascending: false }),
    db.from("notifications").select("*").eq("user_id", profile.id).eq("channel", "in_app").is("superseded_at", null).order("created_at", { ascending: false }).limit(5),
    db.from("offers").select("*").eq("active", true).lte("starts_at", now).gt("ends_at", now).order("ends_at").limit(1), db.rpc("monthly_flow", { p_client_id: client.id }),
    db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("channel", "in_app").is("read_at", null).is("superseded_at", null)]);
  if (pubs.error || prices.error || flight.error || notes.error || offers.error || flow.error) throw new Error("wallet");
  const price = new Map((prices.data as { publication_id: string; quote: { charged: number } }[]).map((p) => [p.publication_id, p.quote.charged]));
  const cheapest = (tier: string) => { const x = pubs.data.filter((p) => p.tier === tier).map((p) => price.get(p.id)!); return x.length ? Math.min(...x) : undefined; };
  const mixes = whatBalanceBuys(s.available, { tier1: cheapest("tier1"), business: cheapest("business"), digital: cheapest("digital") });
  const offer = offers.data[0]; const active = flight.data.filter((p) => p.status !== "awaiting_funds"); const months = flow.data as Flow[]; const peak = Math.max(1, ...months.map((m) => m.used));
  const kept = guarded.data ?? []; const issue = kept.some((p) => p.guarantee_status === "issue_detected" || p.guarantee_status === "restoring"); const tip = !client.brand_aliases.length && !client.competitors.length && !client.website && !(await cookies()).has("brandtip");
  const tile = "relative grid aspect-square content-between rounded-tile bg-surface p-4 shadow-float transition hover:-translate-y-1"; const badge = "absolute end-3 top-3 grid min-w-6 place-items-center rounded-full bg-accent-ink px-1.5 py-0.5 text-xs font-semibold text-white";
  return (
    <main className="grid items-start gap-6 xl:grid-cols-[1fr_340px]">{tip && <div className="xl:col-span-2"><BrandTip /></div>}
      <div className="grid min-w-0 gap-6">
        <section className="card grid gap-6 md:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-muted">{t("wallet.available")}</h1><p className="dot mt-1 text-[clamp(2.25rem,9vw,4.5rem)] leading-none"><CountUp fils={s.available} /> <span className="font-sans text-base font-medium tracking-normal text-muted">{f.ar ? "د.إ" : "AED"}</span></p></div><Button asChild><Link href="/top-up">{t(s.funded ? "nav.quick.topup" : "wallet.first")}</Link></Button></div>
          <dl className="grid grid-cols-1 gap-4 border-t border-dashed border-line pt-5 min-[420px]:grid-cols-2"><div><dt className="text-muted">{t("wallet.total")}</dt><dd className="mt-1 text-lg"><Money fils={s.total} /></dd></div>
            <div><dt className="text-muted">{t("wallet.reserved")}</dt><dd className="mt-1 text-lg">{active.length ? <details><summary className="cursor-pointer"><Money fils={s.reserved} /></summary><ul className="mt-2 grid gap-1.5 text-sm">{active.map((p) => <li key={p.id} className="flex justify-between gap-3"><Link className="link" href={`/placements#${p.id}`}>{f.name(p.publications as unknown as Named)}</Link><Money fils={p.charged_fils} /></li>)}</ul></details> : <Money fils={s.reserved} />}</dd></div></dl>
          {!s.funded && <p className="rounded-2xl bg-white p-4 leading-relaxed text-muted">{t("wallet.empty")}</p>}
          {s.expiring.map((e) => <p key={e.expires_at} className="rounded-2xl bg-accent/10 px-4 py-3 text-accent-ink">{t("wallet.expiring", { amount: f.money(e.amount), date: f.date(e.expires_at) })}</p>)}
        </section>
        {offer && <Link href="/rate-card" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card bg-surface-ink px-6 py-5 text-white shadow-float"><span className="size-3 rounded-full bg-accent" /><span className="font-medium">{f.ar ? offer.title_ar : offer.title}</span><span className="ms-auto text-white/80">{t("wallet.endsIn")} <Countdown to={offer.ends_at} /></span></Link>}
        {mixes.length > 0 && <section className="card"><h2 className="font-semibold">{t("wallet.buys")}</h2><ul className="mt-4 grid gap-3 sm:grid-cols-3">{mixes.map((m, i) => <li key={i} className="rounded-tile bg-white p-4 leading-relaxed">{(["tier1", "business", "digital"] as const).filter((k) => m[k] > 0).map((k) => <span key={k} className="block">{t(`wallet.mix.${k}`, { n: m[k] })}</span>)}<Money fils={m.cost} className="mt-2 block text-xs text-muted" /></li>)}</ul><p className="mt-3 text-xs text-muted">{t("wallet.buysNote")}</p></section>}
        <section className="card"><div className="flex items-center justify-between"><h2 className="font-semibold">{t("wallet.inFlight")}</h2><Link href="/placements" className="link py-2">{t("common.seeAll")}</Link></div>{flight.data.length === 0 ? <p className="mt-3 text-muted">{t("wallet.noFlight")}</p> : <ul className="mt-2 divide-y divide-line">{flight.data.slice(0, 5).map((p) => <li key={p.id} className="flex flex-wrap items-center gap-3 py-3"><Link href={`/placements#${p.id}`} className="font-medium">{f.name(p.publications as unknown as Named)}</Link><StatusPill status={p.status} /><Money fils={p.charged_fils} className="ms-auto" /></li>)}</ul>}</section>
        <section className="card"><h2 className="font-semibold">{t("chart.title")}</h2><FlowChart data={months} /></section>
      </div>
      <aside className="grid gap-6"><div className="grid grid-cols-2 gap-4">
          <Link href="/placements" className={tile}><span className="text-muted">{t("wallet.tileReserved")}</span><span><Money fils={s.reserved} short className="block text-lg font-semibold" /><span className="text-xs text-muted">{t("wallet.count", { n: active.length })}</span></span></Link>
          <Link href="/rewards" className={tile}><span className="text-muted">{t("nav.rewards")}</span><span aria-hidden className="flex h-14 items-end gap-1.5">{months.map((m) => <span key={m.month} className="flex-1 rounded-t bg-accent" style={{ height: `${Math.max(4, (m.used * 100) / peak)}%` }} />)}</span></Link>
          <Link href="/placements" className={tile}><span className="text-muted">{t("nav.placements")}</span>{flight.data.length > 0 && <span className={badge}>{f.int(flight.data.length)}</span>}<span className="font-medium">{t("wallet.tileTrack")}</span></Link>
          <Link href="/notifications" className={tile}><span className="text-muted">{t("nav.notifications")}</span>{(unread.count ?? 0) > 0 && <span className={badge}>{f.int(unread.count!)}</span>}<span className="font-medium">{t("wallet.tileNews")}</span></Link></div>
        {kept.length > 0 && <Link href="/placements" className="flex min-h-14 items-center gap-3 rounded-card bg-surface-ink px-5 py-3 text-white shadow-float">{issue ? <span aria-hidden className="size-2.5 shrink-0 animate-pulse rounded-full bg-accent" /> : <ShieldCheck aria-hidden className="size-5 shrink-0" />}<span className="font-medium">{t("wallet.guaranteed", { n: kept.length })}</span></Link>}
        <TierCard s={s} />
        <section className="card"><div className="flex items-center justify-between"><h2 className="font-semibold">{t("wallet.latest")}</h2><Link href="/notifications" className="link py-2">{t("common.seeAll")}</Link></div>{notes.data.length === 0 ? <p className="mt-3 text-muted">{t("wallet.caughtUp")}</p> : <ul className="mt-2 divide-y divide-line">{notes.data.map((n) => <li key={n.id} className="py-3"><p className="flex items-center gap-2 font-medium">{!n.read_at && <span className="size-2 shrink-0 rounded-full bg-accent"><span className="sr-only">{t("wallet.unread")}</span></span>}{f.text(f.ar ? n.title_ar : n.title)}<time className="ms-auto shrink-0 text-xs font-normal text-muted">{f.day(n.created_at)}</time></p><p className="mt-0.5 leading-relaxed text-muted">{f.text(f.ar ? n.body_ar : n.body)}</p></li>)}</ul>}</section></aside>
    </main>
  );
}
