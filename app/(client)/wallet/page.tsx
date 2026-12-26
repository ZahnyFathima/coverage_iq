import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { ArrowUpRight, Bell, Gift, Lock, Newspaper, ShieldCheck, Wallet } from "lucide-react";
import { BrandTip } from "@/components/brand-tip";
import { Countdown, CountUp, Money, StatusPill } from "@/components/bits";
import { FlowChart, type Flow } from "@/components/flow-chart";
import { TierDial } from "@/components/tier-card";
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
  const tile = "group relative flex min-h-40 flex-col justify-between gap-6 rounded-card p-5 transition hover:-translate-y-1"; const badge = "absolute end-16 top-6 grid min-w-6 place-items-center rounded-full bg-accent px-1.5 py-0.5 text-xs font-semibold text-white";
  const top = (Icon: typeof Bell, inv = false) => <span className="flex items-start justify-between"><span className={`grid size-10 place-items-center rounded-full border ${inv ? "border-white/40" : "border-line"}`}><Icon className="size-4" strokeWidth={1.75} /></span><span className={`grid size-10 place-items-center rounded-full ${inv ? "bg-white text-ink" : "bg-surface-ink text-white"}`}><ArrowUpRight className="size-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 rtl:-scale-x-100" /></span></span>;
  const unit = f.ar ? "د.إ" : "AED"; const head = "text-2xl font-medium md:text-3xl";
  return (
    <main className="flex flex-col">
      <div className="grid items-end gap-10 pb-10 lg:grid-cols-[1.15fr_1fr] lg:gap-20 lg:pb-14">
        <section className="grid min-w-0 content-start gap-7">
          <h1 className="text-5xl font-medium tracking-tight md:text-6xl">{t("nav.wallet")}</h1>
          <div className="flex flex-wrap gap-2"><Button asChild><Link href="/top-up">{t(s.funded ? "nav.quick.topup" : "wallet.first")}</Link></Button><Button variant="soft" asChild><Link href="/rate-card">{t("nav.quick.request")}</Link></Button></div>
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6"><div><p className="text-muted">{t("wallet.available")}</p><p className="dot mt-1 text-[clamp(3rem,11vw,5.5rem)] leading-none"><CountUp fils={s.available} /> <span className="text-lg font-medium tracking-normal text-muted">{unit}</span></p></div><TierDial s={s} /></div>
          {!s.funded && <p className="rounded-card bg-surface p-5 leading-relaxed text-muted">{t("wallet.empty")}</p>}
          {s.expiring.map((e) => <p key={e.expires_at} className="rounded-2xl bg-white px-4 py-3 text-warning">{t("wallet.expiring", { amount: f.money(e.amount), date: f.date(e.expires_at) })}</p>)}
          <div className="grid gap-3 sm:grid-cols-2">
            <Link href="/transactions" className={`${tile} bg-surface`}>{top(Wallet)}<span className="flex flex-wrap items-end justify-between gap-2"><span className="max-w-24 leading-tight">{t("wallet.total")}</span><Money fils={s.total} className="text-2xl font-semibold tracking-tight" /></span></Link>
            <Link href="/placements" className={`${tile} bg-surface`}>{top(Lock)}<span className="flex flex-wrap items-end justify-between gap-2"><span className="max-w-28 leading-tight">{t("wallet.reserved")}<span className="mt-1 block text-xs text-muted">{t("wallet.count", { n: active.length })}</span></span><Money fils={s.reserved} className="text-2xl font-semibold tracking-tight" /></span></Link>
          </div>
        </section>
        <section className="grid grid-cols-2 gap-3">
          <Link href="/placements" className={`${tile} ombre min-h-48 lg:min-h-56`}>{top(Newspaper, true)}<span><span className="block text-base">{t("nav.placements")}</span><span className="mt-1 flex items-end justify-between gap-2"><span className="text-4xl font-semibold">{f.int(flight.data.length)}</span><span className="pb-1 text-end text-xs text-white/85">{t("wallet.tileTrack")}</span></span></span></Link>
          <Link href="/rewards" className={`${tile} min-h-48 bg-surface lg:min-h-56`}>{top(Gift)}<span><span className="block text-base">{t("nav.rewards")}</span><span aria-hidden className="mt-3 flex h-12 items-end gap-1.5">{months.map((m) => <span key={m.month} className="flex-1 rounded-full bg-surface-ink last:bg-accent" style={{ height: `${Math.max(6, (m.used * 100) / peak)}%` }} />)}</span></span></Link>
          <Link href="/placements" className={`${tile} min-h-48 bg-surface lg:min-h-56`}>{top(ShieldCheck)}<span><span className="text-4xl font-semibold">{f.int(kept.length)}</span><span className="mt-1 flex items-center gap-2 leading-snug">{issue && <span aria-hidden className="size-2.5 shrink-0 animate-pulse rounded-full bg-danger" />}{t("wallet.guaranteed", { n: kept.length })}</span></span></Link>
          <Link href="/notifications" className={`${tile} min-h-48 bg-surface lg:min-h-56`}>{top(Bell)}{(unread.count ?? 0) > 0 && <span className={badge}>{f.int(unread.count!)}</span>}<span><span className="block text-base">{t("nav.notifications")}</span><span className="mt-1 block text-xs text-muted">{t("wallet.tileNews")}</span></span></Link>
        </section>
      </div>
      <div className="band grid gap-10 py-10 md:py-14 lg:grid-cols-[1.15fr_1fr] lg:gap-20">
        <section className="min-w-0"><h2 className={head}>{t("chart.title")}</h2><FlowChart data={months} dark /></section>
        <div className="grid min-w-0 content-start gap-5"><h2 className={head}>{t("wallet.buys")}</h2>
          {mixes.length > 0 && <><ul className="grid gap-3 sm:grid-cols-3">{mixes.map((m, i) => <li key={i} className={`flex min-h-44 flex-col justify-between rounded-tile p-4 leading-relaxed ${i === 0 ? "ombre" : i === 1 ? "ombre ombre-b" : "bg-surface"}`}><span>{(["tier1", "business", "digital"] as const).filter((k) => m[k] > 0).map((k) => <span key={k} className="block">{t(`wallet.mix.${k}`, { n: m[k] })}</span>)}</span><Money fils={m.cost} className="mt-2 block text-lg font-semibold" /></li>)}</ul><p className="text-xs text-muted">{t("wallet.buysNote")}</p></>}
          {offer && <Link href="/rate-card" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-tile border border-line px-5 py-4 transition hover:bg-surface"><span className="size-2.5 rounded-full bg-[#4C8DFF]" /><span className="font-medium">{f.ar ? offer.title_ar : offer.title}</span><span className="ms-auto text-muted">{t("wallet.endsIn")} <Countdown to={offer.ends_at} /></span></Link>}
          {tip && <div className="text-ink [--color-line:#DCDFE3] [--color-muted:#565A61] [--color-surface:#fff]"><BrandTip /></div>}</div>
      </div>
      <div className="grid items-start gap-5 pt-10 lg:grid-cols-2">
        <section className="card"><div className="flex items-center justify-between"><h2 className="text-xl font-medium">{t("wallet.inFlight")}</h2><Link href="/placements" className="link py-2">{t("common.seeAll")}</Link></div>{flight.data.length === 0 ? <p className="mt-3 text-muted">{t("wallet.noFlight")}</p> : <ul className="mt-2 divide-y divide-line">{flight.data.slice(0, 5).map((p) => <li key={p.id} className="flex flex-wrap items-center gap-3 py-3"><Link href={`/placements#${p.id}`} className="font-medium">{f.name(p.publications as unknown as Named)}</Link><StatusPill status={p.status} /><Money fils={p.charged_fils} className="ms-auto" /></li>)}</ul>}</section>
        <section className="card"><div className="flex items-center justify-between"><h2 className="text-xl font-medium">{t("wallet.latest")}</h2><Link href="/notifications" className="link py-2">{t("common.seeAll")}</Link></div>{notes.data.length === 0 ? <p className="mt-3 text-muted">{t("wallet.caughtUp")}</p> : <ul className="mt-2 divide-y divide-line">{notes.data.map((n) => <li key={n.id} className="py-3"><p className="flex items-center gap-2 font-medium">{!n.read_at && <span className="size-2 shrink-0 rounded-full bg-accent"><span className="sr-only">{t("wallet.unread")}</span></span>}{f.text(f.ar ? n.title_ar : n.title)}<time className="ms-auto shrink-0 text-xs font-normal text-muted">{f.day(n.created_at)}</time></p><p className="mt-0.5 leading-relaxed text-muted">{f.text(f.ar ? n.body_ar : n.body)}</p></li>)}</ul>}</section>
      </div>
    </main>
  );
}
