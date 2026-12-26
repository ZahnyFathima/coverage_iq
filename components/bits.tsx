"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import type { Quote, Status } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Money = ({ fils, short, className }: { fils: number; short?: boolean; className?: string }) => { const f = useFormat(); return <bdi className={cn("num", className)}>{f.money(fils, short)}</bdi>; };

export function Empty({ text, action, href }: { text: string; action?: string; href?: string }) {
  return <div className="card grid justify-items-center gap-4 py-12 text-center"><p className="max-w-sm text-muted">{text}</p>{action && href && <Button asChild><Link href={href}>{action}</Link></Button>}</div>;
}
export function Alert({ children, tone = "error" }: { children: React.ReactNode; tone?: "error" | "ok" }) {
  return <div role={tone === "ok" ? "status" : "alert"} className={cn("rounded-2xl px-4 py-3 leading-relaxed", tone === "ok" ? "bg-success/10 text-success" : "bg-accent/10 text-accent-ink")}>{children}</div>;
}
export function StatusPill({ status }: { status: Status }) {
  const t = useTranslations("status");
  return <span className={cn("chip", status === "live" && "bg-success/10 text-success", (status === "awaiting_funds" || status === "needs_review") && "bg-warning/10 text-warning", status === "verifying" && "bg-accent/10 text-accent-ink")}>{t(status)}</span>;
}
/** Renders nothing time-based until mounted, so server and browser never disagree. */
export function Countdown({ to }: { to: string }) {
  const t = useTranslations("common"); const f = useFormat(); const [now, setNow] = useState<number | null>(null);
  useEffect(() => { const tick = () => setNow(Date.now()); tick(); const i = setInterval(tick, 1000); return () => clearInterval(i); }, []);
  if (now === null) return <span className="num inline-block w-24" />;
  const s = Math.max(0, Math.floor((Date.parse(to) - now) / 1000)); if (s === 0) return <span>{t("ended")}</span>;
  const p = (n: number) => String(n).padStart(2, "0"); const d = Math.floor(s / 86400);
  return <span className="num">{d > 0 && <><bdi>{f.text(`${d}${t("d")}`)}</bdi> </>}<bdi dir="ltr">{f.text(`${p(Math.floor(s / 3600) % 24)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`)}</bdi></span>;
}
/** Counts to a new value when the balance changes. Skipped for people who prefer less motion. */
export function CountUp({ fils }: { fils: number }) {
  const f = useFormat(); const [v, setV] = useState(fils); const from = useRef(fils);
  useEffect(() => {
    const a = from.current; from.current = fils; if (a === fils) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setV(fils); return; }
    const t0 = performance.now(); let id = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 600); setV(k === 1 ? fils : Math.round(a + (fils - a) * (1 - (1 - k) ** 3))); if (k < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
  }, [fils]);
  return <bdi>{f.num(v)}</bdi>;
}
export function useDiscountLabel() {
  const t = useTranslations("price"); const f = useFormat();
  return (i: Quote["items"][number]) => `${i.kind === "volume" ? t("volume") : i.kind === "tier" ? t("tier", { tier: (f.ar ? i.label_ar : i.label) ?? "" }) : i.kind === "promo" ? t("promo", { code: i.label ?? "" }) : ((f.ar ? i.label_ar : i.label) ?? t("offer"))}`;
}
export function Breakdown({ q, charged = q.charged, lowered = 0 }: { q: Quote; charged?: number; lowered?: number }) {
  const t = useTranslations("price"); const f = useFormat(); const label = useDiscountLabel();
  const row = "flex items-baseline justify-between gap-4";
  return (
    <dl className="grid gap-2">
      <div className={row}><dt className="text-muted">{t("list")}</dt><dd><Money fils={q.list} /></dd></div>
      {q.voucher && <div className={row}><dt>{t("voucher")}</dt><dd><Money fils={-q.list} /></dd></div>}
      {q.items.map((i) => <div key={i.kind} className={row}><dt className="flex flex-wrap items-center gap-2">{label(i)} <span className="chip-accent"><bdi>−{f.pct(i.bp)}</bdi></span></dt><dd className={q.capped ? "text-muted" : ""}><Money fils={-i.amount} /></dd></div>)}
      {q.capped && <div className={row}><dt className="text-accent-ink">{t("capped", { raw: f.pct(q.raw_bp), cap: f.pct(q.applied_bp) })}</dt><dd><Money fils={-q.discount} /></dd></div>}
      {lowered > 0 && <div className={row}><dt>{t("lowered")}</dt><dd><Money fils={-lowered} /></dd></div>}
      <div className={cn(row, "border-t border-dashed border-line pt-2 font-semibold")}><dt>{t("charged")}</dt><dd><Money fils={charged} /></dd></div>
    </dl>
  );
}
