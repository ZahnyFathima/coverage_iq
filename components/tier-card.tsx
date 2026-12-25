"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useFormat } from "@/components/format-provider";
import type { Summary } from "@/lib/session";
import { cn } from "@/lib/utils";
export function useTierLine(s: Summary) { const t = useTranslations(); const f = useFormat(); return s.to_go === null ? t("wallet.topTier") : t(s.near ? "wallet.nudge" : "wallet.toGo", { amount: f.money(s.to_go, true), perk: (f.ar ? s.unlock_ar : s.unlock) ?? "", tier: t(`tiers.${s.next_tier as "silver"}`) }); }
export function TierCard({ s }: { s: Summary }) {
  const t = useTranslations(); const f = useFormat(); const line = useTierLine(s); const pct = s.next_threshold ? Math.min(100, Math.max(0, Math.floor((s.progress * 100) / s.next_threshold))) : 100;
  return <section className="card grid gap-5"><div><h2 className="text-muted">{t("wallet.yourTier")}</h2><p className={cn("mt-1 leading-none", f.ar ? "text-4xl font-bold" : "dot text-5xl")}>{t(`tiers.${s.tier}`)}</p></div>
    <div role="progressbar" aria-label={t("wallet.tierProgress")} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="relative mx-auto my-2 size-48 overflow-hidden rounded-full bg-[#F3D9D2]"><div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-accent to-[#F39A7E] transition-[height] duration-500" style={{ height: `${pct}%` }} /></div>
    <p className="leading-relaxed font-medium">{line}</p><Link href="/top-up" className="justify-self-end rounded-full border border-line bg-white/70 px-5 py-3 font-medium hover:bg-white">{t("nav.quick.topup")} <span aria-hidden className="inline-block rtl:-scale-x-100">→</span></Link></section>;
}
