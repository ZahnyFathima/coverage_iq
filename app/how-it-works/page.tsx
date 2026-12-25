import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PublicHeader } from "@/components/public-header";
import { makeFormat } from "@/lib/format";
import { getPublicRules } from "@/lib/rules/public";
export const metadata: Metadata = { title: "How your wallet works" };
export default async function Page() {
  const [t, tt, l, r] = await Promise.all([getTranslations("how"), getTranslations("tiers"), getLocale(), getPublicRules()]); const f = makeFormat(l as "en", "latin");
  const v = { months: r.expiry.months, grace: r.expiry.grace_days, warn: r.expiry.warning_days.join(f.ar ? " و" : ", "), cap: f.pct(r.deduction_cap_bp), volume: f.pct(r.volume.bp), count: r.volume.trigger_count, days: r.topup_refund_days, vat: f.pct(r.vat_bp), min: f.money(r.custom_min_fils, true), tiers: r.tiers.map((x) => `${tt(x.key)} ${f.money(x.threshold_fils, true)}`).join(f.ar ? "، " : ", ") };
  return <div className="mx-auto min-h-dvh max-w-3xl px-4 py-6"><PublicHeader /><main className="grid gap-5 py-12"><div className="mb-3 grid gap-2"><h1 className="text-3xl font-semibold">{t("title")}</h1><p className="text-base text-muted">{t("lead")}</p></div>{["balances", "order", "expiry", "discounts", "price", "refunds", "topupRefunds", "tiers", "vat"].map((k) => <section key={k} className="card grid gap-2"><h2 className="font-semibold">{t(`${k}.t`)}</h2><p className="text-[15px] leading-relaxed text-muted">{t(`${k}.b`, v)}</p></section>)}</main></div>;
}
