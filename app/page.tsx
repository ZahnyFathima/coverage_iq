import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Perks } from "@/components/perks";
import { PublicHeader } from "@/components/public-header";
import { Button } from "@/components/ui/button";
import { makeFormat } from "@/lib/format";
import { getPublicRules } from "@/lib/rules/public";
export default async function Landing() {
  const [t, l, r] = await Promise.all([getTranslations(), getLocale(), getPublicRules()]); const f = makeFormat(l as "en", "latin");
  return <div className="mx-auto min-h-dvh max-w-6xl px-4 py-6 md:px-8"><PublicHeader /><main className="grid gap-20 py-14 md:py-20">
    <section className="grid items-center gap-10 md:grid-cols-[1.2fr_1fr]"><div className="grid gap-6"><h1 className="text-4xl leading-tight font-semibold text-balance md:text-6xl">{t("landing.title")}</h1><p className="max-w-xl text-base leading-relaxed text-muted">{t("landing.lead")}</p><div className="flex flex-wrap gap-3"><Button asChild><Link href="/sign-up">{t("auth.title.signup")}</Link></Button><Button variant="soft" asChild><Link href="/how-it-works">{t("nav.how")}</Link></Button></div></div>
      <div className="card grid gap-6 p-8" aria-hidden><div className="mx-auto size-52 rounded-full bg-gradient-to-t from-accent to-[#F39A7E]" /><p className="text-center text-muted">{t("landing.example", { pay: f.money(r.packages[1]!.amount_fils, true) })}</p><p className="dot text-center text-5xl">{f.int((r.packages[1]!.amount_fils + Math.floor((r.packages[1]!.amount_fils * r.packages[1]!.bonus_bp) / 10000)) / 100)}</p></div></section>
    <section className="grid gap-6"><h2 className="text-2xl font-semibold">{t("landing.packages")}</h2><ul className="grid gap-5 md:grid-cols-3">{r.packages.map((p) => <li key={p.key} className="card grid gap-3"><h3 className="font-medium">{f.ar ? p.name_ar : p.name}</h3><p className="num text-3xl font-semibold"><bdi>{f.money(p.amount_fils, true)}</bdi></p><p className="text-muted">{t("topup.receive", { amount: f.money(p.amount_fils + Math.floor((p.amount_fils * p.bonus_bp) / 10000), true) })}</p><span className="chip-accent justify-self-start">{t("topup.extra", { pct: f.pct(p.bonus_bp) })}</span></li>)}</ul><p className="text-muted">{t("landing.vat", { min: f.money(r.custom_min_fils, true), pct: f.pct(r.vat_bp) })}</p></section>
    <section className="grid gap-6"><div className="grid gap-1"><h2 className="text-2xl font-semibold">{t("landing.tiers")}</h2><p className="text-muted">{t("rewards.lead")}</p></div><ul className="grid gap-5 md:grid-cols-3">{r.tiers.map((x) => <li key={x.key} className="card grid content-start gap-3"><h3 className={f.ar ? "text-2xl font-bold" : "dot text-3xl"}>{t(`tiers.${x.key}`)}</h3><p className="text-muted">{t("rewards.from", { amount: f.money(x.threshold_fils, true) })}</p><Perks tier={x} ar={f.ar} /></li>)}</ul></section>
    <section className="flex flex-wrap items-center gap-5 rounded-card bg-surface-ink p-8 text-white"><h2 className="text-2xl font-semibold">{t("landing.close")}</h2><Button variant="soft" className="ms-auto text-ink" asChild><Link href="/sign-up">{t("auth.cta.signup")}</Link></Button></section></main></div>;
}
