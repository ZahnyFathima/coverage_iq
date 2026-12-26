"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Gauge } from "@/components/gauge";
import { useFormat } from "@/components/format-provider";
import type { Summary } from "@/lib/session";
import { cn } from "@/lib/utils";
export function useTierLine(s: Summary) { const t = useTranslations(); const f = useFormat(); return s.to_go === null ? t("wallet.topTier") : t(s.near ? "wallet.nudge" : "wallet.toGo", { amount: f.money(s.to_go, true), perk: (f.ar ? s.unlock_ar : s.unlock) ?? "", tier: t(`tiers.${s.next_tier as "silver"}`) }); }
export const tierPct = (s: Summary) => (s.next_threshold ? Math.min(100, Math.max(0, Math.floor((s.progress * 100) / s.next_threshold))) : 100);
export function TierDial({ s }: { s: Summary }) { const t = useTranslations(); return <div className="pop grid w-full max-w-72 gap-3 rounded-card bg-white/85 p-5 backdrop-blur-xl"><Gauge pct={tierPct(s)} label={t("wallet.tierProgress")} /><p className="text-[15px] leading-snug font-medium text-ink"><strong className="font-bold">{t(`tiers.${s.tier}`)}</strong> · {useTierLine(s)}</p></div>; }
export function TierCard({ s }: { s: Summary }) {
  const t = useTranslations(); const f = useFormat(); const line = useTierLine(s); const pct = tierPct(s);
  return <section className="card grid gap-5"><div><h2 className="text-muted">{t("wallet.yourTier")}</h2><p className={cn("mt-1 leading-none", f.ar ? "text-4xl font-bold" : "dot text-5xl")}>{t(`tiers.${s.tier}`)}</p></div>
    <Gauge pct={pct} label={t("wallet.tierProgress")} className="mx-auto w-full max-w-64" />
    <p className="leading-relaxed font-medium">{line}</p><Link href="/top-up" className="justify-self-end rounded-full pop bg-white px-5 py-3 font-medium hover:bg-white">{t("nav.quick.topup")} <span aria-hidden className="inline-block rtl:-scale-x-100">→</span></Link></section>;
}
