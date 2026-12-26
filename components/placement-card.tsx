"use client";
import { useState, useTransition } from "react";
import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Alert, Breakdown, Money, StatusPill } from "@/components/bits";
import { BriefList, CoverageState, History, Receipt, Shield } from "@/components/coverage";
import { useFormat } from "@/components/format-provider";
import { Timeline } from "@/components/timeline";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { inputStyle } from "@/components/ui/field";
import { askCancellation, cancelPlacement, confirmAwaiting } from "@/lib/actions/client";
import type { Failure, Result } from "@/lib/errors";
import { NONE, type Coverage } from "@/lib/coverage";
import type { Placement } from "@/lib/types";
export function PlacementCard({ p, lead, c = NONE }: { p: Placement; lead: string | null; c?: Coverage }) {
  const t = useTranslations("placements"); const tc = useTranslations("coverage"); const te = useTranslations("errors"); const f = useFormat(); const [ask, setAsk] = useState<"cancel" | "request" | null>(null); const [reason, setReason] = useState(""); const [fail, setFail] = useState<Failure | null>(null); const [busy, start] = useTransition();
  const run = (fn: () => Promise<Result>, ok: string) => start(async () => { setFail(null); try { const r = await fn(); if (r.ok) { setAsk(null); toast.success(ok); } else setFail(r); } catch { setFail({ ok: false, error: "network" }); } });
  const closed = p.status === "cancelled" || p.status === "declined";
  const credit = p.voucher_id ? "voucher" : p.status === "awaiting_funds" ? "none" : p.refunded ? "refunded" : closed ? "released" : p.status === "live" ? "deducted" : "reserved";
  const error = fail && <Alert>{fail.error === "insufficient_funds" ? te("short", { amount: f.money(Number(fail.detail?.shortfall ?? 0)) }) : te(fail.error)}</Alert>;
  return (
    <li id={p.id} className="card grid scroll-mt-6 gap-5"><div className="flex flex-wrap items-center gap-3"><h3 className="text-base font-semibold">{f.name(p.publications)}</h3><StatusPill status={p.status} /><span className="ms-auto text-end"><Money fils={p.charged_fils} className="font-semibold" /><span className="block text-xs text-muted">{t(`credit.${credit}`)}</span></span></div>
      {!closed && p.status !== "awaiting_funds" && <Timeline p={p} lead={lead} />}<CoverageState p={p} /><Shield p={p} c={c} />{(p.story_angle ?? p.brief) && <p className="line-clamp-3 leading-relaxed whitespace-pre-line text-muted">{p.story_angle ?? p.brief}</p>}
      {c.receipt && (p.status === "live" || p.status === "needs_review") ? <Receipt p={p} check={c.receipt} /> : c.items.length > 0 && !closed && <details><summary className="cursor-pointer py-1 text-xs text-muted">{tc("brief")}</summary><div className="mt-2"><BriefList items={c.items} /></div></details>}<History events={c.events} />
      {p.status === "awaiting_funds" && <p className="text-muted">{t("awaitingNote")}</p>}{p.cancellation_requested_at && <Alert tone="ok">{t("cancelPending")}</Alert>}{closed && p.cancel_reason && <p className="text-muted">{t("reason", { reason: p.cancel_reason })}</p>}
      {p.screenshot_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.screenshot_url} alt={t("screenshot", { name: f.name(p.publications) })} loading="lazy" className="max-h-64 w-full rounded-tile object-cover object-top" />)}
      {p.reach_estimate !== null && p.status === "live" && <p className="text-xs text-muted">{t("reach", { n: f.int(p.reach_estimate) })}</p>}
      <details><summary className="cursor-pointer py-1 text-xs text-muted">{t("breakdown")}</summary><div className="mt-3 rounded-tile bg-white p-4"><Breakdown q={p.discount_breakdown} charged={p.charged_fils} lowered={p.cost_reduction_fils} /></div></details>
      {!ask && error}
      <div className="flex flex-wrap gap-2 empty:hidden">{p.live_url && p.status === "live" && <Button asChild><a href={p.live_url} target="_blank" rel="noopener noreferrer">{t("open")} <ExternalLink className="size-4" /></a></Button>}
        {p.status === "awaiting_funds" && <Button disabled={busy} onClick={() => run(() => confirmAwaiting(p.id), t("confirmed"))}>{t("confirm")}</Button>}{(p.status === "requested" || p.status === "awaiting_funds") && <Button variant="soft" onClick={() => setAsk("cancel")}>{t("cancel")}</Button>}{(p.status === "pitching" || p.status === "secured") && !p.cancellation_requested_at && <Button variant="soft" onClick={() => setAsk("request")}>{t("askCancel")}</Button>}</div>
      <Sheet open={!!ask} onOpenChange={(o) => { if (!o) { setAsk(null); setFail(null); } }} title={t(ask === "request" ? "askTitle" : "cancelTitle", { name: f.name(p.publications) })} description={ask === "request" ? t("askBody") : t("cancelBody", { amount: f.money(p.status === "awaiting_funds" ? 0 : p.charged_fils) })}><div className="grid gap-4">
        {ask === "request" && <label className="grid gap-1.5"><span className="font-medium">{t("why")}</span><textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputStyle} py-3`} maxLength={1000} /></label>}{error}
        <Button variant="danger" disabled={busy || (ask === "request" && reason.trim().length < 10)} onClick={() => ask === "request" ? run(() => askCancellation(p.id, reason), t("askSent")) : run(() => cancelPlacement(p.id), t("cancelled"))}>{t(ask === "request" ? "askSend" : "cancelYes")}</Button><Button variant="soft" onClick={() => setAsk(null)}>{t("keep")}</Button></div></Sheet>
    </li>);
}
