import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Countdown, Money } from "@/components/bits";
import { Perks } from "@/components/perks";
import { PromoCheck } from "@/components/promo-check";
import { TierCard } from "@/components/tier-card";
import { Button } from "@/components/ui/button";
import { getPublicRules } from "@/lib/rules/public";
import { getFormat } from "@/lib/server-format";
import { getClient } from "@/lib/session";
import { monthOf } from "@/lib/transactions";
import { TIERS, type Voucher } from "@/lib/types";
import { cn } from "@/lib/utils";
export const metadata: Metadata = { title: "Rewards" };
export default async function Page() {
  const { client, summary: s, db } = await getClient(); const now = new Date().toISOString();
  const [t, f, rules, vouchers, offers, live] = await Promise.all([getTranslations(), getFormat(), getPublicRules(), db.from("vouchers").select("*").eq("client_id", client.id).order("created_at", { ascending: false }), db.from("offers").select("*").eq("active", true).lte("starts_at", now).gt("ends_at", now).order("ends_at"), db.from("placements").select("live_at,publications(tier,languages)").eq("client_id", client.id).eq("status", "live")]);
  if (vouchers.error || offers.error || live.error) throw new Error("rewards");
  const months = new Set(live.data.map((p) => monthOf(p.live_at))); const back = (n: number) => { const [y, m] = monthOf(now).split("-").map(Number); return new Date(Date.UTC(y!, m! - 1 - n, 15)).toISOString().slice(0, 7); };
  let streak = 0; for (let i = months.has(back(0)) ? 0 : 1; months.has(back(i)); i++) streak++;
  const pubs = live.data.map((p) => p.publications as unknown as { tier: string; languages: string[] }); const badges = [["first", pubs.length > 0], ["tier1", pubs.some((p) => p.tier === "tier1")], ["arabic", pubs.some((p) => p.languages.includes("ar"))], ["ten", pubs.length >= 10], ["streak3", streak >= 3]] as const;
  const ready = (vouchers.data as Voucher[]).filter((v) => v.status === "available"); const at = TIERS.indexOf(s.tier);
  return <main className="grid grid-cols-1 gap-6"><div className="grid gap-1"><h1 className="title text-4xl md:text-5xl">{t("rewards.title")}</h1><p className="text-muted">{t("rewards.lead")}</p></div>
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]"><TierCard s={s} net={<>{t("rewards.progress")} <Money fils={s.progress} /></>} /><section className="card"><h2 className="font-semibold">{t("rewards.badges")}</h2><p className="mt-1 text-muted">{t("rewards.streak", { n: streak })}</p><ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5">{badges.map(([k, on]) => <li key={k} className="grid justify-items-center gap-2 text-center text-xs"><span aria-hidden className={cn("size-14 rounded-full", on ? "bg-gradient-to-br from-accent to-[#7CC0FF]" : "border-2 border-dashed border-line")} /><span className={on ? "font-medium" : "text-muted"}>{t(`rewards.badge.${k}`)}<span className="sr-only"> {t(on ? "rewards.earned" : "rewards.notYet")}</span></span></li>)}</ul></section></div>
    <section className="grid gap-3"><h2 className="text-lg font-semibold">{t("rewards.ladder")}</h2><ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{TIERS.map((k, i) => { const r = rules.tiers.find((x) => x.key === k) ?? null; return <li key={k} aria-current={i === at ? "true" : undefined} className={cn("card grid content-start gap-3", i === at && "ring-2 ring-accent")}><div className="flex items-center gap-2"><h3 className={f.ar ? "text-2xl font-bold" : "dot text-2xl"}>{t(`tiers.${k}`)}</h3>{i === at && <span className="chip-accent ms-auto">{t("rewards.here")}</span>}</div><p className="text-muted">{r ? t("rewards.from", { amount: f.money(r.threshold_fils, true) }) : t("rewards.start")}</p><Perks tier={r} ar={f.ar} /></li>; })}</ol></section>
    <div className="grid items-start gap-5 lg:grid-cols-3"><section className="card"><h2 className="font-semibold">{t("rewards.vouchers")}</h2>{ready.length === 0 ? <p className="mt-3 text-muted">{t("rewards.noVouchers")}</p> : <ul className="mt-3 grid gap-3">{ready.map((v) => <li key={v.id} className="flex flex-wrap items-center gap-3 rounded-tile border border-dashed border-accent bg-white p-4"><div><p className="font-medium">{t(`request.voucherKind.${v.kind}`)}</p><p className="text-xs text-muted">{v.max_list_fils !== null && t("rewards.upTo", { amount: f.money(v.max_list_fils, true) })} {v.expires_at && t("rewards.until", { date: f.date(v.expires_at) })}</p></div><Button className="ms-auto" asChild><Link href={`/rate-card?tier=${v.kind === "digital_feature" ? "digital" : "tier1"}`}>{t("rewards.use")}</Link></Button></li>)}</ul>}<p className="mt-3 text-xs text-muted">{t("rewards.howVoucher")}</p></section><section className="card"><h2 className="font-semibold">{t("rewards.offers")}</h2>{offers.data.length === 0 ? <p className="mt-3 text-muted">{t("rewards.noOffers")}</p> : <ul className="mt-3 grid gap-3">{offers.data.map((o) => <li key={o.id} className="grid gap-1 rounded-tile bg-surface-ink p-4 text-white">{f.ar ? o.title_ar : o.title}<span className="text-white/80">{t("wallet.endsIn")} <Countdown to={o.ends_at} /></span></li>)}</ul>}</section><section id="promo" className="card scroll-mt-6"><h2 className="font-semibold">{t("rewards.promo")}</h2><PromoCheck /></section></div></main>;
}
