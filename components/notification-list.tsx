"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useFormat } from "@/components/format-provider";
import { Button } from "@/components/ui/button";
import { markRead } from "@/lib/actions/client";
import { cn } from "@/lib/utils";
export type Note = { id: string; kind: string; title: string; body: string; title_ar: string; body_ar: string; read_at: string | null; created_at: string; data: { placement_id?: string; publication_id?: string; topup_id?: string } };
const GROUP: Record<string, string> = { placement_live: "placements", placement_status: "placements", placement_declined: "placements", cancellation_rejected: "placements", awaiting_funds: "placements", funds_now_cover: "placements", placement_verified: "placements", placement_in_review: "placements", placement_fix: "placements", guarantee_issue: "placements", guarantee_restored: "placements", guarantee_ended: "placements", guarantee_refund: "money", topup_success: "money", topup_refunded: "money", refund_issued: "money", adjustment: "money", low_balance: "money", credit_expiring: "money", tier_almost: "rewards", tier_reached: "rewards", tier_lost: "rewards", promo_expiring: "rewards" };
const target = (n: Note) => n.data.placement_id ? `/placements#${n.data.placement_id}` : n.data.publication_id ? `/rate-card?open=${n.data.publication_id}` : GROUP[n.kind] === "rewards" ? "/rewards" : n.kind === "support_reply" ? "/notifications" : n.kind === "low_balance" ? "/top-up" : "/transactions";
export function NotificationList({ notes }: { notes: Note[] }) {
  const t = useTranslations("notifications"); const tw = useTranslations("wallet"); const f = useFormat(); const [g, setG] = useState("all"); const [busy, start] = useTransition(); const unread = notes.some((n) => !n.read_at); const list = notes.filter((n) => g === "all" || (g === "unread" ? !n.read_at : GROUP[n.kind] === g));
  return <div className="grid gap-5"><div className="flex flex-wrap items-center gap-2">{["all", "unread", "placements", "money", "rewards"].map((k) => <button key={k} type="button" aria-pressed={g === k} onClick={() => setG(k)} className={cn("min-h-11 rounded-full px-4", g === k ? "bg-surface-ink text-white" : "bg-surface")}>{t(`filter.${k}`)}</button>)}{unread && <Button variant="ghost" className="ms-auto" disabled={busy} onClick={() => start(() => markRead(null))}>{t("markAll")}</Button>}</div>
    {list.length === 0 ? <p className="card py-12 text-center text-muted">{tw("caughtUp")}</p> : <ul className="card divide-y divide-line py-2">{list.map((n) => <li key={n.id}><Link href={target(n)} onClick={() => { if (!n.read_at) start(() => markRead(n.id)); }} className="grid gap-0.5 py-4"><span className="flex items-center gap-2 font-medium">{!n.read_at && <span className="size-2 shrink-0 rounded-full bg-accent"><span className="sr-only">{tw("unread")}</span></span>}{f.text(f.ar ? n.title_ar : n.title)}<time className="ms-auto shrink-0 text-xs font-normal text-muted">{f.time(n.created_at)}</time></span><span className="leading-relaxed text-muted">{f.text(f.ar ? n.body_ar : n.body)}</span></Link></li>)}</ul>}</div>;
}
