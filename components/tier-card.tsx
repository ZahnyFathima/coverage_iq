"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Gauge } from "@/components/gauge";
import { useFormat } from "@/components/format-provider";
import type { Summary } from "@/lib/session";
import { cn } from "@/lib/utils";
export function useTierLine(s: Summary) { const t = useTranslations(); const f = useFormat(); return s.to_go === null ? t("wallet.topTier") : t(s.near ? "wallet.nudge" : "wallet.toGo", { amount: f.money(s.to_go, true), perk: (f.ar ? s.unlock_ar : s.unlock) ?? "", tier: t(`tiers.${s.next_tier as "silver"}`) }); }
export const tierPct = (s: Summary) => (s.next_threshold ? Math.min(100, Math.max(0, Math.floor((s.progress * 100) / s.next_threshold))) : 100);
export function TierDial({ s }: { s: Summary }) { const t = useTranslations(); return <Link href="/rewards" className="pop grid w-full max-w-80 gap-4 rounded-card bg-white/85 p-6 backdrop-blur-xl transition hover:-translate-y-0.5 max-lg:max-w-none"><Gauge pct={tierPct(s)} label={t("wallet.tierProgress")} className="mx-auto w-full max-w-72" /><p className="text-[15px] leading-snug font-medium text-ink"><strong className="font-bold">{t(`tiers.${s.tier}`)}</strong> · {useTierLine(s)}</p></Link>; }
export function TierCard({ s, net }: { s: Summary; net?: React.ReactNode }) {
  const t = useTranslations(); const f = useFormat(); const line = useTierLine(s);
  return <section className="card grid items-center gap-6 sm:grid-cols-[1fr_minmax(0,260px)] sm:p-8"><div className="grid gap-4"><div><h2 className="text-muted">{t("wallet.yourTier")}</h2><p className={cn("mt-1 leading-none", f.ar ? "text-5xl font-bold" : "dot text-6xl")}>{t(`tiers.${s.tier}`)}</p></div>
    <p className="max-w-sm text-base leading-relaxed font-medium">{line}</p>{net && <p className="text-muted">{net}</p>}</div><Gauge pct={tierPct(s)} label={t("wallet.tierProgress")} className="w-full" /></section>;
}
