import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { ArrowUpRight, Bell, ChevronRight, Newspaper, ShieldCheck } from "lucide-react";
import { BrandTip } from "@/components/brand-tip";
import { Countdown, CountUp, Money, StatusPill } from "@/components/bits";
import { FlowChart, type Flow } from "@/components/flow-chart";
import { TierDial } from "@/components/tier-card";
import { QuickRow } from "@/components/shell/nav";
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
  const offer = offers.data[0]; const active = flight.data.filter((p) => p.status !== "awaiting_funds"); const months = flow.data as Flow[];
  const kept = guarded.data ?? []; const issue = kept.some((p) => p.guarantee_status === "issue_detected" || p.guarantee_status === "restoring"); const tip = !client.brand_aliases.length && !client.competitors.length && !client.website && !(await cookies()).has("brandtip");
  const waiting = flight.data.filter((p) => p.status === "needs_review" || p.status === "awaiting_funds"); const part = s.total > 0 ? Math.min(100, Math.max(0, (s.available * 100) / s.total)) : 0;
  const todo: { key: string; text: string; href: string }[] = [
    ...(issue ? [{ key: "issue", text: t("wallet.attIssue"), href: "/placements" }] : []),
    ...waiting.map((p) => ({ key: p.id, text: t(p.status === "needs_review" ? "wallet.attReview" : "wallet.attFunds", { name: f.name(p.publications as unknown as Named) }), href: p.status === "needs_review" ? `/placements#${p.id}` : "/top-up" })),
    ...s.expiring.map((e) => ({ key: e.expires_at, text: t("wallet.expiring", { amount: f.money(e.amount), date: f.date(e.expires_at) }), href: "/rate-card" }))];
  const tile = "pop group flex items-center gap-4 rounded-card p-5 transition hover:-translate-y-0.5";
  const Tile = ({ href, icon: I, n, label, blue }: { href: string; icon: typeof Bell; n: number; label: string; blue?: boolean }) => <Link href={href} className={`${tile} ${blue ? "ombre" : "bg-surface"}`}><span className={`grid size-11 shrink-0 place-items-center rounded-full ${blue ? "bg-white/20" : "bg-shell"}`}><I className="size-[18px]" strokeWidth={1.75} /></span><span className="min-w-0"><span className="dot block text-3xl leading-none">{f.int(n)}</span><span className={`mt-1.5 block leading-tight ${blue ? "text-white/90" : "text-muted"}`}>{label}</span></span><ArrowUpRight aria-hidden className="ms-auto size-4 shrink-0 self-start opacity-60 transition group-hover:opacity-100 rtl:-scale-x-100" /></Link>;
  const unit = f.ar ? "د.إ" : "AED"; const head = "title text-2xl md:text-3xl";
  return (
    <main className="flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4"><h1 className="title text-4xl md:text-5xl">{t("nav.wallet")}</h1><QuickRow first={s.funded ? undefined : t("wallet.first")} /></div>
      <div className="grid items-center gap-8 pt-8 pb-8 lg:grid-cols-[1.5fr_1fr] lg:gap-16 lg:pt-12 lg:pb-12">
        <section className="grid min-w-0 gap-6"><div><p className="text-base text-muted">{t("wallet.available")}</p><p className="dot mt-1 text-[clamp(3.25rem,11vw,7rem)] leading-none"><CountUp fils={s.available} /> <span className="font-sans text-xl font-medium tracking-normal text-muted normal-case">{unit}</span></p></div>
          {s.funded ? <div className="grid max-w-xl gap-3"><div aria-hidden className="flex h-2.5 gap-1 overflow-hidden rounded-full"><span className="rounded-full bg-accent" style={{ width: `${part}%` }} /><span className="flex-1 rounded-full bg-ink/20" /></div>
            <dl className="flex flex-wrap gap-x-10 gap-y-3"><div><dt className="flex items-center gap-2 text-muted"><span aria-hidden className="size-2 rounded-full bg-ink/25" />{t("wallet.reserved")}</dt><dd className="mt-0.5"><Money fils={s.reserved} className="text-lg font-semibold" /></dd></div><div><dt className="text-muted">{t("wallet.total")}</dt><dd className="mt-0.5"><Money fils={s.total} className="text-lg font-semibold" /></dd></div></dl></div>
          : <p className="max-w-xl rounded-card bg-surface p-5 leading-relaxed text-muted">{t("wallet.empty")}</p>}</section>
        <section className="grid justify-items-start gap-3 lg:justify-items-end"><TierDial s={s} /></section>
      </div>
      {todo.length > 0 && <section className="card mb-4 p-3 md:p-4"><h2 className="flex items-center gap-2 px-3 pt-2 pb-1 text-base font-semibold"><span aria-hidden className="size-2 rounded-full bg-warning" />{t("wallet.attention")}</h2><ul>{todo.map((x) => <li key={x.key}><Link href={x.href} className="flex min-h-12 items-center gap-3 rounded-2xl px-3 py-2 leading-snug hover:bg-black/4">{x.text}<ChevronRight aria-hidden className="ms-auto size-4 shrink-0 text-muted rtl:-scale-x-100" /></Link></li>)}</ul></section>}
      <section className="grid gap-4 sm:grid-cols-3"><Tile blue href="/placements" icon={Newspaper} n={active.length} label={t("wallet.inProgress")} /><Tile href="/placements" icon={ShieldCheck} n={kept.length} label={t("wallet.guaranteeShort")} /><Tile href="/notifications" icon={Bell} n={unread.count ?? 0} label={t("wallet.newNotes")} /></section>
      <div className="grid items-start gap-4 pt-4 pb-10 lg:pb-14 lg:grid-cols-2">
        <section className="card"><div className="flex items-center justify-between"><h2 className="text-xl font-medium">{t("wallet.inFlight")}</h2><Link href="/placements" className="link py-2">{t("common.seeAll")}</Link></div>{flight.data.length === 0 ? <p className="mt-3 text-muted">{t("wallet.noFlight")}</p> : <ul className="mt-2 divide-y divide-line">{flight.data.slice(0, 5).map((p) => <li key={p.id} className="flex flex-wrap items-center gap-3 py-3"><Link href={`/placements#${p.id}`} className="font-medium">{f.name(p.publications as unknown as Named)}</Link><StatusPill status={p.status} /><Money fils={p.charged_fils} className="ms-auto" /></li>)}</ul>}</section>
        <section className="card"><div className="flex items-center justify-between"><h2 className="text-xl font-medium">{t("wallet.latest")}</h2><Link href="/notifications" className="link py-2">{t("common.seeAll")}</Link></div>{notes.data.length === 0 ? <p className="mt-3 text-muted">{t("wallet.caughtUp")}</p> : <ul className="mt-2 divide-y divide-line">{notes.data.slice(0, 4).map((n) => <li key={n.id} className="py-3"><p className="flex items-center gap-2 font-medium">{!n.read_at && <span className="size-2 shrink-0 rounded-full bg-accent"><span className="sr-only">{t("wallet.unread")}</span></span>}{f.text(f.ar ? n.title_ar : n.title)}<time className="ms-auto shrink-0 text-xs font-normal text-muted">{f.day(n.created_at)}</time></p><p className="mt-0.5 leading-relaxed text-muted">{f.text(f.ar ? n.body_ar : n.body)}</p></li>)}</ul>}</section>
      </div>
      <div className="band grid gap-10 py-10 md:py-14 lg:grid-cols-[1.15fr_1fr] lg:gap-20">
        <section className="min-w-0"><h2 className={head}>{t("chart.title")}</h2><FlowChart data={months} dark /></section>
        <div className="grid min-w-0 content-start gap-5"><h2 className={head}>{t("wallet.buys")}</h2>
          {mixes.length > 0 && <><ul className="grid gap-3 sm:grid-cols-3">{mixes.map((m, i) => <li key={i} className={`flex min-h-44 flex-col justify-between rounded-tile p-4 leading-relaxed ${i === 0 ? "ombre" : i === 1 ? "ombre ombre-b" : "bg-surface"}`}><span>{(["tier1", "business", "digital"] as const).filter((k) => m[k] > 0).map((k) => <span key={k} className="block">{t(`wallet.mix.${k}`, { n: m[k] })}</span>)}</span><Money fils={m.cost} className="dot mt-2 block text-2xl" /></li>)}</ul><p className="text-xs text-muted">{t("wallet.buysNote")}</p></>}
          {offer && <Link href="/rate-card" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-tile bg-surface px-5 py-4 transition hover:brightness-125"><span className="size-2.5 rounded-full bg-[#4C8DFF]" /><span className="font-medium">{f.ar ? offer.title_ar : offer.title}</span><span className="ms-auto text-muted">{t("wallet.endsIn")} <Countdown to={offer.ends_at} /></span></Link>}
          {tip && <div className="text-ink [--color-line:#DCDFE3] [--color-muted:#565A61] [--color-surface:#fff]"><BrandTip /></div>}</div>
      </div>
    </main>
  );
}
