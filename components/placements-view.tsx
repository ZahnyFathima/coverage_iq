"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Money, StatusPill } from "@/components/bits";
import { useFormat } from "@/components/format-provider";
import { PlacementCard } from "@/components/placement-card";
import type { Coverage } from "@/lib/coverage";
import type { Placement } from "@/lib/types";
import { cn } from "@/lib/utils";

/** What needs someone comes first, then the work closest to going live. */
const ORDER = ["awaiting_funds", "needs_review", "verifying", "secured", "pitching", "requested"];
const isClosed = (p: Placement) => p.status === "cancelled" || p.status === "declined";
/** A list of every story, with the chosen one open beside it (below it on a phone). */
export function PlacementsView({ all, cov, lead }: { all: Placement[]; cov: Record<string, Coverage>; lead: string | null }) {
  const t = useTranslations("placements"); const f = useFormat(); const [id, setId] = useState<string | null>(null); const box = useRef<HTMLDivElement>(null);
  const now = all.filter((p) => ORDER.includes(p.status)).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)); const live = all.filter((p) => p.status === "live"); const closed = all.filter(isClosed);
  const cur = all.find((p) => p.id === id) ?? now[0] ?? live[0] ?? closed[0]!;
  useEffect(() => { const read = () => { const h = location.hash.slice(1); if (h) setId(h); }; read(); addEventListener("hashchange", read); return () => removeEventListener("hashchange", read); }, []);
  const pick = (p: Placement) => { setId(p.id); history.replaceState(null, "", `#${p.id}`); if (matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => box.current?.scrollIntoView({ block: "start" })); };
  const rows = (list: Placement[]) => <ul className="grid gap-1">{list.map((p) => <li key={p.id}><button type="button" aria-pressed={p.id === cur.id} onClick={() => pick(p)} className={cn("flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-start transition", p.id === cur.id ? "bg-shell" : "hover:bg-black/3")}>
    <span className="grid min-w-0 flex-1 gap-1"><span className="truncate font-semibold">{f.name(p.publications)}</span><span className="flex flex-wrap items-center gap-2"><StatusPill status={p.status} /><time className="text-xs text-muted">{f.day(p.live_at ?? p.requested_at ?? p.created_at)}</time></span></span><Money fils={p.charged_fils} className="text-sm" /><ChevronRight aria-hidden className={cn("size-4 shrink-0 rtl:-scale-x-100", p.id === cur.id ? "text-accent" : "text-muted/50")} /></button></li>)}</ul>;
  const head = (label: string, n: number) => <h2 className="flex items-center gap-2 px-3 pt-3 pb-1 text-xs font-medium text-muted">{label} <span className="num">{f.int(n)}</span></h2>;
  return <div className="grid items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
    <nav aria-label={t("list")} className="card p-2 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
      {now.length > 0 && <section>{head(t("now"), now.length)}{rows(now)}</section>}{live.length > 0 && <section>{head(t("liveGroup"), live.length)}{rows(live)}</section>}
      {closed.length > 0 && <details open={isClosed(cur) || undefined}><summary className="cursor-pointer px-3 pt-3 pb-2 text-xs font-medium text-muted">{t("closed", { n: f.int(closed.length) })}</summary>{rows(closed)}</details>}</nav>
    <div ref={box} className="min-w-0 scroll-mt-4"><ul><PlacementCard key={cur.id} p={cur} lead={isClosed(cur) ? null : lead} c={cov[cur.id]} /></ul></div></div>;
}
