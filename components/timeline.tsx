"use client";
import { useTranslations } from "next-intl";
import { useFormat } from "@/components/format-provider";
import type { Placement } from "@/lib/types";
import { cn } from "@/lib/utils";
export function Timeline({ p, lead }: { p: Placement; lead?: string | null }) {
  const t = useTranslations("status"); const f = useFormat(); const steps = ["requested", "pitching", "secured", "live"] as const;
  const at = { requested: p.requested_at, pitching: p.pitching_at, secured: p.secured_at, live: p.live_at }; const checking = p.status === "verifying" || p.status === "needs_review"; const cur = checking ? 2 : steps.indexOf(p.status as "live");
  return <ol className="grid grid-cols-4">{steps.map((s, i) => { const done = !!at[s] || i < cur, now = i === cur; return <li key={s} aria-current={now ? "step" : undefined} className="relative grid justify-items-center gap-1.5 text-center text-xs">{i > 0 && (checking && s === "live" ? <span aria-hidden className={cn("absolute end-1/2 top-3 w-full", p.status === "verifying" ? "march" : "border-t-2 border-dashed border-warning")} /> : <span aria-hidden className={cn("absolute end-1/2 top-3 w-full border-t-2 border-dashed", done ? "border-accent" : "border-line")} />)}<span className={cn("relative z-10 grid size-6 place-items-center rounded-full border-2 text-[9px] font-bold", now ? "border-accent bg-accent" : done ? "border-accent bg-surface" : "border-line bg-surface")}>{now && lead && s !== "live" && <span title={lead} className="absolute -top-5 -end-4 grid size-6 place-items-center rounded-full border-2 border-surface bg-surface-ink text-white">{lead.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>}</span><span className={cn(now ? "font-semibold" : "text-muted")}>{t(checking && s === "live" ? p.status : s)}</span>{at[s] && <time className="text-muted">{f.day(at[s])}</time>}</li>; })}</ol>;
}
